(() => {
 'use strict';
 if(window.ProjectUI)return;
 const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
 const button=(text,action,cls='project-button')=>{const n=el('button',cls,text);n.type='button';n.onclick=()=>Promise.resolve().then(action).catch(error=>notify(error.message));return n;};
 const link=(text,url,cls='')=>{const n=el('a',cls,text);n.href=url;return n;};
 const params=new URLSearchParams(location.search),isProjectPage=location.pathname==='/projects/';
 const first=location.pathname.split('/').filter(Boolean)[0];
 const ref=first==='discuss'&&location.pathname.split('/')[2]?{kind:'discussion',id:location.pathname.split('/')[2]}:first&&!['projects','learn','library','_course'].includes(first)?{kind:'learning',id:first}:null;
 let current=null,all=[],tree,viewVersion=0,projectQuery='',projectPage=1;
 const expanded=(()=>{try{return JSON.parse(localStorage.getItem('project-expanded')||'{}');}catch{return {};}})();
 async function request(url,data,method='POST'){
  const r=await fetch(url,data===undefined?{cache:'no-store'}:{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});const j=await r.json();if(!r.ok)throw Error(j.message||'项目操作未完成');return j;
 }
 function notify(message){let n=document.getElementById('project-notice');if(!n){n=el('p','project-notice');n.id='project-notice';n.setAttribute('role','status');document.body.append(n);}n.textContent=message;clearTimeout(n.timer);n.timer=setTimeout(()=>n.remove(),5000);}
 function modal(title,content){
  const d=el('dialog','project-dialog'),head=el('header'),h=el('h2','',title),close=button('关闭',()=>d.close(),'chat-icon-button');close.setAttribute('aria-label','关闭'+title);head.append(h,close);d.setAttribute('aria-label',title);d.append(head,content);document.body.append(d);const previous=document.activeElement;d.addEventListener('close',()=>{d.remove();if(previous?.isConnected)previous.focus();});d.showModal();content.querySelector('input,select,button')?.focus();return d;
 }
 function field(text,value='',multiline=false){const label=el('label','project-field',text),input=el(multiline?'textarea':'input');input.value=value;input.maxLength=multiline?2000:80;input.setAttribute('aria-label',text);if(multiline)input.rows=4;else input.required=true;label.append(input);return {label,input};}
 async function editProject(workspace){
  const form=el('form'),title=field('项目名称',workspace?.title||''),description=field('项目说明',workspace?.description||'',true),status=el('p','project-form-status'),save=el('button','project-primary',workspace?'保存修改':'创建项目');save.type='submit';status.setAttribute('role','status');form.append(title.label,description.label,status,save);const d=modal(workspace?'编辑项目':'新建项目',form);
  form.onsubmit=async event=>{event.preventDefault();save.disabled=true;status.textContent='正在保存…';try{const j=await request('/api/workspaces'+(workspace?'/'+workspace.id:''),{title:title.input.value,description:description.input.value},workspace?'PATCH':'POST');d.close();if(!workspace)location.assign('/projects/?id='+encodeURIComponent(j.workspace.id));else await refresh();}catch(error){status.textContent=error.message;save.disabled=false;}};
 }
 async function refresh(){all=(await request('/api/workspaces?view=all')).workspaces;if(current)current=all.find(w=>w.id===current.id)||null;renderTree();renderContext();if(isProjectPage)await renderPage();document.dispatchEvent(new Event('chat-history-changed'));}
 async function chooseFor(item){
  const available=all.filter(w=>!w.archived),form=el('form'),label=el('label','project-field','所属项目'),select=el('select');select.setAttribute('aria-label','所属项目');const none=el('option','','未分组');none.value='';select.append(none);
  const owner=(await request('/api/workspaces/context?'+new URLSearchParams({kind:item.kind,id:item.id}))).workspace;
  for(const w of (owner?.archived?[owner,...available]:available)){const o=el('option','',w.title+(w.archived?'（已归档）':''));o.value=w.id;if(w.archived)o.disabled=true;select.append(o);}select.value=owner?.id||'';label.append(select);const status=el('p','project-form-status'),save=el('button','project-primary','保存归组');save.type='submit';form.append(el('p','','对话内容和学习分支会保留。'),label,status,save);const d=modal('移到项目',form);
  form.onsubmit=async event=>{event.preventDefault();save.disabled=true;try{if(select.value&&select.value!==owner?.id)await request('/api/workspaces/'+select.value+'/members',item);else if(!select.value&&owner)await request('/api/workspaces/'+owner.id+'/members?'+new URLSearchParams(item),{},'DELETE');d.close();if(ref&&item.kind===ref.kind&&item.id===ref.id)current=select.value?all.find(w=>w.id===select.value):null;await refresh();}catch(error){status.textContent=error.message;save.disabled=false;}};
 }
 async function addExisting(workspace){
  const body=el('div'),search=el('input','project-search'),list=el('div','project-picker-list'),pager=el('div','project-pager'),status=el('p','project-form-status');search.placeholder='搜索已有对话';search.setAttribute('aria-label','搜索已有对话');body.append(search,list,pager,status);const d=modal('加入已有对话',body);let version=0,page=1,timer;
  async function load(){const v=++version;status.textContent='正在读取…';try{const j=await request('/api/chat-history?'+new URLSearchParams({q:search.value,page:String(page),limit:'20'}));if(v!==version||!d.open)return;list.replaceChildren(...j.records.map(item=>button(item.title,async()=>{await request('/api/workspaces/'+workspace.id+'/members',{kind:item.kind,id:item.id});d.close();await refresh();},'project-picker-row')));if(!j.records.length)list.append(el('p','','没有找到对话。'));status.textContent='';pager.replaceChildren();const prev=button('上一页',()=>{page--;return load();}),next=button('下一页',()=>{page++;return load();});prev.disabled=j.page<=1;next.disabled=j.page>=j.pages;pager.append(prev,el('span','',j.page+' / '+j.pages),next);}catch(error){if(v===version)status.textContent=error.message;}}
  search.oninput=()=>{clearTimeout(timer);timer=setTimeout(()=>{page=1;load();},200);};d.addEventListener('close',()=>{version++;clearTimeout(timer);});await load();
 }
 function renderTree(){
  if(!tree)return;tree.replaceChildren();
  const query=tree.parentElement.querySelector('input').value.trim().toLocaleLowerCase();
  for(const w of all.filter(w=>!w.archived&&(!query||w.title.toLocaleLowerCase().includes(query)))){
   const details=el('details','project-tree-item');details.open=expanded[w.id]??w.id===current?.id;const summary=el('summary'),name=link(w.title,'/projects/?id='+encodeURIComponent(w.id),'project-tree-name');if(w.id===current?.id)name.setAttribute('aria-current','page');name.onclick=event=>event.stopPropagation();summary.append(name,el('span','project-count',String(w.count)));details.append(summary);
   const children=el('nav','project-tree-chats');children.setAttribute('aria-label',w.title+'的对话');for(const item of w.records||[])children.append(link(item.title,item.url,location.pathname===item.url?'project-chat-link active':'project-chat-link'));children.append(link('查看项目',name.href,'project-all-link'));details.append(children);details.ontoggle=()=>{expanded[w.id]=details.open;try{localStorage.setItem('project-expanded',JSON.stringify(expanded));}catch{}};tree.append(details);
  }
  if(!tree.children.length)tree.append(el('p','project-empty-side',query?'没有匹配的项目':'按课题整理学习和讨论。'));
 }
 function mountSide(){
  const side=document.querySelector('.chat-sidebar');if(!side)return;
  const section=el('section','workspace-projects'),head=el('div','project-side-head');head.append(link('项目','/projects/'),button('＋',()=>editProject(null),'project-add'));head.lastElementChild.setAttribute('aria-label','新建项目');const search=el('input','project-side-search');search.setAttribute('aria-label','搜索项目');search.placeholder='搜索项目';tree=el('nav','project-tree');tree.setAttribute('aria-label','学习项目');section.append(head,search,tree);search.oninput=renderTree;side.querySelector('[data-chat-recent]')?.before(section);renderTree();
 }
 async function chooseSources(){if(!current)throw Error('请先选择一个项目');if(window.FileUI?.isUploading())throw Error('请等文件上传完成');await window.FileUI?.ready;window.FileUI?.useDraftScope(current.id);await window.FileUI?.ready;await window.FileUI?.open();scopeChooser();}
 function scopeChooser(){
  if(!current||!window.FileUI)return;const dialog=document.querySelector('.file-dialog');if(!dialog)return;let label=dialog.querySelector('[data-project-file-scope]');if(!label){label=el('label','project-source-scope','资料位置');label.dataset.projectFileScope='';label.append(el('select'));label.lastElementChild.setAttribute('aria-label','资料位置');dialog.querySelector('.file-drop').before(label);}
  const select=label.querySelector('select'),own=ref?.kind==='learning'?ref.id:'library';select.replaceChildren();for(const [value,name] of [[own,ref?.kind==='learning'?'当前对话资料':'工作台资料'],[current.id,'项目资料 · '+current.title]]){const option=el('option','',name);option.value=value;select.append(option);}select.value=window.FileUI.scope;select.onchange=async()=>{if(window.FileUI.isUploading()){select.value=window.FileUI.scope;notify('请等文件上传完成');return;}window.FileUI.useDraftScope(select.value);await window.FileUI.ready;scopeChooser();};
  if(window.FileUI.scope===current.id)dialog.querySelector('header p').textContent='项目资料 · '+current.title+' · 勾选后随本轮发送';
 }
 function renderContext(){
  if(isProjectPage)return;let context=document.getElementById('project-context');if(!context){const host=document.querySelector('.topbar,#app > .top,.discussion-header,.discussion-hero,.legacy-head');if(!host)return;context=el('div','project-context');context.id='project-context';host.prepend(context);}context.replaceChildren();
  const choose=button(current?.title||'未分组',async()=>{if(ref)return chooseFor(ref);const content=el('div'),select=el('select');select.setAttribute('aria-label','新对话所属项目');for(const w of [{id:'',title:'未分组'},...all.filter(w=>!w.archived)]){const o=el('option','',w.title);o.value=w.id;select.append(o);}select.value=current?.id||'';content.append(select,button('选择项目',()=>{if(window.FileUI?.isUploading())throw Error('请等文件上传完成');const url=new URL(location.href);if(select.value)url.searchParams.set('workspace',select.value);else url.searchParams.delete('workspace');location.assign(url);},'project-primary'));modal('新对话所属项目',content);},'project-context-title');choose.setAttribute('aria-label','选择所属项目');context.append(choose);
  if(current)context.append(button('项目资料',chooseSources,'project-context-files'));
  const newLink=document.querySelector('.chat-new');if(newLink&&current)newLink.href='/?workspace='+encodeURIComponent(current.id);
 }
 async function renderPage(){
  const host=document.getElementById('project-content');if(!host)return;const v=++viewVersion,id=params.get('id');
  try{
   if(!id){const view=params.get('view')||'active',j=await request('/api/workspaces?'+new URLSearchParams({view,q:projectQuery}));if(v!==viewVersion)return;host.replaceChildren();const header=el('div','project-page-heading');header.append(el('h1','','学习项目'),button('新建项目',()=>editProject(null),'project-primary'));host.append(header,el('p','project-page-description','把同一课题的学习、讨论和资料放在一起。'));
    const tools=el('div','project-page-tools'),search=el('input','project-search');search.placeholder='搜索项目';search.setAttribute('aria-label','搜索学习项目');search.value=projectQuery;let timer;search.oninput=()=>{clearTimeout(timer);projectQuery=search.value;timer=setTimeout(()=>renderPage().then(()=>{const input=host.querySelector('input');input?.focus();input?.setSelectionRange(projectQuery.length,projectQuery.length);}),250);};tools.append(search);
    for(const [key,title] of [['active','进行中'],['archived','已归档'],['removed','已移除']])tools.append(link(title,'/projects/?view='+key,key===view?'project-filter active':'project-filter'));host.append(tools);const list=el('div','project-list');
    for(const w of j.workspaces){const row=el('article','project-list-row'),body=el('div');body.append(view==='removed'?el('strong','',w.title):link(w.title,'/projects/?id='+w.id,'project-list-title'),el('p','',w.description||'尚未添加项目说明'));row.append(el('span','project-folder','▱'),body,el('span','project-count',w.count+' 场对话'));if(view==='removed')row.append(button('恢复项目',async()=>{await request('/api/workspaces/'+w.id+'/restore',{});await refresh();}));list.append(row);}if(!j.workspaces.length)list.append(el('p','project-empty','这里还没有项目。'));host.append(list);return;
   }
   const j=await request('/api/workspaces/'+encodeURIComponent(id)+'?'+new URLSearchParams({q:projectQuery,page:String(projectPage)}));if(v!==viewVersion)return;current=j.workspace;renderTree();host.replaceChildren();document.getElementById('project-breadcrumb').textContent=' / '+current.title;document.title=current.title+' · 一问生枝';
   const heading=el('div','project-page-heading');heading.append(el('h1','',current.title),button('编辑项目',()=>editProject(current)));host.append(heading,el('p','project-page-description',current.description||'为这个课题建立学习或讨论，逐步积累理解。'));
   const actions=el('div','project-page-actions');if(!current.archived)actions.append(link('开始循序渐进学习','/?mode=learning&workspace='+id,'project-primary'),link('开始交叉讨论','/?workspace='+id,'project-button'),button('加入已有对话',()=>addExisting(current)));
   else host.append(el('p','project-archive-note','此项目已归档，已有对话和资料仍可查看。'));
   actions.append(button('项目资料',chooseSources),button(current.archived?'取消归档':'归档项目',async()=>{await request('/api/workspaces/'+id,{archived:!current.archived},'PATCH');await refresh();}));host.append(actions);
   const tools=el('div','project-page-tools'),search=el('input','project-search');search.placeholder='搜索项目中的对话';search.setAttribute('aria-label','搜索项目中的对话');search.value=projectQuery;let timer;search.oninput=()=>{clearTimeout(timer);projectQuery=search.value;projectPage=1;timer=setTimeout(()=>renderPage().then(()=>{const input=host.querySelector('input');input?.focus();input?.setSelectionRange(projectQuery.length,projectQuery.length);}),250);};tools.append(search,el('span','project-count',j.total+' 场对话'));host.append(tools);
   const list=el('div','project-conversations');for(const item of j.records){const row=el('article','project-conversation-row'),body=el('div');body.append(link(item.title,item.url,'project-conversation-title'),el('span','project-conversation-kind',item.kind==='learning'?'循序渐进学习':'交叉讨论'));row.append(body,button('移出项目',async()=>{await request('/api/workspaces/'+id+'/members?'+new URLSearchParams({kind:item.kind,id:item.id}),{},'DELETE');await refresh();}));list.append(row);}if(!j.records.length)list.append(el('p','project-empty',projectQuery?'没有找到对话。':'从上面的两种模式开始，或加入已有对话。'));host.append(list);
   const pager=el('div','project-pager'),prev=button('上一页',()=>{projectPage--;return renderPage();}),next=button('下一页',()=>{projectPage++;return renderPage();});prev.disabled=j.page<=1;next.disabled=j.page>=j.pages;pager.append(prev,el('span','',j.page+' / '+j.pages),next);if(j.pages>1)host.append(pager);
   const manage=el('div','project-manage');const ordered=all.filter(w=>!w.archived),position=ordered.findIndex(w=>w.id===id);for(const [step,text] of [[-1,'向上排列'],[1,'向下排列']]){const move=button(text,async()=>{const ids=ordered.map(w=>w.id);[ids[position],ids[position+step]]=[ids[position+step],ids[position]];await request('/api/workspaces/order',{ids});await refresh();});move.disabled=position<0||position+step<0||position+step>=ordered.length;manage.append(move);}manage.append(button('移除项目分组',()=>{const body=el('div');body.append(el('p','','仅移除项目分组。对话回到未分组记录，学习内容和资料保留；可在“已移除”中恢复。'),button('移除分组',async()=>{await request('/api/workspaces/'+id,{},'DELETE');location.assign('/projects/');},'project-danger'));modal('移除项目分组',body);},'project-text-button'));host.append(manage);
  }catch(error){if(v===viewVersion)host.replaceChildren(el('p','project-error',error.message),link('返回项目列表','/projects/'));}
 }
 const ready=(async()=>{all=(await request('/api/workspaces?view=all')).workspaces;const id=params.get(isProjectPage?'id':'workspace');if(id)current=all.find(w=>w.id===id)||null;else if(ref)current=(await request('/api/workspaces/context?'+new URLSearchParams(ref))).workspace;mountSide();renderContext();if(isProjectPage)await renderPage();if(!ref&&!params.has('temporary')&&current){await window.FileUI?.ready;window.FileUI?.useDraftScope(current.id);await window.FileUI?.ready;}scopeChooser();})();
 window.ProjectUI={ready,get workspaceId(){return current?.id||'';},chooseFor,chooseSources};
 ready.catch(error=>notify(error.message));
 document.addEventListener('click',event=>{if(event.target.closest('.file-open'))setTimeout(scopeChooser,0);});
 document.addEventListener('project-membership-changed',()=>refresh().catch(error=>notify(error.message)));
})();

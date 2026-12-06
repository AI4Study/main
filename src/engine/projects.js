(() => {
 'use strict';
 if(window.ProjectUI)return;
 const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
 const button=(text,action,cls='project-button')=>{const n=el('button',cls,text);n.type='button';n.onclick=()=>Promise.resolve().then(action).catch(error=>notify(error.message));return n;};
 const link=(text,url,cls='')=>{const n=el('a',cls,text);n.href=url;return n;};
 const params=new URLSearchParams(location.search),isProjectPage=location.pathname==='/projects/';
 function conversationRef(){
  const [page,id]=location.pathname.split('/').filter(Boolean);
  if(page==='discuss')return id?{kind:'discussion',id}:null;
  return page&&!['projects','learn','library','_course'].includes(page)?{kind:'learning',id:page}:null;
 }
 let current=null,all=[],tree,viewVersion=0,projectQuery='',projectPage=1,projectTab=params.get('tab')==='materials'?'materials':'conversations',projectMode=params.get('filter')||'';let cleanupMaterials=()=>{};
 const desktop=!!window.desktop?.invoke;
 const folderInput=el('input');folderInput.type='file';folderInput.multiple=true;folderInput.hidden=true;folderInput.setAttribute('webkitdirectory','');document.body.append(folderInput);let folderTarget='';
 async function native(method,payload){const result=await window.desktop.invoke(method,payload);if(!result.ok)throw Error(result.error||'文件夹操作未完成');return result.data||result;}
 async function connectFolder(workspace){
  if(window.FileUI?.isUploading())throw Error('请等文件上传完成后再连接文件夹');
  if(desktop){const result=await native('projectFolder',{workspaceId:workspace?.id});if(result.canceled)return;if(!workspace)location.assign('/projects/?id='+result.workspace.id);else await refresh();}
  else{folderTarget=workspace?.id||'';folderInput.value='';folderInput.click();}
 }
 folderInput.onchange=async()=>{
  const picked=Array.from(folderInput.files||[]);if(!picked.length)return;
  try{if(picked.length>50)throw Error('单次最多导入50份文件，请选择较小的资料文件夹');let id=folderTarget;
   if(!id)id=(await request('/api/workspaces',{title:(picked[0].webkitRelativePath.split('/')[0]||'导入项目').slice(0,80)})).workspace.id;
   await window.FileUI.ready;window.FileUI.useDraftScope(id);await window.FileUI.ready;const imported=await window.FileUI.importFiles(picked);if(imported?.errors.length){const body=el('div');body.append(el('p','','已导入 '+imported.uploaded+' 份；'+imported.errors.join('；')),link('打开项目','/projects/?id='+id,'project-primary'));modal('文件夹导入结果',body);await refresh();}else location.assign('/projects/?id='+id);
  }catch(error){notify(error.message);}
 };
 const expanded={};
 async function request(url,data,method='POST'){
  const r=await fetch(url,data===undefined?{cache:'no-store'}:{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});const j=await r.json();if(!r.ok)throw Error(j.message||'项目操作未完成');return j;
 }
 function notify(message){let n=document.getElementById('project-notice');if(!n){n=el('p','project-notice');n.id='project-notice';n.setAttribute('role','status');document.body.append(n);}n.textContent=message;clearTimeout(n.timer);n.timer=setTimeout(()=>n.remove(),5000);}
 function modal(title,content){
  const d=el('dialog','project-dialog'),head=el('header'),h=el('h2','',title),close=button('关闭',()=>d.close(),'chat-icon-button');close.setAttribute('aria-label','关闭'+title);head.append(h,close);d.setAttribute('aria-label',title);d.append(head,content);document.body.append(d);const previous=document.activeElement;d.addEventListener('close',()=>{d.remove();if(previous?.isConnected&&previous.getClientRects().length)previous.focus();else if(previous?.closest('details')?.querySelector('summary')?.isConnected)previous.closest('details').querySelector('summary').focus();else{const title=document.querySelector('#project-content h1');if(title){title.tabIndex=-1;title.focus();}}});d.showModal();content.querySelector('input,select,button')?.focus();return d;
 }
 function field(text,value='',multiline=false){const label=el('label','project-field',text),input=el(multiline?'textarea':'input');input.value=value;input.maxLength=multiline?2000:80;input.setAttribute('aria-label',text);if(multiline)input.rows=4;else input.required=true;label.append(input);return {label,input};}
 async function editProject(workspace){
  const form=el('form'),title=field('项目名称',workspace?.title||''),description=field('项目说明',workspace?.description||'',true),status=el('p','project-form-status'),save=el('button','project-primary',workspace?'保存修改':'创建项目');save.type='submit';status.setAttribute('role','status');form.append(title.label,description.label,status,save);if(!workspace)form.append(button('从文件夹新建',async()=>{d.close();await connectFolder(null);},'project-text-button'));const d=modal(workspace?'编辑项目':'新建项目',form);
  form.onsubmit=async event=>{event.preventDefault();save.disabled=true;status.textContent='正在保存…';try{const j=await request('/api/workspaces'+(workspace?'/'+workspace.id:''),{title:title.input.value,description:description.input.value},workspace?'PATCH':'POST');d.close();if(!workspace)location.assign('/projects/?id='+encodeURIComponent(j.workspace.id));else await refresh();}catch(error){status.textContent=error.message;save.disabled=false;}};
 }
 async function refresh(){all=(await request('/api/workspaces?view=all')).workspaces;if(current)current=all.find(w=>w.id===current.id)||null;renderTree();renderContext();if(isProjectPage)await renderPage();document.dispatchEvent(new Event('chat-history-changed'));}
 function workspacePicker({owner=null, bulk=false, inline=false, onSave, onDone}){
  const view=el('div','project-workspace-picker');
  const control=el('div','project-workspace-control'),input=el('input');
  const toggle=button('',toggleChoices,'project-workspace-toggle');
  const menu=el('div','project-workspace-menu'),options=el('div','project-workspace-options');
  const footer=el('div','project-workspace-footer'),status=el('p','project-form-status');
  const save=button(bulk?'加入项目':'保存归组',saveSelection,'project-primary project-workspace-save');
  const kindName=bulk?'项目':'分组';
  let selected=owner,editing=false,busy=false;

  input.type='text';input.maxLength=80;input.autocomplete='off';
  input.setAttribute('aria-label','选择或输入'+kindName+'名称');
  status.setAttribute('role','status');
  options.setAttribute('role','group');options.setAttribute('aria-label',kindName+'选项');
  control.append(input,toggle);menu.append(options);footer.append(status,save);
  view.append(control,menu);
  (inline?menu:view).append(footer);
  resetInput();setOpen(false);

  function selectionName(){return selected?.title||(bulk?'':'未分组');}
  function updateSave(){
   const unchanged=(selected?.id||'')===(owner?.id||'');
   save.disabled=busy||editing||(bulk?!selected:unchanged);
  }
  function resetInput(){
   editing=false;
   input.value=selectionName();
   input.placeholder=bulk?'选择或输入项目名称':'选择或输入分组名称';
   status.textContent='';
   updateSave();
  }
  function setOpen(open){
   menu.hidden=!open;
   toggle.setAttribute('aria-expanded',String(open));
   toggle.setAttribute('aria-label',(open?'收起':'展开')+kindName+'选项');
   if(open)renderChoices();
   else if(editing)resetInput();
  }
  function openChoices(){
   if(!menu.hidden||busy)return;
   setOpen(true);input.focus();input.select();
  }
  function toggleChoices(){
   if(busy)return;
   if(menu.hidden)openChoices();else{setOpen(false);input.focus();}
  }
  function choicesFor(text){
   const choices=all.filter(workspace=>!workspace.archived);
   if(owner?.archived)choices.unshift(owner);
   if(!bulk)choices.unshift({id:'',title:'未分组'});
   return choices.filter(workspace=>workspace.title.toLocaleLowerCase().includes(text));
  }
  function choose(workspace){
   if(busy)return;
   selected=workspace?.id?workspace:null;
   resetInput();input.focus();input.select();
   if(inline)renderChoices();else setOpen(false);
  }
  function renderChoices(){
   const name=editing?input.value.trim():'',query=name.toLocaleLowerCase();
   const choices=choicesFor(query);
   options.replaceChildren();
   for(const workspace of choices){
    const option=button(workspace.title+(workspace.archived?'（已归档）':''),()=>choose(workspace),'project-workspace-option');
    option.disabled=busy||!!workspace.archived;
    option.setAttribute('aria-pressed',String(!editing&&(selected?.id||'')===workspace.id));
    options.append(option);
   }
   if(name&&choices.some(workspace=>workspace.title.toLocaleLowerCase()===query))return;
   const create=button(name?'创建「'+name+'」':'新建'+kindName,name?()=>createWorkspace(name):()=>{
    if(busy)return;
    input.value='';input.placeholder='输入新'+kindName+'名称';
    editing=true;status.textContent='';updateSave();input.focus();renderChoices();
   },'project-workspace-option project-workspace-new');
   create.disabled=busy;
   options.append(create);
  }
  async function createWorkspace(title){
   if(busy)return;
   try{
    setBusy(true);status.textContent='正在创建…';
    const {workspace}=await request('/api/workspaces',{title});
    all.push(workspace);renderTree();
    selected=workspace;resetInput();input.focus();input.select();
   }catch(error){status.textContent=error.message;input.focus();}
   finally{setBusy(false);}
  }
  async function saveSelection(){
   if(save.disabled)return;
   try{
    setBusy(true);status.textContent='正在保存…';
    await onSave(selected);
    owner=selected;
    resetInput();setOpen(false);input.focus();
    onDone?.();
    await refresh().catch(error=>notify(error.message));
   }catch(error){status.textContent=error.message;}
   finally{setBusy(false);}
  }
  function setBusy(value){
   busy=value;input.readOnly=value;toggle.disabled=value;updateSave();
   if(!menu.hidden)renderChoices();
  }
  input.addEventListener('focus',()=>{if(!editing)input.select();});
  input.addEventListener('click',openChoices);
  input.addEventListener('input',()=>{
   editing=true;status.textContent='';updateSave();setOpen(true);
  });
  view.addEventListener('keydown',event=>{
   if(busy||event.isComposing)return;
   if(event.key==='Escape'&&!menu.hidden){
    event.preventDefault();event.stopPropagation();setOpen(false);input.focus();return;
   }
   if(event.key==='ArrowDown'||event.key==='ArrowUp'){
    if(event.target!==input&&!options.contains(event.target))return;
    event.preventDefault();
    if(menu.hidden)setOpen(true);
    const rows=[...options.querySelectorAll('button:not(:disabled)')];
    const index=rows.indexOf(event.target),next=event.key==='ArrowDown'?index+1:index<0?rows.length-1:index-1;
    (rows[next]||input).focus();
   }else if(event.target===input&&event.key==='Enter'){
    event.preventDefault();
    const name=editing?input.value.trim():'';
    if(name){
     const query=name.toLocaleLowerCase();
     const match=choicesFor(query).find(workspace=>workspace.title.toLocaleLowerCase()===query);
     if(!match)createWorkspace(name);else if(!match.archived)choose(match);
    }else if(menu.hidden)openChoices();else options.querySelector('button:not(:disabled)')?.focus();
   }
  });
  if(inline)view.addEventListener('focusout',event=>{
   if(view.contains(event.relatedTarget))return;
   setTimeout(()=>{if(!busy&&!view.contains(document.activeElement)){selected=owner;resetInput();setOpen(false);}},0);
  });
  return {view,input,isBusy:()=>busy};
 }
 function chooseWorkspace(title,settings,trigger){
  const body=el('div','project-field','所属项目');
  const picker=workspacePicker({...settings,onDone:()=>dialog.close()});
  body.append(picker.view);
  const dialog=modal(title,body),close=dialog.querySelector('header button');
  picker.input.focus();
  close.onclick=()=>{if(!picker.isBusy())dialog.close();};
  dialog.addEventListener('cancel',event=>{if(picker.isBusy())event.preventDefault();});
  if(trigger)dialog.addEventListener('close',()=>{if(trigger.isConnected)trigger.focus();});
 }
 async function saveWorkspace(item,owner,selected){
  const id=selected?.id,ref=conversationRef();
  if(!item&&window.FileUI?.isUploading())throw Error('请等文件上传完成');
  if(item&&id&&id!==owner?.id){
   selected=(await request('/api/workspaces/'+encodeURIComponent(id)+'/members',item)).workspace;
  }else if(item&&!id&&owner){
   await request('/api/workspaces/'+encodeURIComponent(owner.id)+'/members?'+new URLSearchParams(item),{},'DELETE');
  }
  if(item&&ref?.kind===item.kind&&ref.id===item.id)current=selected;
  if(!item&&!ref){
   current=selected;
   const url=new URL(location.href);
   if(selected)url.searchParams.set('workspace',selected.id);
   else url.searchParams.delete('workspace');
   history.replaceState(history.state,'',url);
   if(!url.searchParams.has('temporary')&&!window.FileUI?.hasSelection())window.FileUI?.useDraftScope(selected?.id);
  }
  window.ChatHistory?.updateNewLinks();
 }
 async function chooseFor(item,trigger){
  await ready;
  const member={kind:item.kind,id:item.id};
  const owner=(await request('/api/workspaces/context?'+new URLSearchParams(member))).workspace;
  chooseWorkspace('移到项目',{owner,onSave:selected=>saveWorkspace(member,owner,selected)},trigger);
 }
 async function chooseForMany(items,trigger){
  await ready;
  chooseWorkspace('批量加入项目',{bulk:true,onSave:async workspace=>{
   const path='/api/workspaces/'+encodeURIComponent(workspace.id)+'/members';
   let joined=0;
   for(const {kind,id} of items){
    try{
     const result=await request(path,{kind,id});
     const ref=conversationRef();
     if(ref?.kind===kind&&ref.id===id)current=result.workspace;
     joined++;
    }catch(error){if(items.length===1)throw error;}
   }
   const failed=items.length-joined;
   if(!joined)throw Error('加入项目失败，请重试。');
   notify('已将 '+joined+' 条对话加入项目'+(failed?'，'+failed+' 条操作失败':'')+'。');
  }},trigger);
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
   const children=el('nav','project-tree-chats');children.setAttribute('aria-label',w.title+'的对话');for(const item of w.records||[])children.append(link(item.title,item.url,location.pathname===item.url?'project-chat-link active':'project-chat-link'));children.append(link('查看项目',name.href,'project-all-link'));details.append(children);details.ontoggle=()=>{expanded[w.id]=details.open;};tree.append(details);
  }
  if(!tree.children.length)tree.append(el('p','project-empty-side',query?'没有匹配的项目':'按课题整理学习和讨论。'));
 }
 function mountSide(){
  const side=document.querySelector('.chat-sidebar');if(!side)return;
  const section=el('section','workspace-projects'),head=el('div','project-side-head');head.append(link('全部项目','/projects/'),button('＋',()=>editProject(null),'project-add'));head.lastElementChild.setAttribute('aria-label','新建项目');const search=el('input','project-side-search');search.setAttribute('aria-label','搜索项目');search.placeholder='搜索项目';tree=el('nav','project-tree');tree.setAttribute('aria-label','学习项目');section.append(head,search,tree);search.oninput=renderTree;side.querySelector('#side-projects-panel')?.append(section);renderTree();
 }
 async function chooseSources(){if(!current)throw Error('请先选择一个项目');if(window.FileUI?.isUploading())throw Error('请等文件上传完成');await window.FileUI?.ready;window.FileUI?.useDraftScope(current.id);await window.FileUI?.ready;await window.FileUI?.open();scopeChooser();}
 function scopeChooser(){
  if(!current||!window.FileUI)return;const dialog=document.querySelector('.file-dialog');if(!dialog)return;let label=dialog.querySelector('[data-project-file-scope]');if(!label){label=el('label','project-source-scope','资料位置');label.dataset.projectFileScope='';label.append(el('select'));label.lastElementChild.setAttribute('aria-label','资料位置');dialog.querySelector('.file-drop').before(label);}
  const ref=conversationRef(),select=label.querySelector('select'),own=ref?.kind==='learning'?ref.id:'library';select.replaceChildren();for(const [value,name] of [[own,ref?.kind==='learning'?'当前对话资料':'工作台资料'],[current.id,'项目资料 · '+current.title]]){const option=el('option','',name);option.value=value;select.append(option);}select.value=window.FileUI.scope;select.onchange=async()=>{if(window.FileUI.isUploading()){select.value=window.FileUI.scope;notify('请等文件上传完成');return;}window.FileUI.useDraftScope(select.value);await window.FileUI.ready;scopeChooser();};
  if(window.FileUI.scope===current.id)dialog.querySelector('header p').textContent='项目资料 · '+current.title+' · 勾选后随本轮发送';
 }
 function renderContext(){
  window.ChatHistory?.updateNewLinks();if(isProjectPage)return;let context=document.getElementById('project-context');if(!context){const host=document.querySelector('.topbar,#app > .top,.discussion-header,.discussion-hero,.legacy-head');if(!host)return;context=el('div','project-context');context.id='project-context';host.prepend(context);}
  const restoreFocus=context.contains(document.activeElement),item=conversationRef(),owner=current;
  const picker=workspacePicker({owner,inline:true,onSave:selected=>saveWorkspace(item,owner,selected)});
  context.replaceChildren(picker.view);
  if(current)context.append(button('项目资料',chooseSources,'project-context-files'));
  if(restoreFocus)picker.input.focus();
  window.ChatHistory?.updateNewLinks();
 }

 async function renderFolder(host,workspace){
  if(!desktop){host.append(el('h2','','文件夹资料'),el('p','project-folder-caption','网页版导入文件夹快照。桌面版可连接本机目录并刷新。'));if(!workspace.archived)host.append(button('导入文件夹资料',()=>connectFolder(workspace)));return;}
  let selected=new Set(),relative='',busy=false,revision=0;
  async function load(next=''){
   if(busy)throw Error('正在导入，请稍后刷新目录');
   const version=++revision;relative=next;host.replaceChildren(el('p','','正在读取文件夹…'));
   try{const data=await native('projectFolderList',{workspaceId:workspace.id,path:next});if(version!==revision||!host.isConnected)return;host.replaceChildren();
    const heading=el('div','project-folder-heading');heading.append(el('h2','','项目文件夹'));const tools=el('div','project-folder-tools');
    if(data.folder){tools.append(button('刷新目录',()=>load(relative)),button('打开文件夹',()=>native('projectFolderOpen',{workspaceId:workspace.id})));if(!workspace.archived)tools.append(button('更换',()=>{if(busy)throw Error('正在导入，请稍后');return connectFolder(workspace);}),button('断开连接',async()=>{if(busy)throw Error('正在导入，请稍后');confirmAction('断开文件夹连接','断开后不再浏览这个本机目录；已导入的资料和学习记录保留。',async()=>{await native('projectFolderDisconnect',{workspaceId:workspace.id});selected.clear();await load();},'断开连接');}));}
    else if(!workspace.archived)tools.append(button('选择文件夹',()=>connectFolder(workspace)));heading.append(tools);host.append(heading);
    if(!data.folder){host.append(el('p','project-folder-caption','连接本机资料文件夹，浏览目录后选择要导入的文件。'));return;}
    const pathLine=el('p','project-folder-path',data.folder.path);pathLine.title=data.folder.path;host.append(pathLine,el('p','project-folder-caption','只复制选中的资料，原文件保持原样。导入后在提问时勾选发送。'));
    const crumbs=el('nav','project-folder-crumbs');crumbs.setAttribute('aria-label','文件目录');crumbs.append(button(data.folder.name,()=>load(''),'project-text-button'));const parts=next?next.split('/'):[];parts.forEach((part,i)=>crumbs.append(el('span','','/'),button(part,()=>load(parts.slice(0,i+1).join('/')),'project-text-button')));host.append(crumbs);
    const list=el('div','project-folder-list');for(const entry of data.entries){const row=el('div','project-file-row');
     if(entry.kind==='directory'){const open=button(entry.name,()=>load(entry.path),'project-folder-open');open.prepend(icon('folder'));row.append(open,el('span','project-file-meta','文件夹'));}
     else{const label=el('label','project-file-choice'),check=el('input');check.type='checkbox';check.dataset.path=entry.path;check.disabled=workspace.archived||!entry.supported||!!entry.reason;check.checked=selected.has(entry.path);check.setAttribute('aria-label','选择文件 '+entry.name);check.onchange=()=>{if(check.checked)selected.add(entry.path);else selected.delete(entry.path);update();};label.append(check,icon('file'),el('span','',entry.name));row.append(label,el('span','project-file-meta',entry.reason||(!entry.supported?'暂不支持':entry.bytes<1024?entry.bytes+' B':Math.ceil(entry.bytes/1024)+' KB')));}list.append(row);}
    if(!data.entries.length)list.append(el('p','project-empty','此目录没有可显示的普通文件。'));host.append(list);if(data.truncated)host.append(el('p','project-folder-caption','此目录较大，仅显示前500项。可进入具体子文件夹选择。'));
    const footer=el('div','project-folder-footer'),count=el('span','project-file-meta'),clear=button('清空选择',()=>{selected.clear();return load(relative);}),importButton=button('导入已选资料',async()=>{
     if(busy)return;busy=true;importButton.disabled=true;clear.disabled=true;status.dataset.state='pending';status.textContent='正在复制资料…';
     try{const j=await native('projectFolderImport',{workspaceId:workspace.id,paths:[...selected]});const errors=j.results.filter(r=>r.error),success=j.results.filter(r=>!r.error);success.forEach(r=>selected.delete(r.path));status.dataset.state=errors.length?'error':'done';status.textContent='已加入 '+success.length+' 份资料'+(success.some(r=>r.reused)?'（复用 '+success.filter(r=>r.reused).length+' 份）':'')+(errors.length?'；'+errors.map(r=>r.path+'：'+r.error).join('；'):'。到“项目资料”查看解析结果。');await window.FileUI?.refresh();}
     catch(error){status.dataset.state='error';status.textContent=error.message;}finally{busy=false;clear.disabled=false;update();}
    },'project-primary'),status=el('p','project-folder-status');status.setAttribute('role','status');
    function update(){for(const check of list.querySelectorAll('input[type=checkbox]'))check.checked=selected.has(check.dataset.path);count.textContent='已选 '+selected.size+' 份';importButton.disabled=busy||!selected.size||workspace.archived;}
    footer.append(count,clear,importButton);host.append(footer,status);update();
   }catch(error){if(version!==revision)return;host.replaceChildren(el('p','project-error',error.message),button('重新选择文件夹',()=>connectFolder(workspace)));}
  }
  await load();
 }
 function icon(name){const n=document.createElementNS('http://www.w3.org/2000/svg','svg');n.setAttribute('viewBox','0 0 24 24');n.setAttribute('width','18');n.setAttribute('height','18');n.setAttribute('fill','none');n.setAttribute('stroke','currentColor');n.setAttribute('stroke-width','1.6');n.setAttribute('stroke-linecap','round');n.setAttribute('stroke-linejoin','round');n.setAttribute('aria-hidden','true');const p=document.createElementNS(n.namespaceURI,'path');p.setAttribute('d',name==='folder'?'M3 7V5h6l2 2h10v12H3Z':'M6 3h8l4 4v14H6Z M14 3v5h4 M9 12h6 M9 16h6');n.append(p);return n;}

 function confirmAction(title,message,action,label='确认'){
  const body=el('div'),status=el('p','project-form-status'),actions=el('div','project-confirm-actions');status.setAttribute('role','status');let d;
  const cancel=button('取消',()=>d.close()),confirm=button(label,async()=>{confirm.disabled=true;cancel.disabled=true;try{await action();d.close();}catch(error){status.textContent=error.message;}finally{confirm.disabled=false;cancel.disabled=false;}},'project-danger');actions.append(cancel,confirm);body.append(el('p','',message),status,actions);d=modal(title,body);
 }
 function disclosure(label,items){const details=el('details','chat-overflow project-overflow'),summary=el('summary','project-button',label==='对话操作'?'⋯':label);summary.setAttribute('aria-label',label);const menu=el('div','chat-menu');menu.append(...items);details.append(summary,menu);return details;}
 function switchProjectTab(next){projectTab=next;params.set('tab',next);history.replaceState(null,'','/projects/?'+params);return renderPage().then(()=>document.querySelector('[data-project-tab][aria-selected="true"]')?.focus());}
 function projectTabs(){const nav=el('div','project-content-tabs');nav.setAttribute('role','tablist');nav.setAttribute('aria-label','项目内容');const tabs=[];
  for(const [value,name] of [['conversations','对话'],['materials','资料']]){const tab=button(name,()=>switchProjectTab(value));tab.dataset.projectTab=value;tab.id='project-tab-'+value;tab.setAttribute('role','tab');tab.setAttribute('aria-selected',String(projectTab===value));tab.setAttribute('aria-controls','project-tab-content');tab.tabIndex=projectTab===value?0:-1;tabs.push(tab);nav.append(tab);}
  tabs.forEach((tab,index)=>tab.onkeydown=event=>{if(['ArrowLeft','ArrowRight','Home','End'].includes(event.key)){event.preventDefault();const value=event.key==='Home'?'conversations':event.key==='End'?'materials':index?'conversations':'materials';switchProjectTab(value);}});return nav;
 }
 async function renderMaterials(host,workspace){
  const heading=el('div','project-material-heading');heading.append(el('h2','','已导入资料'),button(workspace.archived?'查看资料':'上传与管理',chooseSources));const search=el('input','project-search');search.setAttribute('aria-label','搜索已导入资料');search.placeholder='搜索文件名';const content=el('div','project-imported-list'),folder=el('section','project-folder-section');folder.setAttribute('aria-label','项目文件夹');host.append(heading,search,content,folder);let entries=[],version=0,timer;
  function draw(){const query=search.value.trim().toLocaleLowerCase(),visible=entries.filter(f=>(f.relativePath||f.name).toLocaleLowerCase().includes(query));content.replaceChildren();
   for(const file of visible){const row=el('article','project-imported-row'),body=el('div'),open=button(file.name,async()=>{await chooseSources();await window.FileUI.view(file.id);},'project-file-title');const label={queued:'等待解析',parsing:'正在解析',ready:'可用于提问',failed:'解析失败'};body.append(open,el('p','project-file-meta',(label[file.status]||file.status)+(file.relativePath?' · '+file.relativePath:'')));row.append(icon('file'),body);if(file.error)body.append(el('p','project-error',file.error));content.append(row);}
   if(!visible.length)content.append(el('p','project-empty',query?'没有匹配的文件。':'还没有资料。可以上传文件，或从下方的本机文件夹选择导入。'));
  }
  async function load(){const v=++version;try{const j=await request('/api/files?scope='+workspace.id);if(v!==version||!host.isConnected)return;entries=j.files||[];draw();if(entries.some(f=>['queued','parsing'].includes(f.status)))timer=setTimeout(load,1600);}catch(error){if(host.isConnected)content.replaceChildren(el('p','project-error',error.message),button('重试',load));}}
  search.oninput=draw;await load();await renderFolder(folder,workspace);
  if(!host.isConnected)return;const changed=event=>{if(!host.isConnected){document.removeEventListener('project-files-changed',changed);clearTimeout(timer);return;}if(event.detail?.scope===workspace.id){clearTimeout(timer);load();}};document.addEventListener('project-files-changed',changed);cleanupMaterials=()=>{version++;clearTimeout(timer);document.removeEventListener('project-files-changed',changed);};
 }
 async function renderPage(){
  const host=document.getElementById('project-content');if(!host)return;cleanupMaterials();const v=++viewVersion,id=params.get('id');
  try{
   if(!id){const view=params.get('view')||'active',j=await request('/api/workspaces?'+new URLSearchParams({view,q:projectQuery}));if(v!==viewVersion)return;host.replaceChildren();const header=el('div','project-page-heading'),create=el('div','project-heading-actions');create.append(button('从文件夹新建',()=>connectFolder(null)),button('新建项目',()=>editProject(null),'project-primary'));header.append(el('h1','','学习项目'),create);host.append(header,el('p','project-page-description','把同一课题的学习、讨论和资料放在一起。'));
    const tools=el('div','project-page-tools'),search=el('input','project-search');search.placeholder='搜索项目';search.setAttribute('aria-label','搜索学习项目');search.value=projectQuery;let timer;search.oninput=()=>{clearTimeout(timer);projectQuery=search.value;timer=setTimeout(()=>renderPage().then(()=>{const input=host.querySelector('input');input?.focus();input?.setSelectionRange(projectQuery.length,projectQuery.length);}),250);};tools.append(search);
    for(const [key,title] of [['active','进行中'],['archived','已归档'],['removed','已移除']])tools.append(link(title,'/projects/?view='+key,key===view?'project-filter active':'project-filter'));host.append(tools);const list=el('div','project-list');
    for(const w of j.workspaces){const row=el('article','project-list-row'),body=el('div');body.append(view==='removed'?el('strong','',w.title):link(w.title,'/projects/?id='+w.id,'project-list-title'),el('p','',w.description||'尚未添加项目说明'));row.append(icon('folder'),body,el('span','project-count',w.count+' 场对话'));if(view==='removed')row.append(button('恢复项目',async()=>{await request('/api/workspaces/'+w.id+'/restore',{});await refresh();}));list.append(row);}if(!j.workspaces.length)list.append(el('p','project-empty','这里还没有项目。'));host.append(list);return;
   }
   const j=await request('/api/workspaces/'+encodeURIComponent(id)+'?'+new URLSearchParams({q:projectQuery,page:String(projectPage),mode:projectMode}));if(v!==viewVersion)return;current=j.workspace;renderTree();window.ChatHistory?.updateNewLinks();host.replaceChildren();document.getElementById('project-breadcrumb').textContent=' / '+current.title;document.title=current.title+' · 一问生枝';
   const heading=el('div','project-page-heading');heading.append(el('h1','',current.title));host.append(heading,el('p','project-page-description',current.description||'围绕一个课题，逐步积累理解。'));
   const actions=el('div','project-page-actions');if(!current.archived){const create=el('div','project-new-conversation');create.append(link('新建对话',window.ChatHistory.newURL(window.ChatHistory.lastMode(),id),'project-primary'));actions.append(create);}else host.append(el('p','project-archive-note','项目已归档，已有对话和资料仍可查看。'));
   actions.append(button('资料',()=>switchProjectTab('materials')));
   const options=[button('编辑项目',()=>editProject(current))];if(!current.archived)options.push(button('加入已有对话',()=>addExisting(current)));
   options.push(button(current.archived?'取消归档':'归档项目',()=>{const change=async()=>{await request('/api/workspaces/'+id,{archived:!current.archived},'PATCH');await refresh();};return current.archived?change():confirmAction('归档项目','归档后项目不再出现在进行中的侧栏列表；对话和资料保留，可随时取消归档。',change,'归档项目');}));
   const ordered=all.filter(w=>!w.archived),position=ordered.findIndex(w=>w.id===id);for(const [step,text] of [[-1,'向上排列'],[1,'向下排列']]){const move=button(text,async()=>{const ids=ordered.map(w=>w.id);[ids[position],ids[position+step]]=[ids[position+step],ids[position]];await request('/api/workspaces/order',{ids});await refresh();});move.disabled=position<0||position+step<0||position+step>=ordered.length;options.push(move);}
   options.push(button('移除项目分组',()=>confirmAction('移除项目分组','对话回到未分组记录，学习内容与已导入资料保留。可在“已移除”中恢复此分组。',async()=>{await request('/api/workspaces/'+id,{},'DELETE');location.assign('/projects/');},'移除分组'),'project-danger'));
   actions.append(disclosure('更多',options));host.append(actions,projectTabs());const panel=el('section','project-tab-content');panel.id='project-tab-content';panel.setAttribute('role','tabpanel');panel.setAttribute('aria-labelledby','project-tab-'+projectTab);host.append(panel);
   if(projectTab==='materials'){await renderMaterials(panel,current);return;}
   const tools=el('div','project-page-tools'),search=el('input','project-search'),filter=el('select','project-mode-filter');search.placeholder='搜索项目中的对话';search.setAttribute('aria-label','搜索项目中的对话');search.value=projectQuery;filter.setAttribute('aria-label','筛选对话模式');
   for(const [value,name] of [['','全部模式'],['learning','延伸'],['discussion','分枝']]){const option=el('option','',name);option.value=value;filter.append(option);}filter.value=projectMode;filter.onchange=()=>{projectMode=filter.value;projectPage=1;return renderPage();};let timer;
   search.oninput=()=>{clearTimeout(timer);projectQuery=search.value;projectPage=1;timer=setTimeout(()=>renderPage().then(()=>{const input=host.querySelector('input');input?.focus();input?.setSelectionRange(projectQuery.length,projectQuery.length);}),250);};tools.append(search,filter,el('span','project-count',j.total+' 场对话'));panel.append(tools);
   const list=el('div','project-conversations');for(const item of j.records){const row=el('article','project-conversation-row'),body=el('div');body.append(link(item.title,item.url,'project-conversation-title'),el('span','project-conversation-kind',item.kind==='learning'?'延伸':'分枝'));row.append(body,disclosure('对话操作',[button('移出项目',async()=>{await request('/api/workspaces/'+id+'/members?'+new URLSearchParams({kind:item.kind,id:item.id}),{},'DELETE');await refresh();})]));list.append(row);}if(!j.records.length)list.append(el('p','project-empty',projectQuery||projectMode?'没有匹配的对话。':'点击“新建对话”开始，或通过“更多”加入已有对话。'));panel.append(list);
   const pager=el('div','project-pager'),prev=button('上一页',()=>{projectPage--;return renderPage();}),next=button('下一页',()=>{projectPage++;return renderPage();});prev.disabled=j.page<=1;next.disabled=j.page>=j.pages;pager.append(prev,el('span','',j.page+' / '+j.pages),next);if(j.pages>1)panel.append(pager);
  }catch(error){if(v===viewVersion)host.replaceChildren(el('p','project-error',error.message),button('重试',renderPage),link('返回项目列表','/projects/'));}
 }
 const ready=(async()=>{mountSide();all=(await request('/api/workspaces?view=all')).workspaces;const ref=conversationRef(),id=params.get(isProjectPage?'id':'workspace');if(id)current=all.find(w=>w.id===id)||null;else if(ref)current=(await request('/api/workspaces/context?'+new URLSearchParams(ref))).workspace;renderTree();renderContext();if(isProjectPage)await renderPage();if(!ref&&!params.has('temporary')&&current){await window.FileUI?.ready;window.FileUI?.useDraftScope(current.id);await window.FileUI?.ready;}scopeChooser();})();
 window.ProjectUI={ready,get workspaceId(){return current?.id||'';},chooseFor,chooseForMany,chooseSources};
 ready.catch(error=>{notify(error.message);if(tree)tree.replaceChildren(el('p','project-error','项目暂时无法读取。'),button('重试',()=>location.reload()));});
 document.addEventListener('click',event=>{if(event.target.closest('.file-open'))setTimeout(scopeChooser,0);});
 document.addEventListener('project-membership-changed',()=>refresh().catch(error=>notify(error.message)));
})();

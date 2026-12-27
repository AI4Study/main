(() => {
 if(window.FileUI)return;
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const first=location.pathname.split('/').filter(Boolean)[0];
 let scope=first&&!['projects','learn','library','discuss','quick','prompts','_course'].includes(first)?first:'library',items=[],busy=false,refreshing=null,detailId='',detailData=null,shownUnits=0,lastSignature='';
 const privateScope=value=>/^temp(?:chat|files)-[0-9a-f]{32}$/.test(value);
 let explicitSelection=false;let selected={};try{if(!privateScope(scope))selected=JSON.parse(localStorage.getItem('file-selection:'+scope)||'{}');}catch{}
 let defaultScope=scope;
 const draftSelections=new Map();
 let composerKey='chat';
 const selectionKey=()=>JSON.stringify([scope,composerKey]);
 const persist=()=>{try{if(!privateScope(scope)&&composerKey==='chat')localStorage.setItem('file-selection:'+scope,JSON.stringify(selected));}catch{}paintBar();};
 const css=document.createElement('link');css.rel='stylesheet';css.href='/files-ui.css';document.head.append(css);
 const compact=document.querySelector('[data-chat-attachments]');
 const maxFiles=50,maxSelected=12,maxBytes=100*1024*1024;
 const fileDrag=transfer=>transfer?.types.includes('Files');
 const chips=document.querySelector('[data-chat-file-list]');
 const bar=document.createElement('div');
 bar.className=compact?'file-attach-tools':'file-attach-bar';
 bar.innerHTML=compact
  ? '<details class="file-menu"><summary class="file-upload" title="添加附件" aria-label="添加附件">＋</summary><div class="file-menu-items"><button type="button" data-file-pick>上传文件</button><button type="button" data-folder-pick>上传文件夹</button><button type="button" class="file-open">从资料库选择</button></div></details><span class="file-inline-status" role="status" hidden></span>'
  : '<button type="button" class="file-open">＋ 图片 / 文件</button><span class="file-count">PDF · PPT · Word · 图片</span>';
 const anchor=compact||document.querySelector('.composer-footer')||document.querySelector('.discussion-setup .row')||document.querySelector('#quick-form')||document.querySelector('#ask-form');
 if(anchor)anchor.append(bar);else {bar.classList.add('file-floating');document.body.append(bar);}
 const overlay=document.createElement('div');overlay.className='file-overlay';overlay.hidden=true;overlay.innerHTML=`<section class="file-dialog" role="dialog" aria-modal="true" aria-label="资料库"><header><div><h2>图片与文件</h2><p>${scope==='library'?'工作台资料库 · 可用于新学习和讨论':'当前主题资料 · 与项目一起保存'}</p></div><button class="file-close" type="button">关闭</button></header><div class="file-drop" tabindex="0" role="button" aria-label="上传文件"><b>拖入文件或文件夹，或点击选择文件</b><span>单个文件最多 100MB，资料库最多 50 份／总计 300MB；每次提问最多带 12 份。</span></div><p class="file-explain">上传后可直接提问。软件在本机查找相关内容，支持视觉的模型可按需查看 PDF 页面。</p><p class="file-message" role="status"></p><div class="file-layout"><div class="file-list"></div><div class="file-preview"><p>点击文件名查看解析内容和来源。</p></div></div><details class="file-tools"><summary>内置解析工具与格式</summary><p>PDF.js：PDF 文字与指定页视觉预览；Office XML：PPTX（表格、备注与图表保存数据）、DOCX（段落与表格行列）、XLSX、ODT、ODP、ODS；CFB：旧 PPT 基础文字；word-extractor：旧 DOC 正文；图片解码器：PNG/JPEG/WebP/GIF/BMP；文本：TXT/Markdown/CSV/JSON/HTML。无需安装 Office 或 Python。扫描件、图表和图片通过视觉模型读取。</p><p>不运行文件里的宏、脚本、公式或外部链接。旧 PPT 内容顺序和复杂图表可能不完整，建议另存 PDF/PPTX。其他格式可保存原文件，发送时仅提供文件名。</p></details></section>`;
 document.body.append(overlay);
 const pick=document.createElement('input'),folder=document.createElement('input');
 pick.type=folder.type='file';
 pick.multiple=folder.multiple=true;
 folder.setAttribute('webkitdirectory','');
 pick.hidden=folder.hidden=true;
 document.body.append(pick,folder);
 const $=s=>overlay.querySelector(s);
 const inlineStatus=bar.querySelector('.file-inline-status');
 let libraryTrigger;
 function message(text) {
  const notice=$('.file-message');
  if(window.ThinkingStatus)window.ThinkingStatus.stop(notice,text);
  else notice.textContent=text;
  if(inlineStatus){inlineStatus.textContent=text;inlineStatus.hidden=!text||!overlay.hidden;}
 }
 const label={queued:'等待解析',parsing:'本机解析中',ready:'可用于提问',failed:'解析未完成'};
 const fileLabel=file=>file.opaque?'仅文件名':label[file.status]||file.status;
 function refs(chosen=selected,source=scope,list=items){
  if(busy)throw Error('文件仍在上传，请稍后发送。');
  const attached=list.filter(f=>chosen[f.id]?.on);
  if(attached.length>maxSelected)throw Error('一次最多可以发送 12 份附件，请移除多余的文件。');
  return attached.map(f=>{
   if(f.status==='failed')throw Error('「'+f.name+'」解析失败，请移除附件或重新解析。');
   if(f.status!=='ready')throw Error('请等待「'+f.name+'」解析完成，或移除附件。');
   const pick=chosen[f.id];
   return {scope:source,id:f.id,vision:!!pick.vision,units:pick.units||[],...(pick.vision&&pick.region?{region:pick.region}:{})};
  });
 }
 function paintBar(){
  const attached=items.filter(f=>selected[f.id]?.on);
  const count=bar.querySelector('.file-count');
  if(count)count.textContent=attached.length?'已选 '+attached.length+' 份资料':'PDF · PPT · Word · 图片';
  if(!chips)return;
  const signature=JSON.stringify(attached.map(({id,name,status,relativePath,opaque})=>[id,name,status,relativePath,opaque]));
  if(chips.dataset.signature===signature)return;
  chips.dataset.signature=signature;
  chips.hidden=!attached.length;
  chips.innerHTML=attached.map(f=>
   '<div class="file-chip"><button type="button" class="file-chip-name" data-attachment-preview="'+esc(f.id)+'" title="'+esc(f.relativePath||f.name)+'">'+esc(f.name)+'</button>'+
   (f.status==='ready'&&!f.opaque?'':'<span class="file-chip-status">'+esc(fileLabel(f))+'</span>')+
   '<button type="button" class="file-chip-remove" data-attachment-remove="'+esc(f.id)+'" aria-label="从本次对话移除 '+esc(f.name)+'" title="移除附件">×</button></div>'
  ).join('');
 }
 function paintList(){
  $('.file-list').innerHTML=items.length?items.map(f=>`<article class="file-item ${f.id===detailId?'current':''}"><div class="file-row"><input type="checkbox" data-select="${f.id}" aria-label="带上 ${esc(f.name)}" ${selected[f.id]?.on?'checked':''}><button class="file-name" data-preview="${f.id}" title="查看解析内容">${esc(f.name)}</button></div><p>${esc(fileLabel(f))} · ${f.bytes<1024?f.bytes+' B':(f.bytes/1024).toFixed(0)+' KB'}${f.status==='ready'&&!f.opaque?' · '+f.units+' 处来源 / '+f.characters+' 字 / '+f.images+' 图':''}${f.relativePath?' · '+esc(f.relativePath):''}</p>${f.error?'<p class="file-error">'+esc(f.error)+'</p>':''}<div class="file-row">${f.images?'<label><input type="checkbox" data-vision="'+f.id+'" '+(selected[f.id]?.vision?'checked':'')+'>发送原图</label>':''}<button data-preview="${f.id}">预览</button><button data-remove="${f.id}" title="移入可恢复的已删除文件夹">移除</button></div></article>`).join(''):'<p>还没有文件。上传后可预览，再勾选随问题发送。</p>';
  paintBar();
 }
 async function call(url,body,method='POST'){
  const r=await fetch(url,body===undefined?{cache:'no-store'}:{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const j=await r.json();if(!r.ok)throw Error(j.message||'文件操作未完成');return j;
 }
 const route=(id='',action='')=>'/api/files'+(id?'/'+id:'')+(action?'/'+action:'')+'?scope='+encodeURIComponent(scope);
 function refresh(){
  if(!refreshing)refreshing=loadList().finally(()=>{refreshing=null;});
  return refreshing;
 }
 async function reloadAfterChange(){
  if(refreshing)await refreshing;
  return refresh();
 }
 async function loadList(){
  const requestedScope=scope;
  try{
   const j=await call(route());
   if(requestedScope!==scope)return;
   items=j.files||[];
   for(const f of items)if(!explicitSelection&&f.autoSelect&&!Object.hasOwn(selected,f.id)){selected[f.id]={on:true,vision:f.defaultVision,units:f.defaultUnits||[]};persist();}
   const signature=JSON.stringify(items);
   if(signature!==lastSignature){lastSignature=signature;document.dispatchEvent(new CustomEvent('project-files-changed',{detail:{scope}}));paintList();if(detailId)await preview(detailId);}
   paintBar();
   if(detailId){
    const openedFile=detailId,f=items.find(f=>f.id===openedFile);
    if(f?.taskId){
     const task=await call('/api/tasks/'+f.taskId);
     if(requestedScope!==scope||openedFile!==detailId)return;
     if(task.status==='failed')message(task.error?.message||'任务未完成');
     else if(task.status==='running'||task.status==='queued'){
      if(task.kind==='file-ocr'&&window.ThinkingStatus){
       ThinkingStatus.start($('.file-message'),task.startedAt,task.progress);
       if(inlineStatus)inlineStatus.hidden=true;
      }else message(task.progress||'正在处理文件');
     }else window.ThinkingStatus?.stop($('.file-message'));
    }else window.ThinkingStatus?.stop($('.file-message'));
   }else window.ThinkingStatus?.stop($('.file-message'));
  }catch(e){if(requestedScope===scope)message(e.message);}
 }
 async function upload(readEntries,options={}){
  if(busy){message('上一次上传仍在进行。');return;}
  busy=true;
  const errors=[];
  let uploaded=0,metadata=0,storedOnly=0;
  try {
   const list=await readEntries();
   if(!list.length){message('没有可上传的文件。');return;}
   const existing=items.filter(file=>selected[file.id]?.on).length;
   for(const {file,relativePath} of list.slice(0,maxFiles)){
    if(file.size>maxBytes){errors.push(file.name+' 超过 100MB');continue;}
    message('正在上传：'+file.name);
    try{
     const response=await fetch(route(),{method:'POST',headers:{'Content-Type':'application/octet-stream','X-File-Name':encodeURIComponent(file.name),'X-File-Path':encodeURIComponent(relativePath||'')},body:file});
     const result=await response.json();
     if(!response.ok)throw Error(result.message||'文件上传未完成');
     const attach=options.attach!==false&&existing+uploaded-storedOnly<maxSelected;
     selected[result.id]={on:attach,vision:!result.opaque&&/\.(png|jpe?g|webp|gif|bmp)$/i.test(file.name),units:[]};
     items=[...items,{id:result.id,name:file.name,relativePath,bytes:file.size,status:result.opaque?'ready':'queued',opaque:result.opaque}];
     uploaded++;
     if(result.opaque)metadata++;
     if(!attach)storedOnly++;
     persist();
    }catch(error){errors.push(file.name+'：'+error.message);}
   }
   await reloadAfterChange();
   const notes=[];
   if(storedOnly)notes.push(storedOnly+' 份已存入资料库，可按需附加');
   if(metadata)notes.push(metadata+' 份仅提供文件名');
   if(list.length>maxFiles)notes.push('这次最多接收前 '+maxFiles+' 份文件');
   if(errors.length)notes.push(errors[0]+(errors.length>1?'，另有 '+(errors.length-1)+' 份未上传':''));
   if(!notes.length&&!overlay.hidden&&uploaded)notes.push('已上传 '+uploaded+' 份文件');
   message(notes.join(' · '));
  } catch (error) {
   message(error.message||'无法读取所选文件');
  } finally {
   busy=false;
   pick.value=folder.value='';
  }
  return {uploaded,errors,metadata};
 }
 const picked=list=>Array.from(list).slice(0,maxFiles+1).map(file=>({file,relativePath:file.webkitRelativePath||''}));
 function receiveDrop(transfer) {
  // Entries and the fallback files have to be captured during the drop event.
  const items=Array.from(transfer.items||[]).filter(item=>item.kind==='file');
  const entries=items.map(item=>({entry:item.webkitGetAsEntry?.(),file:item.getAsFile()}));
  const fallback=picked(transfer.files);
  return upload(async()=>{
   if(!entries.some(item=>item.entry))return fallback;
   const found=[];
   async function visit(entry,parents=''){
    if(found.length>maxFiles)return;
    if(entry.isFile){
     const file=await new Promise((resolve,reject)=>entry.file(resolve,reject));
     found.push({file,relativePath:parents?parents+file.name:''});
    }else if(entry.isDirectory){
     const reader=entry.createReader();
     while(found.length<=maxFiles){
      const children=await new Promise((resolve,reject)=>reader.readEntries(resolve,reject));
      if(!children.length)break;
      for(const child of children)await visit(child,parents+entry.name+'/');
     }
    }
   }
   for(const {entry,file} of entries){
    if(found.length>maxFiles)break;
    if(entry)await visit(entry);
    else if(file)found.push({file,relativePath:file.webkitRelativePath||''});
   }
   return found;
  });
 }
 function dropTarget(target){
  if(!target)return;
  target.addEventListener('dragover',event=>{
   if(!fileDrag(event.dataTransfer))return;
   event.preventDefault();
   event.dataTransfer.dropEffect='copy';
   target.classList.add('file-drag-over');
  });
  target.addEventListener('dragleave',event=>{
   if(!target.contains(event.relatedTarget))target.classList.remove('file-drag-over');
  });
  target.addEventListener('drop',event=>{
   target.classList.remove('file-drag-over');
   if(!fileDrag(event.dataTransfer))return;
   event.preventDefault();
   event.stopPropagation();
   receiveDrop(event.dataTransfer);
  });
 }
 window.addEventListener('dragover',event=>{if(fileDrag(event.dataTransfer))event.preventDefault();});
 window.addEventListener('drop',event=>{if(fileDrag(event.dataTransfer))event.preventDefault();});
 async function preview(id){
  if(detailId!==id)window.ThinkingStatus?.stop($('.file-message'));
  detailId=id;const d=await call(route(id));if(detailId!==id)return;detailData=d;const parsed=d.parsed;
  const base=route(id,'asset');
  $('.file-preview').innerHTML=`<h3>${esc(d.name)}</h3><p>${esc(fileLabel(d))}${parsed?' · '+esc(parsed.tool):''}${parsed?.pageCount?' · '+parsed.pageCount+' 页':''}${d.relativePath?' · '+esc(d.relativePath):''}</p><a href="${base}&name=original" download>下载原文件</a> ${d.opaque?'':'<button data-parse="'+id+'">重新解析</button>'}${d.error?'<p class="file-error">'+esc(d.error)+'</p>':''}`+
  (parsed?`<div class="file-warnings">${parsed.warnings.map(w=>'<p>'+esc(w)+'</p>').join('')}</div><label class="file-range">搜索范围（来源编号，如 1,3-5；留空搜索整份）<input id="file-unit-range" value="${esc((selected[id]?.units||[]).join(','))}" placeholder="全部"></label><p>${parsed.pageCount?'可以直接问“第 350 页的图表示什么？”。':''}回答下方会标注本次实际读取的来源。</p>`+
   (d.ext==='pdf'?'<label class="file-range">PDF 视觉预览页（最多 8 页）<input id="file-pdf-pages" placeholder="例如 4-6"></label><button data-pages="'+id+'">生成这些页的预览</button>':'')+
   ((d.ext==='pdf'||parsed.images.length)?'<button data-ocr="'+id+'">逐页识图 / OCR（所选范围或预览页）</button>'+(d.ext==='pdf'&&parsed.pageCount<=120?'<button data-read-all="'+id+'">逐页读整份 PDF（'+parsed.pageCount+' 页，最多 '+parsed.pageCount+' 次模型请求）</button>':d.ext==='pdf'?'<p>整份超过 120 页，请用上方来源范围分批识图；每页完成后保存，下次可跳过已读页。</p>':'')+'<div class="file-images">'+parsed.images.map(im=>'<figure><img loading="lazy" src="'+base+'&name='+im.name+'" alt="'+esc(im.label)+'"><figcaption>'+esc(im.label)+'</figcaption></figure>').join('')+'</div>':'')+
   '<div class="file-extracted"></div><button type="button" data-more-units>再显示 20 条来源</button>':d.opaque?'<p>原文件可下载。模型只能看到文件名，无法读取这个格式的内容。</p>':'<p>解析完成后，这里会显示按来源组织的文字与图片。</p>');
  shownUnits=0;
  if(parsed)appendUnits();
 }
 function appendUnits(){
  const units=detailData?.parsed?.units||[];
  const target=$('.file-extracted');
  if(!target)return;
  const next=units.slice(shownUnits,shownUnits+20);
  target.insertAdjacentHTML('beforeend',next.map(unit=>'<section><h4>来源 '+unit.index+' · '+esc(unit.label)+'</h4><pre>'+esc(unit.text||(unit.readError?'这页文字提取失败，可按页看图。':'无文字层，可按页看图。'))+'</pre></section>').join(''));
  shownUnits+=next.length;
  $('[data-more-units]').hidden=shownUnits>=units.length;
 }
 function range(value){
  if(!value.trim())return [];const nums=new Set();
  for(const part of value.split(/[,，]/)){const m=part.trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/);if(!m)throw Error('范围格式示例：1,3-5');const a=Number(m[1]),b=Number(m[2]||m[1]);if(a<1||b<a||!Number.isSafeInteger(b)||b-a>=1000)throw Error('范围超出可选来源');for(let i=a;i<=b;i++)nums.add(i);}
  return [...nums];
 }
 function scopeHint(){
  const temporary=privateScope(scope);
  overlay.querySelector('header p').textContent=temporary?'临时附件 · 退出应用后清除':scope==='library'?'工作台资料库':'当前学习项目资料';
  if(compact)bar.querySelector('.file-open').textContent=temporary?'查看临时附件':'从资料库选择';
 }
 const open=async(trigger=bar.querySelector('.file-open'))=>{
  libraryTrigger=trigger;
  scopeHint();
  overlay.hidden=false;
  if(inlineStatus)inlineStatus.hidden=true;
  await refresh();
  $('.file-close').focus();
 };
 function close(){overlay.hidden=true;libraryTrigger?.focus();}
 function clearSelection(refs){
  for(const ref of refs)if(ref.scope===scope&&selected[ref.id])selected[ref.id].on=false;
  persist();
  paintList();
 }
 function switchSelection(nextScope,nextKey){
  if(nextScope===scope&&nextKey===composerKey)return;
  draftSelections.set(selectionKey(),{selected,explicitSelection});
  scope=nextScope;composerKey=nextKey;
  const saved=draftSelections.get(selectionKey());
  selected=saved?.selected||{};
  explicitSelection=saved?.explicitSelection??nextKey!=='chat';
 }
 window.FileUI={captureSelection(){
  const chosen=selected,source=scope,ready=window.FileUI.ready;
  return {
   async refs(){
    await ready;
    const list=source===scope?items:(await call('/api/files?scope='+encodeURIComponent(source))).files||[];
    return refs(chosen,source,list);
   },
   clear(list){
    for(const ref of list)if(ref.scope===source&&chosen[ref.id])chosen[ref.id].on=false;
    if(selected===chosen){persist();paintList();}
   },
  };
 },setComposer(form,key){
  if(!compact||!chips)return;
  if(key!==composerKey){switchSelection(scope,key);paintList();}
  const tools=form.querySelector('[data-attachment-mount],[data-chat-attachments]');
  const chipHost=form.querySelector('[data-file-chip-mount]');
  if(tools&&bar.parentNode!==tools)tools.append(bar);
  if(chipHost){if(chips.parentNode!==chipHost)chipHost.append(chips);}
  else if(chips.parentNode!==form)form.insertBefore(chips,form.querySelector('.chat-controls'));
 },importFiles:list=>upload(()=>picked(list),{attach:false}),selection:refs,open,view:preview,refresh,clearSelection,get scope(){return scope;},isUploading:()=>busy,hasSelection:()=>Object.values(selected).some(item=>item.on),useDraftScope(nextScope){
  const next=nextScope||defaultScope;
  if(next===scope)return;
  switchSelection(next,composerKey);
  items=[];detailId='';lastSignature='';paintList();scopeHint();
  window.FileUI.ready=reloadAfterChange();
 },async setSelection(refs,nextScope='library'){
  await window.FileUI.ready;
  if(refreshing)await refreshing;
  scope=defaultScope=nextScope;explicitSelection=true;
  selected=Object.fromEntries(refs.filter(r=>(r.scope||'library')===scope).map(r=>[r.id,{on:true,vision:!!r.vision,units:r.units||[],...(r.region?{region:r.region}:{})}]));
  items=[];detailId='';lastSignature='';persist();
  await refresh();
  scopeHint();
 }};
 const menu=bar.querySelector('.file-menu');
 const uploadButton=menu?.querySelector('summary');
 bar.querySelector('.file-open').onclick=event=>{
  if(menu)menu.open=false;
  open(uploadButton||event.currentTarget);
 };
 $('.file-close').onclick=close;
 overlay.addEventListener('keydown',e=>{if(e.key==='Escape'){close();return;}if(e.key==='Tab'){const controls=[...overlay.querySelectorAll('button,input,a,summary,[tabindex]')].filter(x=>!x.disabled&&x.getClientRects().length),a=controls[0],b=controls.at(-1);if(e.shiftKey&&document.activeElement===a){e.preventDefault();b?.focus();}else if(!e.shiftKey&&document.activeElement===b){e.preventDefault();a?.focus();}}});
 const drop=$('.file-drop');
 drop.onclick=()=>pick.click();
 drop.onkeydown=event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();pick.click();}};
 for(const input of [pick,folder])input.onchange=()=>{
  const result=picked(input.files);
  if(result.length)upload(()=>result);
 };
 dropTarget(drop);
 if(compact){
  bar.querySelector('[data-file-pick]').onclick=()=>{menu.open=false;pick.click();};
  bar.querySelector('[data-folder-pick]').onclick=()=>{menu.open=false;folder.click();};
  document.addEventListener('click',event=>{if(menu.open&&!menu.contains(event.target))menu.open=false;});
  menu.addEventListener('keydown',event=>{if(event.key==='Escape'&&menu.open){event.stopPropagation();menu.open=false;uploadButton.focus();}});
  const composers=document.querySelectorAll('[data-home-mode]');
  for(const composer of composers.length?composers:[compact.closest('form,[data-attachment-composer]')]){
   dropTarget(composer);
   composer?.addEventListener('paste',event=>{
    if(event.clipboardData?.files.length){event.preventDefault();upload(()=>picked(event.clipboardData.files));}
   });
  }
  chips?.addEventListener('click',async event=>{
   const button=event.target.closest('button');
   if(button?.dataset.attachmentRemove){
    clearSelection([{scope,id:button.dataset.attachmentRemove}]);
    message('');
    uploadButton.focus();
   }else if(button?.dataset.attachmentPreview){
    await open(button);
    try{await preview(button.dataset.attachmentPreview);}catch(error){message(error.message);}
   }
  });
 }
 overlay.addEventListener('change',e=>{
  const id=e.target.dataset.select||e.target.dataset.vision;
  if(id){selected[id]||={on:false,vision:false,units:[]};selected[id][e.target.dataset.select?'on':'vision']=e.target.checked;persist();}
  if(e.target.id==='file-unit-range'&&detailId){try{const v=range(e.target.value);if(v.some(n=>!detailData.parsed.units.some(u=>u.index===n)))throw Error('范围包含不存在的来源编号');selected[detailId]||={on:true,vision:false};selected[detailId].units=v;persist();message('发送范围已更新');}catch(err){message(err.message);}}
 });
 overlay.addEventListener('click',async e=>{
  const b=e.target.closest('button');if(!b)return;
  try{
   if(Object.hasOwn(b.dataset,'moreUnits'))appendUnits();
   if(b.dataset.preview)await preview(b.dataset.preview);
   if(b.dataset.remove){await call(route(b.dataset.remove),{},'DELETE');delete selected[b.dataset.remove];persist();if(detailId===b.dataset.remove){detailId='';$('.file-preview').innerHTML='<p>文件已移入可恢复的已删除文件夹。</p>';}await reloadAfterChange();}
   for(const [key,action] of [['parse','parse'],['pages','parse'],['ocr','ocr'],['readAll','ocr']])if(b.dataset[key]){
    const pages=key==='pages'?range($('#file-pdf-pages').value):[];if(key==='pages'&&(!pages.length||pages.length>8))throw Error('请选择 1–8 个 PDF 页码');
    b.disabled=true;await call(route(b.dataset[key],action),{pages,readAll:key==='readAll',units:selected[b.dataset[key]]?.units||[]});if(action==='ocr'&&window.ThinkingStatus)ThinkingStatus.start($('.file-message'));
    else message(action==='ocr'?'已提交识图任务。':'已提交本机解析任务。');
    await refresh();b.disabled=false;
   }
  }catch(err){message(err.message);b.disabled=false;}
 });
 window.FileUI.ready=refresh();setInterval(()=>{if(!overlay.hidden||items.some(f=>['queued','parsing'].includes(f.status)))refresh();},1600);
 if(new URLSearchParams(location.search).has('files'))open();
})();

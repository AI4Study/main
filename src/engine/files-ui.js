(() => {
 if(window.FileUI)return;
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const first=location.pathname.split('/').filter(Boolean)[0];
 let scope=first&&!['learn','discuss','quick','prompts','_course'].includes(first)?first:'library',items=[],busy=false,refreshing=null,detailId='',detailData=null,lastSignature='';
 let explicitSelection=false;let selected={};try{selected=JSON.parse(localStorage.getItem('file-selection:'+scope)||'{}');}catch{}
 const persist=()=>{try{localStorage.setItem('file-selection:'+scope,JSON.stringify(selected));}catch{}paintBar();};
 const css=document.createElement('link');css.rel='stylesheet';css.href='/files-ui.css';document.head.append(css);
 const compact=document.querySelector('[data-chat-attachments]');
 const chips=document.querySelector('[data-chat-file-list]');
 const bar=document.createElement('div');
 bar.className=compact?'file-attach-tools':'file-attach-bar';
 bar.innerHTML=compact
  ? '<button type="button" class="file-upload" title="上传文件" aria-label="上传文件">＋</button><button type="button" class="file-open">资料库</button><span class="file-inline-status" role="status" hidden></span>'
  : '<button type="button" class="file-open">＋ 图片 / 文件</button><span class="file-count">PDF · PPT · Word · 图片</span>';
 const anchor=compact||document.querySelector('.composer-footer')||document.querySelector('.discussion-setup .row')||document.querySelector('#quick-form')||document.querySelector('#ask-form');
 if(anchor)anchor.append(bar);else {bar.classList.add('file-floating');document.body.append(bar);}
 const overlay=document.createElement('div');overlay.className='file-overlay';overlay.hidden=true;overlay.innerHTML=`<section class="file-dialog" role="dialog" aria-modal="true" aria-label="资料库"><header><div><h2>图片与文件</h2><p>${scope==='library'?'工作台资料库 · 可用于新学习和讨论':'当前主题资料 · 与项目一起保存'}</p></div><button class="file-close" type="button">关闭</button></header><div class="file-drop" tabindex="0" role="button" aria-label="上传文件"><b>拖入文件，或点击选择</b><span>单个文件最多 25MB；每次提问最多选择 12 份。</span><input type="file" multiple hidden accept=".pdf,.ppt,.pptx,.doc,.docx,.xlsx,.odt,.odp,.ods,.png,.jpg,.jpeg,.webp,.gif,.bmp,.txt,.md,.csv,.json,.html,.htm"></div><p class="file-explain">文字在本机提取。勾选资料后随问题发送；「发送原图」与「模型识图 / OCR」使用当前 API 模型，需要模型支持视觉。解析出的文件内容仅作为学习材料。</p><p class="file-message" role="status"></p><div class="file-layout"><div class="file-list"></div><div class="file-preview"><p>点击文件名查看解析内容和来源。</p></div></div><details class="file-tools"><summary>内置解析工具与格式</summary><p>PDF.js：PDF 文字与指定页视觉预览；Office XML：PPTX、DOCX、XLSX、ODT、ODP、ODS；CFB：旧 PPT 基础文字；word-extractor：旧 DOC 正文；图片解码器：PNG/JPEG/WebP/GIF/BMP；文本：TXT/Markdown/CSV/JSON/HTML。无需安装 Office 或 Python。扫描件、图表和图片通过视觉模型读取。</p><p>不运行文件里的宏、脚本、公式或外部链接。旧 PPT 内容顺序和复杂图表可能不完整，建议另存 PDF/PPTX。XLS、RTF、HEIC 暂请转换后上传。</p></details></section>`;
 document.body.append(overlay);
 const $=s=>overlay.querySelector(s);
 const inlineStatus=bar.querySelector('.file-inline-status');
 let libraryTrigger;
 function message(text) {
  $('.file-message').textContent=text;
  if(inlineStatus){inlineStatus.textContent=text;inlineStatus.hidden=!text||!overlay.hidden;}
 }
 const label={queued:'等待解析',parsing:'本机解析中',ready:'可用于提问',failed:'解析未完成'};
 function refs(){
  if(busy)throw Error('文件仍在上传，请稍后发送。');
  const attached=items.filter(f=>selected[f.id]?.on);
  if(attached.length>12)throw Error('一次最多可以发送 12 份附件，请移除多余的文件。');
  return attached.map(f=>{
   if(f.status==='failed')throw Error('「'+f.name+'」解析失败，请移除附件或重新解析。');
   if(f.status!=='ready')throw Error('请等待「'+f.name+'」解析完成，或移除附件。');
   return {scope,id:f.id,vision:!!selected[f.id].vision,units:selected[f.id].units||[]};
  });
 }
 function paintBar(){
  const attached=items.filter(f=>selected[f.id]?.on);
  const count=bar.querySelector('.file-count');
  if(count)count.textContent=attached.length?'已选 '+attached.length+' 份资料':'PDF · PPT · Word · 图片';
  if(!chips)return;
  const signature=JSON.stringify(attached.map(({id,name,status})=>[id,name,status]));
  if(chips.dataset.signature===signature)return;
  chips.dataset.signature=signature;
  chips.hidden=!attached.length;
  chips.innerHTML=attached.map(f=>
   '<div class="file-chip"><button type="button" class="file-chip-name" data-attachment-preview="'+esc(f.id)+'" title="'+esc(f.name)+'">'+esc(f.name)+'</button>'+
   (f.status==='ready'?'':'<span class="file-chip-status">'+esc(label[f.status]||f.status)+'</span>')+
   '<button type="button" class="file-chip-remove" data-attachment-remove="'+esc(f.id)+'" aria-label="从本次对话移除 '+esc(f.name)+'" title="移除附件">×</button></div>'
  ).join('');
 }
 function paintList(){
  $('.file-list').innerHTML=items.length?items.map(f=>`<article class="file-item ${f.id===detailId?'current':''}"><div class="file-row"><input type="checkbox" data-select="${f.id}" aria-label="带上 ${esc(f.name)}" ${selected[f.id]?.on?'checked':''}><button class="file-name" data-preview="${f.id}" title="查看解析内容">${esc(f.name)}</button></div><p>${esc(label[f.status]||f.status)} · ${(f.bytes/1024).toFixed(0)} KB${f.status==='ready'?' · '+f.units+' 处来源 / '+f.characters+' 字 / '+f.images+' 图':''}</p>${f.error?'<p class="file-error">'+esc(f.error)+'</p>':''}<div class="file-row"><label><input type="checkbox" data-vision="${f.id}" ${selected[f.id]?.vision?'checked':''}>发送原图</label><button data-preview="${f.id}">预览</button><button data-remove="${f.id}" title="移入可恢复的已删除文件夹">移除</button></div></article>`).join(''):'<p>还没有文件。上传后可预览，再勾选随问题发送。</p>';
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
  try{
   const j=await call(route());items=j.files||[];
   for(const f of items)if(!explicitSelection&&f.autoSelect&&!Object.hasOwn(selected,f.id)){selected[f.id]={on:true,vision:f.defaultVision,units:f.defaultUnits||[]};persist();}
   const signature=JSON.stringify(items);
   if(signature!==lastSignature){lastSignature=signature;paintList();if(detailId)await preview(detailId);}
   paintBar();
   if(detailId){const f=items.find(f=>f.id===detailId);if(f?.taskId){const task=await call('/api/tasks/'+f.taskId);if(task.status==='failed')message(task.error?.message||'任务未完成');else if(task.status==='running')message(task.progress||'正在处理文件');}}
  }catch(e){message(e.message);}
 }
 async function upload(list){
  if(busy||!list.length)return;busy=true;
  try{for(const file of [...list].slice(0,12)){
   if(file.size>25*1024*1024){message(file.name+' 超过 25MB，请拆分文件');continue;}
   message('正在上传：'+file.name);
   const base64=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(String(r.result).split(',')[1]);r.onerror=()=>reject(Error('文件读取失败'));r.readAsDataURL(file);});
   const result=await call(route(),{name:file.name,base64});
   selected[result.id]={on:true,vision:/\.(png|jpe?g|webp|gif|bmp)$/i.test(file.name),units:[]};
   items=[...items,{id:result.id,name:file.name,bytes:file.size,status:'queued'}];
   persist();
   await reloadAfterChange();
   if(!overlay.hidden)detailId=result.id;
  }if(!inlineStatus||!overlay.hidden)message('文件已接收，正在本机解析；完成后可查看预览。');else if(inlineStatus.textContent.startsWith('正在上传：'))message('');}
  catch(e){message(e.message);}finally{busy=false;$('.file-drop input').value='';}
 }
 async function preview(id){
  detailId=id;const d=await call(route(id));detailData=d;const parsed=d.parsed;
  const base=route(id,'asset');
  $('.file-preview').innerHTML=`<h3>${esc(d.name)}</h3><p>${esc(label[d.status]||d.status)}${parsed?' · '+esc(parsed.tool):''}</p><a href="${base}&name=original" download>下载原文件</a> <button data-parse="${id}">重新解析</button>${d.error?'<p class="file-error">'+esc(d.error)+'</p>':''}`+
  (parsed?`<div class="file-warnings">${parsed.warnings.map(w=>'<p>'+esc(w)+'</p>').join('')}</div><label class="file-range">发送范围（来源编号，如 1,3-5；留空选全部）<input id="file-unit-range" value="${esc((selected[id]?.units||[]).join(','))}" placeholder="全部"></label><p>仅携带所选范围中与当前问题相关的片段；每次最多 2.4 万字 / 6 张原图。实际使用来源会记在回答下方。</p>`+
   (d.ext==='pdf'?'<label class="file-range">PDF 视觉预览页（最多 8 页）<input id="file-pdf-pages" placeholder="例如 4-6"></label><button data-pages="'+id+'">生成这些页的预览</button>':'')+
   (parsed.images.length?'<button data-ocr="'+id+'">模型识图 / OCR</button><div class="file-images">'+parsed.images.map(im=>'<figure><img loading="lazy" src="'+base+'&name='+im.name+'" alt="'+esc(im.label)+'"><figcaption>'+esc(im.label)+'</figcaption></figure>').join('')+'</div>':'')+
   `<div class="file-extracted">${parsed.units.map(u=>'<section><h4>来源 '+u.index+' · '+esc(u.label)+'</h4><pre>'+esc(u.text||'（无可提取文字，请查看原图或识图）')+'</pre></section>').join('')}</div>`:'<p>解析完成后，这里会显示按来源组织的文字与图片。</p>');
 }
 function range(value){
  if(!value.trim())return [];const nums=new Set();
  for(const part of value.split(/[,，]/)){const m=part.trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/);if(!m)throw Error('范围格式示例：1,3-5');const a=Number(m[1]),b=Number(m[2]||m[1]);if(a<1||b<a||b>1000)throw Error('范围超出可选来源');for(let i=a;i<=b;i++)nums.add(i);}
  return [...nums];
 }
 const open=async(trigger=bar.querySelector('.file-open'))=>{
  libraryTrigger=trigger;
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
 window.FileUI={selection:refs,open,refresh,clearSelection,async setSelection(refs,nextScope='library'){
  await window.FileUI.ready;
  if(refreshing)await refreshing;
  scope=nextScope;explicitSelection=true;
  selected=Object.fromEntries(refs.filter(r=>(r.scope||'library')===scope).map(r=>[r.id,{on:true,vision:!!r.vision,units:r.units||[]}]));
  items=[];detailId='';lastSignature='';persist();
  await refresh();
  overlay.querySelector('header p').textContent=scope==='library'?'工作台资料库':'来源学习项目资料 · 仅发送本页勾选的文件';
 }};
 bar.querySelector('.file-open').onclick=event=>open(event.currentTarget);
 $('.file-close').onclick=close;
 overlay.addEventListener('keydown',e=>{if(e.key==='Escape'){close();return;}if(e.key==='Tab'){const controls=[...overlay.querySelectorAll('button,input,a,summary,[tabindex]')].filter(x=>!x.disabled&&x.getClientRects().length),a=controls[0],b=controls.at(-1);if(e.shiftKey&&document.activeElement===a){e.preventDefault();b?.focus();}else if(!e.shiftKey&&document.activeElement===b){e.preventDefault();a?.focus();}}});
 const drop=$('.file-drop');drop.onclick=e=>{if(e.target!==drop.querySelector('input'))drop.querySelector('input').click();};drop.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();drop.querySelector('input').click();}};drop.querySelector('input').onchange=e=>upload(e.target.files);
 drop.ondragover=e=>{e.preventDefault();drop.classList.add('over');};drop.ondragleave=()=>drop.classList.remove('over');drop.ondrop=e=>{e.preventDefault();drop.classList.remove('over');upload(e.dataTransfer.files);};
 if(compact){
  const uploadButton=bar.querySelector('.file-upload');
  uploadButton.onclick=()=>drop.querySelector('input').click();
  const composer=compact.closest('form,.discussion-setup');
  composer?.addEventListener('dragover',event=>{
   if(event.dataTransfer?.types.includes('Files'))event.preventDefault();
  });
  composer?.addEventListener('drop',event=>{
   if(event.dataTransfer?.files.length){event.preventDefault();upload(event.dataTransfer.files);}
  });
  composer?.addEventListener('paste',event=>{
   if(event.clipboardData?.files.length){event.preventDefault();upload(event.clipboardData.files);}
  });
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
   if(b.dataset.preview)await preview(b.dataset.preview);
   if(b.dataset.remove){await call(route(b.dataset.remove),{},'DELETE');delete selected[b.dataset.remove];persist();if(detailId===b.dataset.remove){detailId='';$('.file-preview').innerHTML='<p>文件已移入可恢复的已删除文件夹。</p>';}await reloadAfterChange();}
   for(const [key,action] of [['parse','parse'],['pages','parse'],['ocr','ocr']])if(b.dataset[key]){
    const pages=key==='pages'?range($('#file-pdf-pages').value):[];if(key==='pages'&&(!pages.length||pages.length>8))throw Error('请选择 1–8 个 PDF 页码');
    b.disabled=true;await call(route(b.dataset[key],action),{pages,units:selected[b.dataset[key]]?.units||[]});message(action==='ocr'?'已提交模型识图，使用当前配置的视觉模型；可在后台任务查看。':'已提交本机解析任务。');await refresh();b.disabled=false;
   }
  }catch(err){message(err.message);b.disabled=false;}
 });
 window.FileUI.ready=refresh();setInterval(()=>{if(!overlay.hidden||items.some(f=>['queued','parsing'].includes(f.status)))refresh();},1600);
 if(new URLSearchParams(location.search).has('files'))open();
})();

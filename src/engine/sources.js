// A citation points to the excerpt actually sent, rather than an unverified claim.
(() => {
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const units=r=>(r.sources||[]).flatMap((s,si)=>[...(s.units||[]),...(s.previews||[]).map(p=>({...p,text:'本轮发送的原图；识读结果仍需对照原件核对。',image:true}))].map((u,ui)=>({...u,previewName:u.name,name:s.name,scope:s.scope,file:s.type!=='material'?s.id:'',anchor:'source-'+String(r.id).replace(/[^\w-]/g,'_')+'-'+si+'-'+ui})));
 function attachments(record) {
  const files=(record.sources||[]).filter(source=>source.type!=='material'&&source.id&&source.scope&&source.name);
  if(!files.length)return '';
  return '<ul class="message-files" aria-label="随消息发送的附件">'+files.map(({id,scope,name})=>
   '<li><a href="/api/files/'+encodeURIComponent(id)+'/asset?scope='+encodeURIComponent(scope)+'&amp;name=original" download title="'+esc(name)+'">'+esc(name)+'</a></li>'
  ).join('')+'</ul>';
 }
 function preservedAttachments(record) {
  const attachments=(record.sources||[]).filter(source=>source.metadataOnly);
  if(!attachments.length)return '';
  return '<ul>'+attachments.map(source=>{
   const link=!record.offline&&source.id&&source.scope
    ? ' · <a href="/api/files/'+encodeURIComponent(source.id)+'/asset?scope='+encodeURIComponent(source.scope)+'&name=original">下载原文件</a>' : '';
   return '<li>'+esc(source.name)+' · 仅提供文件名'+link+'</li>';
  }).join('')+'</ul>';
 }
 function unreadPages(record){
  const missing=(record.sources||[]).filter(source=>Array.isArray(source.missingPages)&&source.missingPages.length);
  if(!missing.length)return '';
  return '<ul>'+missing.map(source=>{
   const pages=source.missingPages;
   return '<li>'+esc(source.name)+' · 本轮未读到第 '+esc(pages.slice(0,12).join('、'))+' 页'+(pages.length>12?'（共 '+pages.length+' 页）':'')+'</li>';
  }).join('')+'</ul>';
 }
 function notes(record){if(record.lesson)return '<p class="source-notes">课程笔记 · 请对照课程原件核验。</p>';const list=units(record),unread=unreadPages(record);return '<details class="source-notes"><summary>来源与核验 · '+(list.length?list.length+' 段可定位资料':unread?'部分页面未读取':'模型知识·未独立核验')+'</summary>'+unread+'<p>回答由模型生成。标有资料编号的内容可核对下列原文；其余知识与推断尚未独立核验。材料本身也未由软件核实。</p>'+list.map(u=>'<section id="'+u.anchor+'"><b>'+esc(u.name)+' · '+esc(u.label)+'</b>'+(u.key?' <code>'+esc(u.key)+'</code>':'')+'<blockquote>'+esc(u.text||'旧记录未保存引用快照，请打开原文件核对。')+'</blockquote>'+(u.image&&((u.dataURL&&/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(u.dataURL))||!record.offline&&u.file&&u.scope)?'<img style="max-width:100%;max-height:480px;object-fit:contain" src="'+esc(record.offline?u.dataURL:'/api/files/'+encodeURIComponent(u.file)+'/asset?scope='+encodeURIComponent(u.scope)+'&name='+encodeURIComponent(u.previewName))+'" alt="'+esc(u.label)+'">':'')+(u.file&&u.scope&&!record.offline&&location.protocol!=='file:'?'<a href="/api/files/'+encodeURIComponent(u.file)+'/asset?scope='+encodeURIComponent(u.scope)+'&name=original">打开原文件</a>':'')+'</section>').join('')+preservedAttachments(record)+'</details>';}
 function enhance(root,records){
  for(const record of records){const container=root.querySelector('[data-qa="'+CSS.escape(record.id)+'"]')||root.querySelector('[data-source-record="'+CSS.escape(record.id)+'"]');if(!container)continue;
   const refs=new Map(units(record).filter(u=>u.key).map(u=>[u.key,u.anchor]));
   const walker=document.createTreeWalker(container,NodeFilter.SHOW_TEXT),nodes=[];while(walker.nextNode())if(!walker.currentNode.parentElement.closest('.source-notes,.message-files,a,code,pre'))nodes.push(walker.currentNode);
   for(const node of nodes){const text=node.textContent,re=/【资料:([\w-]+)】/g;let m,last=0,fragment=document.createDocumentFragment(),found=false;while((m=re.exec(text))){const target=refs.get(m[1]);if(!target){found=true;fragment.append(document.createTextNode(text.slice(last,m.index)+'［引用未匹配，尚未核验：'+m[1]+'］'));last=re.lastIndex;continue;}found=true;fragment.append(document.createTextNode(text.slice(last,m.index)));const a=document.createElement('a');a.href='#'+target;a.textContent='［核对原文］';a.onclick=e=>{e.preventDefault();const el=document.getElementById(target);if(el){el.closest('details').open=true;el.scrollIntoView({block:'center'});}};fragment.append(a);last=re.lastIndex;}if(found){fragment.append(document.createTextNode(text.slice(last)));node.replaceWith(fragment);}}
  }
 }
 function dialogueText(value) {
  const parts=String(value??'').split(/(\x60{3,}[\s\S]*?(?:\x60{3,}|$)|\x60[^\x60\n]*\x60)/g);
  return parts.map((part,index)=>index%2?part:part
   .replace(/【[ \t]*资料[ \t]*[:：][^】\r\n]*(?:】|$)/g,'')
   .replace(/［(?:核对原文|引用未匹配，尚未核验[：:][^］\r\n]*)］/g,'')
   .replace(/【[ \t]*(?:模型知识[ \t]*[·•・][ \t]*)?(?:未独立核验|未经独立核验|未核验)[ \t]*】/g,'')
   .replace(/(^[ \t]*(?:[-*+] |\d+\. )?)(?:模型知识[ \t]*[·•・][ \t]*)?(?:未独立核验|未经独立核验|未核验)[ \t]*[:：][ \t]*/gm,'$1')
   .replace(/^[ \t]*(?:模型知识[ \t]*[·•・][ \t]*)?(?:未独立核验|未经独立核验|未核验)[ \t]*[。.]?[ \t]*(?:\r?\n|$)/gm,'')
   .replace(/(^[ \t]*(?:[-*+] |\d+\. )?)(?:既有知识|模型知识|题目材料)[ \t]*[:：][ \t]*/gm,'$1')
   .replace(/^[ \t]*(?:题目材料|本题材料|题目中)[ \t]*(?:未提供|没有给出|没有提供|未给出)[^。！？\r\n]*(?:[。！？]|$)[ \t]*/gm,'')
   .replace(/^[ \t]*(?:只有|仅有)(?:一份|一个|一位)[^。！？\r\n]*(?:发言|视角)[^。！？\r\n]*(?:没有|无|不构成)[^。！？\r\n]*(?:共识|分歧)[^。！？\r\n]*(?:[。！？]|$)[ \t]*/gm,'')
  ).join('');
 }
 window.SourceUI={notes,enhance,attachments,dialogueText};
})();

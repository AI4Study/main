(() => {
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const policy="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:; connect-src 'none'; frame-src 'none'; worker-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'";
 function documentHTML(source, verify=false) {
  // Put the enforced policy before model markup; omit navigation metadata.
  const body=String(source).replace(/<meta\b[^>]*>/gi,'').replace(/<base\b[^>]*>/gi,'');
  return '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="'+esc(policy)+'"><style>html{color-scheme:light}body{font:16px/1.6 system-ui;margin:16px;overflow-wrap:anywhere}*{box-sizing:border-box}img,svg,canvas{max-width:100%}</style>'+readySignal(verify)+'</head><body>'+body+'</body></html>';
 }
 function watchVisual(verify) {
  let broken=false,ready=false;
  addEventListener('error',event=>{if(event.error||event.message)broken=true;},true);
  addEventListener('unhandledrejection',()=>{broken=true;});
  function shapes(svg){
   return [...svg.querySelectorAll('path,line,polygon,polyline,rect,circle,ellipse,use')].filter(node=>{
    if(node.closest('defs,marker,clipPath,mask,pattern')||!node.checkVisibility({checkOpacity:true,checkVisibilityCSS:true}))return false;
    const style=getComputedStyle(node);
    if(style.fill==='none'&&(style.stroke==='none'||Number.parseFloat(style.strokeWidth)<=0))return false;
    const box=node.getBBox();
    return box.width>0||box.height>0;
   });
  }
  function overlaps(node,svg){
   const a=node.getBoundingClientRect(),b=svg.getBoundingClientRect();
   return b.width>0&&b.height>0&&a.right>=b.left&&a.left<=b.right&&a.bottom>=b.top&&a.top<=b.bottom;
  }
  function fitScene(svg,nodes){
   if(!nodes.length||nodes.some(node=>overlaps(node,svg)))return;
   const box=svg.getBBox();
   if(!box.width&&!box.height)return;
   const margin=Math.max(14,Math.max(box.width,box.height)*.08);
   svg.setAttribute('viewBox',[box.x-margin,box.y-margin,box.width+2*margin,box.height+2*margin].join(' '));
  }
  function canvasPainted(canvas){
   if(!canvas.width||!canvas.height||!canvas.checkVisibility({checkOpacity:true,checkVisibilityCSS:true}))return false;
   try{
    const sample=document.createElement('canvas');sample.width=64;sample.height=64;
    const ctx=sample.getContext('2d',{willReadFrequently:true});
    ctx.drawImage(canvas,0,0,64,64);
    const data=ctx.getImageData(0,0,64,64).data;
    for(let i=4;i<data.length;i+=4){
     if(Math.abs(data[i+3]-data[3])>12)return true;
     if(data[i+3]>12&&data[3]>12&&[0,1,2].some(j=>Math.abs(data[i+j]-data[j])>12))return true;
    }
   }catch{/* A blank or unreadable canvas is not a finished graphic. */}
   return false;
  }
  document.addEventListener('DOMContentLoaded',()=>{
   const root=document.body;
   const selectors='svg :is(path,line,polygon,polyline,rect,circle,ellipse,text,use):not(defs *),canvas,button,input:not([type="hidden"]),select,table';
   let frame=0,lastHeight,failedAt=0,reportedFailure=false;
   const check=()=>{
    frame=0;
    if(document.hidden)return;
    let hasGraphic;
    if(verify){
     const panels=[...root.querySelectorAll('.scene-panel svg')];
     if(panels.length)hasGraphic=panels.every(svg=>{
      const nodes=shapes(svg);
      if(!ready)fitScene(svg,nodes);
      return nodes.some(node=>overlaps(node,svg));
     });
     else hasGraphic=[...root.querySelectorAll('svg')].some(svg=>shapes(svg).some(node=>overlaps(node,svg)))||
      [...root.querySelectorAll('canvas')].some(canvasPainted);
    }else hasGraphic=[...root.querySelectorAll(selectors)].some(node=>node.checkVisibility()&&
      (node.getBoundingClientRect().width>0||node.getBoundingClientRect().height>0));
    if(!hasGraphic||broken){
     if(verify&&(!ready||broken)){
      failedAt||=performance.now();
      if(!reportedFailure&&(broken||performance.now()-failedAt>=2400)){
       reportedFailure=true;
       parent.postMessage({type:'yiwen-visual-failed'},'*');
      }
     }
     return;
    }
    failedAt=0;
    const height=root.getBoundingClientRect().height+32;
    ready=true;
    if(!reportedFailure&&height===lastHeight)return;
    reportedFailure=false;
    lastHeight=height;
    parent.postMessage({type:'yiwen-visual-ready',height},'*');
   };
   const schedule=()=>{if(!frame)frame=requestAnimationFrame(()=>{frame=requestAnimationFrame(check);});};
   new ResizeObserver(schedule).observe(root);
   const mutations=new MutationObserver(schedule);
   mutations.observe(root,{childList:true,subtree:true});
   // Chromium can suspend animation frames in clipped or offscreen cross-origin frames.
   const timer=verify?setInterval(()=>{if(!ready||broken)check();},230):null;
   setTimeout(()=>{mutations.disconnect();if(timer)clearInterval(timer);},10000);
   document.addEventListener('visibilitychange',schedule);
   if(verify)check();else schedule();
  },{once:true});
 }
 const readySignal=verify=>'\x3cscript>('+watchVisual.toString()+')('+verify+');\x3c/script>';
 function render(block,{verify=false}={}) {
  if(typeof block?.html!=='string'||!block.html.trim()||block.html.length>120000)return '<p role="status">互动网页未能显示：内容缺失或过长。</p>';
  const aspect=Number.isFinite(block.aspect)?Math.min(1200,Math.max(260,block.aspect)):400;
  const size=block.paired?'height:calc(min(48cqi, 365px) + 212px);min-height:355px;':block.compact?'height:auto;aspect-ratio:640 / '+aspect+';min-height:300px;':'height:clamp(270px,55vh,480px);';
  const localVisual=block.compact===true||block.paired===true;
  return '<iframe class="interactive-page" data-visual-frame'+(localVisual?' data-local-visual':'')+(verify?' data-check-visual':'')+' sandbox="allow-scripts" referrerpolicy="no-referrer" allow="camera \'none\'; microphone \'none\'; geolocation \'none\'; clipboard-read \'none\'; clipboard-write \'none\'" title="'+esc(block.title||'互动演示')+'" srcdoc="'+esc(documentHTML(block.html,verify))+'" style="display:block;width:100%;'+size+'max-width:100%;border:1px solid #e3e9f0;border-radius:12px;background:white;resize:vertical"></iframe>';
 }
 window.InteractivePage={render,documentHTML};
})();

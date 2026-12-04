// Shared by the learning page and the self-contained offline reader.
(() => {
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function svg(source) {
    if(typeof source!=='string'||source.length>100000||!/^\s*<svg[\s>]/i.test(source)||/<!DOCTYPE|<!ENTITY/i.test(source)||!window.DOMPurify)return '';
    try {
      const parse=s=>new DOMParser().parseFromString(s,'image/svg+xml');
      const valid=d=>!d.querySelector('parsererror')&&d.documentElement.localName==='svg';
      if(!valid(parse(source)))return '';
      const clean=DOMPurify.sanitize(source,{USE_PROFILES:{svg:true,svgFilters:true},FORBID_TAGS:['style','image','foreignObject','a','script']});
      const doc=parse(clean);if(!valid(doc))return '';
      const shapes=[...doc.querySelectorAll('path,rect,circle,ellipse,line,polyline,polygon,text,use')].filter(x=>!x.closest('defs,marker,clipPath'));
      return shapes.length?clean:'';
    }catch{return '';}
  }
  function hasData(v) {
    const list=k=>Array.isArray(v[k])&&v[k].some(x=>x&&typeof x==='object');
    switch(v.kind){
      case 'draw':return !!svg(v.svg);
      case 'steps':return !!svg(v.svg)||list('steps');
      case 'tree':return !!v.root?.name;
      case 'web':return !!v.center?.name&&list('links');
      case 'flow':return list('steps');case 'compare':return list('items')&&list('rows');
      case 'cause':return list('chain');case 'analogy':return list('pairs');case 'layers':return list('layers');
      case 'instance':return !!v.code||list('rows');case 'timeline':return list('events');case 'scale':return list('items');
      case 'formula':return !!v.tex;default:return false;
    }
  }
  function fallback(v={},live=false){return '<div class="diagram-fallback" role="status"><p>'+ (live?'图解生成中…':'图解未能显示：数据缺失、格式无效或包含无法显示的内容。')+'</p>'+(!live&&v.alt?'<p>图意：'+esc(v.alt)+'</p>':'')+(!live?'<small>文字内容仍可阅读；可以回到学习页追问并重新生成这张图。</small>':'')+'</div>';}
  function stepTarget(node){
    const control=node?.closest?.('[data-visual-step]');
    const player=control?.closest('.st');
    const index=Number(control?.getAttribute('data-visual-step'))-1;
    if(!player||!Number.isInteger(index)||index<0||index>=player.querySelectorAll('.st-frame').length)return null;
    return {control,player,index};
  }
  function prepareSteps(root){
    for(const node of root.querySelectorAll('[data-visual-step]')){
      const target=stepTarget(node);
      if(!target||target.control!==node)continue;
      node.setAttribute('tabindex','0');
      node.setAttribute('role','button');
      node.setAttribute('aria-label',node.querySelector('title')?.textContent||'查看第 '+(target.index+1)+' 步');
    }
  }
  function markStep(player,index){
    for(const control of player.querySelectorAll('[role="button"][data-visual-step]')){
      control.setAttribute('aria-pressed',String(Number(control.getAttribute('data-visual-step'))===index+1));
    }
  }
  window.Diagram={svg,hasData,fallback,stepTarget,prepareSteps,markStep};
})();

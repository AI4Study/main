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
      case 'html':return typeof v.html==='string'&&!!v.html.trim()&&v.html.length<=120000;
      case 'steps':return !!svg(v.svg)||list('steps');
      case 'tree':return !!v.root?.name;
      case 'web':return !!v.center?.name&&list('links');
      case 'flow':return list('steps');case 'compare':return list('items')&&list('rows');
      case 'cause':return list('chain');case 'analogy':return list('pairs');case 'layers':return list('layers');
      case 'instance':return !!v.code||list('rows');case 'timeline':return list('events');case 'scale':return list('items');
      case 'formula':return !!v.tex;
      case 'chart':return chartData(v).length>0;
      case 'photo':return typeof v.query==='string'&&v.query.trim().length>=2;
      default:return false;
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

  const chartChoices=new Map();
  function chartData(v){
    const raw=Array.isArray(v.scenarios)&&v.scenarios.length?v.scenarios:[{label:'',points:v.points}];
    return raw.slice(0,6).map(s=>{
      const points=(Array.isArray(s?.points)?s.points:[]).slice(0,36).filter(p=>Array.isArray(p)&&p.length===2
        &&p.every(n=>Number.isFinite(n)&&Math.abs(n)<=1e12)).sort((a,b)=>a[0]-b[0]);
      return {label:String(s?.label??'').slice(0,55),points};
    }).filter(s=>s.points.length>1&&s.points[0][0]!==s.points.at(-1)[0]);
  }

  function chart(v){
    const scenarios=chartData(v);
    if(!scenarios.length)return '';
    const points=scenarios.flatMap(s=>s.points);
    const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
    const minX=Math.min(...xs),maxX=Math.max(...xs),minY=Math.min(...ys),maxY=Math.max(...ys);
    const axisX=String(v.xLabel??'').slice(0,65),axisY=String(v.yLabel??'').slice(0,65);
    const key=String(v.title??'').slice(0,100)+'|'+axisX+'|'+axisY+'|'+scenarios.map(s=>s.label).join('|');
    const index=Math.min(chartChoices.get(key)||0,scenarios.length-1);
    const number=new Intl.NumberFormat('zh-CN',{maximumSignificantDigits:4});
    const format=n=>number.format(n);
    const x=n=>76+466*(n-minX)/(maxX-minX);
    const y=n=>maxY===minY?112:191-158*(n-minY)/(maxY-minY);
    const ticks=minY===maxY?[minY]:Array.from({length:5},(_,i)=>minY+i*(maxY-minY)/4);
    const grid=ticks.map(n=>'<line class="lesson-gridline" x1="76" x2="542" y1="'+y(n)+'" y2="'+y(n)+'"/>'
      +'<text x="67" y="'+y(n)+'" dy=".32em" text-anchor="end">'+esc(format(n))+'</text>').join('');
    const paths=scenarios.map((s,i)=>'<g data-chart-series data-label="'+esc(s.label||'方案 '+(i+1))+'"'+(i!==index?' display="none"':'')+'>'
      +'<polyline class="lesson-curve" points="'+s.points.map(([a,b])=>x(a)+','+y(b)).join(' ')+'"/>'
      +s.points.map(([a,b])=>'<circle class="lesson-point" cx="'+x(a)+'" cy="'+y(b)+'" r="4"><title>'+esc(format(a)+' → '+format(b))+'</title></circle>').join('')+'</g>').join('');
    const parameter=String(v.parameter??'').slice(0,60)||'调整条件';
    const control=scenarios.length>1?'<label class="lesson-chart-control">'+esc(parameter)
      +'<input type="range" data-chart-range min="0" max="'+(scenarios.length-1)+'" step="1" value="'+index
      +'" aria-valuetext="'+esc(scenarios[index].label||'方案 '+(index+1))+'">'
      +'<output aria-live="polite">'+esc(scenarios[index].label||'方案 '+(index+1))+'</output></label>':'';
    return '<div class="lesson-chart" data-chart-key="'+esc(key)+'"><svg viewBox="0 0 570 248" role="img" aria-label="'+esc(v.alt||v.title||'曲线图')+'">'
      +'<text x="76" y="19">'+esc(axisY)+'</text>'+grid+'<path class="lesson-axis" d="M76 28V192H542"/>'
      +'<text x="76" y="212">'+esc(format(minX))+'</text><text x="542" y="212" text-anchor="end">'+esc(format(maxX))+'</text>'
      +'<text x="309" y="235" text-anchor="middle">'+esc(axisX)+'</text>'+paths+'</svg>'+control
      +(v.note?'<p class="lesson-visual-credit">'+esc(String(v.note).slice(0,220))+'</p>':'')+'</div>';
  }

  if(typeof document!=='undefined')document.addEventListener('input',event=>{
    const slider=event.target.closest?.('[data-chart-range]');
    if(!slider)return;
    const chart=slider.closest('.lesson-chart'),index=slider.valueAsNumber;
    const series=[...chart.querySelectorAll('[data-chart-series]')];
    if(!series[index])return;
    series.forEach((group,i)=>i===index?group.removeAttribute('display'):group.setAttribute('display','none'));
    const label=series[index].dataset.label;
    chart.querySelector('output').textContent=label;
    slider.setAttribute('aria-valuetext',label);
    chartChoices.set(chart.dataset.chartKey,index);
    if(chartChoices.size>60)chartChoices.delete(chartChoices.keys().next().value);
  });

  function photo(v){
    const asset=v.image;
    if(!/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(asset?.dataURL||''))return '';
    let source;
    try{source=new URL(asset.source);}catch{return '';}
    if(source.origin!=='https://commons.wikimedia.org'||!source.pathname.startsWith('/wiki/File:'))return '';
    const credit=[asset.credit,asset.license].filter(Boolean).join(' · ');
    return '<img class="lesson-photo" src="'+esc(asset.dataURL)+'" alt="'+esc(v.alt||asset.title||'')+'">'
      +'<p class="lesson-visual-credit"><a href="'+esc(source.href)+'" target="_blank" rel="noopener noreferrer">'+esc(asset.title||'查看图片来源')+'</a>'
      +(credit?' · '+esc(credit):'')+'</p>';
  }

  const photos=new Map();
  function loadPhoto(figure,retry=false){
    const query=figure.dataset.lessonPhoto;
    const content=figure.querySelector('[data-lesson-photo-content]');
    if(!query||!content)return;
    figure.dataset.requested='';
    content.innerHTML='<p class="lesson-photo-status" role="status">正在查找相关照片…</p>';
    let request=!retry&&photos.get(query);
    if(!request){
      request=fetch('/api/lesson-image',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({q:query,retry})})
        .then(response=>response.ok?response.json():null).then(response=>response?.image||null).catch(()=>null);
      if(photos.size>=40)photos.delete(photos.keys().next().value);
      photos.set(query,request);
    }
    function unavailable(){
      if(photos.get(query)===request)photos.delete(query);
      if(!figure.isConnected)return;
      content.innerHTML='<p class="lesson-photo-status" role="status">暂时没有找到合适的照片 <button type="button" class="linkish">重试</button></p>';
      content.querySelector('button').onclick=()=>loadPhoto(figure,true);
    }
    request.then(image=>{
      if(!figure.isConnected){if(!image&&photos.get(query)===request)photos.delete(query);return;}
      const html=photo({image,alt:figure.getAttribute('aria-label')});
      if(!html){unavailable();return;}
      content.innerHTML=html;
      content.querySelector('img').addEventListener('error',unavailable,{once:true});
    });
  }
  function mountPhotos(root){
    root.querySelectorAll('[data-lesson-photo]:not([data-requested])').forEach(figure=>loadPhoto(figure));
  }
  window.Diagram={svg,hasData,fallback,stepTarget,prepareSteps,markStep,chart,photo,mountPhotos};
})();

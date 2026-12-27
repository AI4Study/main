// Bounded teaching graphics: data supplied by the model, local rendering code.
// Teaching figures use their own blue/orange/green/purple palette instead of the app's green theme.
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const json=v=>JSON.stringify(v).replace(/</g,'\\u003c');
const num=(v,d=0,min=-10000,max=10000)=>Number.isFinite(v)?Math.min(max,Math.max(min,v)):d;
const text=(v,max=100)=>String(v??'').slice(0,max);
const colors={blue:'#2f6fd0',orange:'#e07b1a',green:'#2f9e62',purple:'#7a5ac8',red:'#d1495b',amber:'#c28a1a',gray:'#6b7a86',light:'#eef2f7'};
const color=v=>typeof v==='string'&&Object.hasOwn(colors,v)?colors[v]:(typeof v==='string'&&/^#[0-9a-f]{6}$/i.test(v)?v:colors.blue);
const meta=v=>({t:'view',title:text(v.title,100),alt:text(v.alt,240)});
const css='.demo-shell{max-width:760px;margin:auto;color:#1f2937;background:#fff;font:14px/1.45 system-ui}.demo-shell svg,.demo-shell canvas{display:block;width:100%;height:auto}.demo-controls{display:flex;align-items:center;gap:9px 14px;flex-wrap:wrap;border-top:1px solid #e6ebf1;padding:10px 2px 0}.demo-controls label{display:flex;align-items:center;gap:8px;flex-wrap:wrap;color:#475569}.demo-controls input{accent-color:#2f6fd0;width:125px}.demo-controls button{border:1px solid #d7dee8;background:#fff;border-radius:7px;padding:5px 11px;color:#334155;cursor:pointer}.demo-controls output{min-width:36px;color:#1f2937;font-variant-numeric:tabular-nums}';
function axes(item,x,y){
 const width=num(item.w,250,80,620),height=num(item.h,200,60,520),spacing=num(item.spacing,25,12,120);
 const horizontal=width/2,vertical=height/2;
 const segments=[];
 for(let offset=spacing;offset<=horizontal;offset+=spacing){
  for(const direction of [-1,1]){
   const at=x+direction*offset;
   segments.push('M'+at+' '+(y-vertical)+'v'+height);
  }
 }
 for(let offset=spacing;offset<=vertical;offset+=spacing){
  for(const direction of [-1,1]){
   const at=y+direction*offset;
   segments.push('M'+(x-horizontal)+' '+at+'h'+width);
  }
 }
 const grid='<path d="'+segments.join(' ')+'" fill="none" stroke="#e8edf3"/>';
 const lines='<path d="M'+(x-horizontal)+' '+y+'h'+width+' M'+x+' '+(y+vertical)+'v-'+height+'" fill="none" stroke="#64748b" stroke-width="1.3" marker-end="url(#lesson-arrow)"/>';
 const names='<text x="'+(x+horizontal-8)+'" y="'+(y-8)+'" text-anchor="end" font-size="12" fill="#475569">'+esc(text(item.xLabel||'x',20))+'</text>'
  +'<text x="'+(x+9)+'" y="'+(y-vertical+12)+'" font-size="12" fill="#475569">'+esc(text(item.yLabel||'y',20))+'</text>';
 return grid+lines+names;
}
function scene(v){
 const motions=[];
 const bindings=[];
 const controls=parameterControls(v);
 const width=num(v.width,640,280,900),height=num(v.height,340,160,580);
 const requested=Array.isArray(v.panels)?v.panels.slice(0,2):[];
 if(requested.some(panel=>!Array.isArray(panel?.items)||!panel.items.length))return null;
 const panels=requested.length?requested:[{items:v.items}];
 let index=0;
 const graphics=panels.map((panel,panelIndex)=>{
 const items=Array.isArray(panel.items)?panel.items.slice(0,45):[];
 const marker='lesson-arrow-'+panelIndex;
 const panelWidth=num(panel.width,width,280,900),panelHeight=num(panel.height,height,160,580);
 const labels=[];
 const shapes=items.map(a=>{
  const i=index++;
  if(!a||typeof a!=='object')return '';
  const x=num(a.x),y=num(a.y),stroke=color(a.color),fill=a.fill==='none'?'none':a.fill?color(a.fill):'#eef2f7';
  const style='stroke="'+stroke+'" stroke-width="'+num(a.stroke,2,1,8)+'" fill="'+fill+'" fill-opacity="'+num(a.fillOpacity,1,0,1)+'"';
  let s='';
  if(a.type==='axes')s=axes(a,x,y);
  if(a.type==='circle')s='<circle cx="'+x+'" cy="'+y+'" r="'+num(a.r,15,1,320)+'" '+style+'/>';
  if(a.type==='rect')s='<rect x="'+x+'" y="'+y+'" width="'+num(a.w,40,1,640)+'" height="'+num(a.h,30,1,340)+'" rx="'+num(a.radius,3,0,30)+'" '+style+'/>';
  if(a.type==='ellipse')s='<ellipse cx="'+x+'" cy="'+y+'" rx="'+num(a.w,20,1,320)+'" ry="'+num(a.h,12,1,170)+'" '+style+'/>';
  if(a.type==='line'||a.type==='arrow')s='<line x1="'+x+'" y1="'+y+'" x2="'+num(a.x2)+'" y2="'+num(a.y2)+'" stroke="'+stroke+'" stroke-width="'+num(a.stroke,2,1,8)+'"'+(a.type==='arrow'?' marker-end="url(#lesson-arrow)"':'')+(a.dashed?' stroke-dasharray="6 5"':'')+'/>';
  if(a.type==='path'&&typeof a.d==='string'&&a.d.length<1800&&/^[0-9\s,.+\-eEMmLlHhVvCcSsQqTtAaZz]+$/.test(a.d))s='<path d="'+esc(a.d)+'" '+style+'/>';
  if(a.type==='polygon'||a.type==='polyline'){
   const pts=(Array.isArray(a.points)?a.points:[]).slice(0,40).filter(p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)).map(p=>p.map(n=>num(n)).join(',')).join(' ');
   if(pts)s='<'+a.type+' points="'+pts+'" '+(a.type==='polyline'?'stroke="'+stroke+'" stroke-width="2" fill="none"':style)+'/>';
  }
  if(a.type==='text'){
   const size=num(a.size,15,11,28),name=text(a.text,100);
   const anchor=a.align==='center'?'middle':a.align==='right'?'end':'start';
   const width=Array.from(name).reduce((total,char)=>total+(/[\u0000-\u00ff]/.test(char)?size*.56:size),0);
   const left=x-(anchor==='middle'?width/2:anchor==='end'?width:0);
   let baseline=y;
   if(!a.bind?.x&&!a.bind?.y&&y>=size&&y<=panelHeight){
    const overlaps=at=>labels.some(other=>left<other.right&&left+width>other.left&&at-size<other.bottom&&at>other.top);
    if(overlaps(y)){
     const line=size+3;
     const positions=[y+line,y-line,y+2*line,y-2*line];
     baseline=positions.find(at=>at>=size&&at<=panelHeight&&!overlaps(at))??y;
    }
    labels.push({left,right:left+width,top:baseline-size,bottom:baseline+2});
   }
   s='<text x="'+x+'" y="'+baseline+'" font-size="'+size+'" fill="'+(a.color?stroke:'#1f2937')+'" text-anchor="'+anchor+'">'+esc(name)+'</text>';
  }
  if(!s)return '';
  const attributes={
   line:{x:'x1',y:'y1',x2:'x2',y2:'y2'},arrow:{x:'x1',y:'y1',x2:'x2',y2:'y2'},
   circle:{x:'cx',y:'cy',r:'r'},ellipse:{x:'cx',y:'cy',w:'rx',h:'ry'},
   text:{x:'x',y:'y',value:'value'},rect:{x:'x',y:'y',w:'width',h:'height'},
  };
  for(const [key,attribute] of Object.entries(attributes[a.type]||{})){
   if(!controls.length)break;
   const binding=a.bind?.[key];
   if(attribute==='value'&&Array.isArray(binding)){
    const coordinates=binding.slice(0,4).map(plotExpression);
    if(coordinates.length>=2&&coordinates.every(value=>value!==null)){
     bindings.push({id:i,attribute,coordinates,prefix:text(a.text,100)});
    }
   }else{
    const expression=plotExpression(binding);
    if(expression!==null)bindings.push({id:i,attribute,expression,prefix:text(a.text,100)});
   }
  }
  const state=point=>({dx:num(point.dx),dy:num(point.dy),rotate:num(point.rotate,0,-720,720),
   scale:num(point.scale,1,.05,6),opacity:num(point.opacity,1,0,1)});
  const final=state(a);
  const frames=(Array.isArray(a.keyframes)?a.keyframes.slice(0,10):[])
   .filter(point=>point&&Number.isFinite(point.at)&&point.at>=0&&point.at<=1)
   .map(point=>({at:point.at,...state(point)})).sort((left,right)=>left.at-right.at);
  if(frames.length||final.dx||final.dy||final.rotate||final.scale!==1||final.opacity!==1){
   if(frames[0]?.at!==0)frames.unshift({at:0,...state({})});
   if(frames.length===1)frames.push({at:1,...final});
   motions.push({id:i,frames,x,y});
  }
  return '<g data-shape="'+i+'">'+s+'</g>';
 }).filter(Boolean).join('').replaceAll('#lesson-arrow','#'+marker);
 if(!/<(?:circle|rect|ellipse|line|polygon|polyline|path)\b/.test(shapes))return '';
 const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+panelWidth+' '+panelHeight+'" role="img" aria-label="'+esc(v.alt||v.title||'示意图')+'"><defs><marker id="'+marker+'" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0 0L8 4L0 8Z" fill="#64748b"/></marker></defs>'+shapes+'</svg>';
 return panels.length===1?svg:'<section class="scene-panel">'+(panel.title?'<p>'+esc(text(panel.title,72))+'</p>':'')+svg+'</section>';
 }).filter(Boolean);
 if(graphics.length!==panels.length)return null;
 const multiple=graphics.length>1;
 const art=multiple?'<div class="scene-panels">'+graphics.join('')+'</div>':graphics[0];
 if(!multiple&&!bindings.length&&!motions.length)return {...meta(v),kind:'draw',svg:art};
 const timeline={motions,duration:num(v.duration,3600,1000,15000),playback:['loop','pingpong'].includes(v.playback)?v.playback:'once'};
 const inputs=(bindings.length?controls:[]).map(c=>'<label>'+esc(c.label)+'<output>'+c.value+'</output><input data-parameter="'+c.id+'" type="range" min="'+c.min+'" max="'+c.max+'" step="'+c.step+'" value="'+c.value+'"></label>').join('');
 const animation=motions.length?'<div class="demo-controls"><label>'+esc(text(v.parameter||'过程进度',30))+' <input id="progress" type="range" min="0" max="100" value="0"></label><output id="progress-value">0%</output><button id="play">播放</button><button id="reset">重置</button></div>':'';
 const bindingScript=bindings.length?'const bindings='+json(bindings)+';'+evaluateExpression.toString()+';('+parameterSceneRuntime.toString()+')();':'';
 const motionScript=motions.length?'const timeline='+json(timeline)+';('+sceneRuntime.toString()+')();':'';
 const html='<div class="demo-shell"><style>'+css
  +'.scene-parameters{display:grid;gap:9px}.scene-parameters label{display:grid;grid-template-columns:1fr auto}.scene-parameters input{width:100%;grid-column:1/-1;margin:0}.scene-panels{display:grid;gap:12px;grid-template-columns:repeat(2,minmax(0,1fr))}.scene-panel p{margin:0;font-weight:600}@media(max-width:530px){.scene-panels{grid-template-columns:1fr}}</style>'
  +art+(inputs?'<div class="demo-controls scene-parameters">'+inputs+'</div>':'')+animation+'<script>'+bindingScript+motionScript+'</script></div>';
 return {...meta(v),kind:'html',html,compact:true,...(multiple?{paired:true,staticScene:!motions.length&&!bindings.length}:{}),aspect:Math.round(640*(height+(inputs?92:0)+(animation?60:0))/width)};
}

function parameterSceneRuntime(){
 const inputs=[...document.querySelectorAll('[data-parameter]')];
 const state={};
 const targets=bindings.map(binding=>({...binding,element:document.querySelector('[data-shape="'+binding.id+'"]').firstElementChild}));
 const usable=n=>Number.isFinite(n)&&Math.abs(n)<=10000;
 const display=n=>Number(n.toPrecision(4));
 function draw(){
  for(const input of inputs){
   state[input.dataset.parameter]=Number(input.value);
   input.previousElementSibling.value=display(state[input.dataset.parameter]);
  }
  for(const {attribute,element,expression,coordinates,prefix} of targets){
   if(coordinates){
    const values=coordinates.map(tree=>evaluateExpression(tree,0,state));
    if(values.every(usable))element.textContent=prefix+'('+values.map(display).join(', ')+')';
    continue;
   }
   const value=evaluateExpression(expression,0,state);
   if(!usable(value))continue;
   if(attribute==='value')element.textContent=prefix+display(value);
   else element.setAttribute(attribute,value);
  }
 }
 for(const input of inputs)input.addEventListener('input',draw);
 draw();
}
function parameterControls(v){
 const seen=new Set();
 return (Array.isArray(v.controls)?v.controls:[]).slice(0,8).flatMap(c=>{
  if(!c||!['a','b','c','d'].includes(c.id)||seen.has(c.id))return [];
  const min=num(c.min,-2,-100,100),max=num(c.max,2,-100,100);
  if(max<=min)return [];
  seen.add(c.id);
  return [{id:c.id,label:text(c.label||c.id,40),min,max,step:sliderStep(c.step,max-min),
   value:num(c.value,Math.min(max,Math.max(min,0)),min,max)}];
 });
}
function sliderStep(value,range){
 return Number.isFinite(value)&&value>0?Math.min(value,range):'any';
}
function evaluateExpression(tree,x,state){
 if(typeof tree==='number')return tree;
 if(typeof tree==='string')return tree==='x'?x:tree==='pi'?Math.PI:tree==='e'?Math.E:state[tree];
 const [op,a,b]=tree,left=evaluateExpression(a,x,state);
 if(op==='neg')return -left;
 if(op==='ln')return Math.log(left);
 if(['sin','cos','tan','sqrt','exp','log','abs'].includes(op))return Math[op](left);
 const right=evaluateExpression(b,x,state);
 if(op==='+')return left+right;
 if(op==='-')return left-right;
 if(op==='*')return left*right;
 if(op==='/')return left/right;
 return Math.pow(left,right);
}
function sceneRuntime(){
 const slider=document.querySelector('#progress'),out=document.querySelector('#progress-value'),play=document.querySelector('#play');
 const {duration,playback}=timeline;
 const tracks=timeline.motions.map(track=>({...track,shape:document.querySelector('[data-shape="'+track.id+'"]')}));
 let running=false,start=0,frame=0,phase=0;
 function draw(p){
  slider.value=p;out.value=Math.round(p)+'%';
  for(const {frames,x,y,shape} of tracks){
   const t=p/100,next=frames.findIndex(point=>point.at>t);
   const left=next<0?frames.at(-1):frames[Math.max(0,next-1)],right=frames[next]||left;
   const mix=right.at>left.at?(t-left.at)/(right.at-left.at):0;
   const at=field=>left[field]+(right[field]-left[field])*mix;
   shape.setAttribute('transform','translate('+at('dx')+' '+at('dy')+') rotate('+at('rotate')+' '+x+' '+y+') translate('+x+' '+y+') scale('+at('scale')+') translate('+(-x)+' '+(-y)+')');
   shape.setAttribute('opacity',at('opacity'));
  }
 }
 function tick(t){
  if(!running)return;
  phase=(t-start)*100/duration;
  if(playback==='once'&&phase>=100){draw(100);stop();return;}
  if(playback==='loop')draw(phase%100);
  else if(playback==='pingpong'){const position=phase%200;draw(position<=100?position:200-position);}
  else draw(phase);
  frame=requestAnimationFrame(tick);
 }
 function stop(){running=false;cancelAnimationFrame(frame);play.textContent='播放';}
 slider.oninput=()=>{stop();phase=Number(slider.value);draw(phase);};
 play.onclick=()=>{if(running){stop();return;}if(playback==='once'&&phase>=100)phase=0;running=true;play.textContent='暂停';start=performance.now()-phase*duration/100;frame=requestAnimationFrame(tick);};
 document.querySelector('#reset').onclick=()=>{stop();phase=0;draw(0);};draw(0);
}
// Three-dimensional schematic projected to SVG; the same function draws the first frame and re-draws while dragging.
export function spaceSvg(v){
 const clamp=(value,fallback,min,max)=>Number.isFinite(value)?Math.min(max,Math.max(min,value)):fallback;
 const escape=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
 const palette={blue:'#2f6fd0',orange:'#e07b1a',green:'#2f9e62',purple:'#7a5ac8',red:'#d1495b',amber:'#c28a1a',gray:'#6b7a86'};
 const paint=value=>typeof value==='string'&&/^#[0-9a-f]{6}$/i.test(value)?value:palette[value]||palette.blue;
 const width=clamp(Number(v?.width),640,280,900),height=clamp(Number(v?.height),360,200,580);
 let scale=clamp(Number(v?.scale),70,10,220);
 const yaw=clamp(Number(v?.yaw),32,-360,720)*Math.PI/180,pitch=clamp(Number(v?.pitch),22,-89,89)*Math.PI/180;
 let cx=width/2,cy=height*.56,cosY=Math.cos(yaw),sinY=Math.sin(yaw),cosP=Math.cos(pitch),sinP=Math.sin(pitch);
 const coord=value=>Array.isArray(value)?[clamp(Number(value[0]),0,-50,50),clamp(Number(value[1]),0,-50,50),clamp(Number(value[2]),0,-50,50)]:[0,0,0];
 const project=point=>{
  const [x,y,z]=coord(point);
  const right=x*cosY-y*sinY,depth0=x*sinY+y*cosY;
  const up=z*cosP+depth0*sinP,depth=depth0*cosP-z*sinP;
  return [cx+right*scale,cy-up*scale,depth];
 };
 const f=value=>value.toFixed(1);
 const items=Array.isArray(v?.items)?v.items.slice(0,40):[];
 // Independent orthographic views. Each camera starts at an oblique angle
 // to its own plane, then follows the same drag in local coordinates.
 if(Array.isArray(v.directions)&&v.directions.length===2){
  const panels=v.directions.map((_,index)=>{
   const angle=(yaw-32*Math.PI/180)+(index?-.28:.28), tilt=pitch+.15;
   const ca=Math.cos(angle),sa=Math.sin(angle),ct=Math.cos(tilt),st=Math.sin(tilt);
   const pt=(x,y,z=0)=>{
    const right=.8*x-.6*y, up=st*(.6*x+.8*y)+ct*z;
    return [180+ca*right+sa*up,155+sa*right-ca*up];
   };
   const xy=p=>p.map(f).join(',');
   const path=points=>points.map(xy).join(' ');
   const tone=index?'#118656':'#2968d8',accent=index?'#8450d3':'#c26409';
   const base=pt(0,0);
   const label=index?'输出空间':'输入空间', plane=index?'列空间 C(A)':'行空间 C(Aᵀ)',line=index?'左零空间 N(Aᵀ)':'零空间 N(A)';
   const segment=(p,q,color,width,extra='')=>'<line x1="'+f(p[0])+'" y1="'+f(p[1])+'" x2="'+f(q[0])+'" y2="'+f(q[1])+'" stroke="'+color+'" stroke-width="'+width+'" '+extra+'/>';
   let grid='';
   for(const i of [-60,-30,0,30,60])grid+=segment(pt(i,-89),pt(i,89),tone,.8)+segment(pt(-100,i),pt(100,i),tone,.8);
   const point=pt(0,0,112);
   return '<g transform="translate('+(360*index)+' 0)"><text x="180" y="24" text-anchor="middle" font-size="16" font-weight="600" fill="#253449">'+label+' ℝ³</text>'+
    segment(pt(0,0,-112),base,accent,2.5,'stroke-dasharray="6 5"')+
    '<polygon points="'+path([pt(-100,-89),pt(100,-89),pt(100,89),pt(-100,89)])+'" fill="'+tone+'" fill-opacity=".12" stroke="'+tone+'" stroke-width="1.8"/><g opacity=".22">'+grid+'</g>'+
    segment(base,point,accent,3.5)+'<circle cx="'+f(point[0])+'" cy="'+f(point[1])+'" r="4" fill="'+accent+'"/>'+
    '<polyline points="'+path([pt(15,0),pt(15,0,15),pt(0,0,15)])+'" fill="none" stroke="#4d5b70" stroke-width="1.5"/>'+
    '<circle cx="180" cy="155" r="4" fill="#1e293b"/>'+
    '<g font-size="15" text-anchor="middle"><text x="180" y="301" fill="'+tone+'">'+plane+' · 二维平面</text>'+
    '<text x="180" y="327" fill="'+accent+'">'+line+' · '+escape(v.directions[index])+'</text></g></g>';
  });
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 720 344" role="img" aria-label="输入和输出空间的正交分解"><path d="M360 46V322" stroke="#e3e8ee"/>'+panels.join('')+'</svg>';
 }
 const geometry=[];
 for(const i of items){
  if(!i)continue;
  if(i.type==='axes'){
   const len=clamp(i.len,1.4,.2,8);
   geometry.push([0,0,0],[len,0,0],[0,len,0],[0,0,len]);
  }else if(Array.isArray(i.points))geometry.push(...i.points.slice(0,12));
  else if(i.to)geometry.push(i.from||[0,0,0],i.to);
  else if(i.type==='point')geometry.push(i.p||i.position);
 }
 if(geometry.length>1){
  const projected=geometry.map(project);
  const xs=projected.map(p=>p[0]),ys=projected.map(p=>p[1]);
  const x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys);
  const factor=Math.min((width-76)/Math.max(1,x1-x0),(height-66)/Math.max(1,y1-y0),4);
  scale*=factor;
  cx=width/2-(.5*(x0+x1)-cx)*factor;
  cy=height/2-(.5*(y0+y1)-cy)*factor;
 }
 const layers=[],labels=[];
 let axesSvg='';
 for(const item of items){
  if(!item||typeof item!=='object')continue;
  const type=item.type,stroke=clamp(Number(item.stroke),2,1,8);
  if(type==='axes'){
   const length=clamp(Number(item.len),1.4,.2,8),origin=project([0,0,0]);
   for(const [tag,end] of [['x',[length,0,0]],['y',[0,length,0]],['z',[0,0,length]]]){
    const point=project(end);
    axesSvg+='<line x1="'+f(origin[0])+'" y1="'+f(origin[1])+'" x2="'+f(point[0])+'" y2="'+f(point[1])+'" stroke="#64748b" stroke-width="1.3" marker-end="url(#space-arrow)"/>'
     +'<text x="'+f(point[0]+6)+'" y="'+f(point[1]-6)+'" font-size="12" fill="#64748b">'+tag+'</text>';
   }
   continue;
  }
  if(type==='point'){
   const point=project(item.p||item.position),radius=clamp(Number(item.r),4,1,14),tone=paint(item.color);
   layers.push({depth:point[2],svg:'<circle cx="'+f(point[0])+'" cy="'+f(point[1])+'" r="'+radius+'" fill="'+tone+'"/>'});
   if(item.label)labels.push({depth:point[2],svg:'<text x="'+f(point[0]+8)+'" y="'+f(point[1]-8)+'" font-size="'+clamp(Number(item.size),14,11,24)+'" fill="'+tone+'">'+escape(String(item.label).slice(0,60))+'</text>'});
   continue;
  }
  if(type==='vector'||type==='segment'||type==='line'){
   const start=project(item.from),end=project(item.to),tone=paint(item.color||'blue');
   const dash=item.dashed===true?' stroke-dasharray="6 5"':'';
   const marker=type==='vector'?' marker-end="url(#space-arrow)"':'';
   layers.push({depth:(start[2]+end[2])/2,svg:'<line x1="'+f(start[0])+'" y1="'+f(start[1])+'" x2="'+f(end[0])+'" y2="'+f(end[1])+'" stroke="'+tone+'" stroke-width="'+stroke+'"'+dash+marker+'/>'});
   if(item.label){
    const mx=start[0]+(end[0]-start[0])*.62,my=start[1]+(end[1]-start[1])*.62;
    labels.push({depth:(start[2]+end[2])/2,svg:'<text x="'+f(mx+6)+'" y="'+f(my-6)+'" font-size="'+clamp(Number(item.size),14,11,24)+'" fill="'+tone+'">'+escape(String(item.label).slice(0,60))+'</text>'});
   }
   continue;
  }
  if(type==='polygon'||type==='polyline'){
   const points=Array.isArray(item.points)?item.points.slice(0,12).map(project):[];
   if(points.length<2)continue;
   const tone=paint(item.color||item.fill||'blue');
   const fill=type==='polygon'?paint(item.fill||item.color||'blue'):'none';
   const opacity=clamp(Number(item.fillOpacity),type==='polygon'?.16:0,0,1);
   const mean=points.reduce((sum,point)=>sum+point[2],0)/points.length;
   const path=points.map(point=>f(point[0])+','+f(point[1])).join(' ');
   layers.push({depth:mean,svg:'<'+type+' points="'+path+'" fill="'+fill+'" fill-opacity="'+opacity+'" stroke="'+tone+'" stroke-width="'+stroke+'" stroke-linejoin="round"'+(item.dashed?' stroke-dasharray="6 5"':'')+'/>'});
   if(item.label){
    const mx=points.reduce((sum,point)=>sum+point[0],0)/points.length,my=points.reduce((sum,point)=>sum+point[1],0)/points.length;
    labels.push({depth:mean,svg:'<text x="'+f(mx)+'" y="'+f(my)+'" text-anchor="middle" font-size="'+clamp(Number(item.size),14,11,24)+'" fill="'+tone+'">'+escape(String(item.label).slice(0,60))+'</text>'});
   }
   continue;
  }
  if(type==='label'||type==='text'){
   const point=project(item.p||item.position||item);
   const tone=item.color?paint(item.color):'#1f2937';
   labels.push({depth:point[2],svg:'<text x="'+f(point[0])+'" y="'+f(point[1])+'" font-size="'+clamp(Number(item.size),14,11,24)+'" fill="'+tone+'">'+escape(String(item.label??item.text??'').slice(0,60))+'</text>'});
  }
 }
 if(!axesSvg&&!layers.length&&!labels.length)return null;
 // Lay out labels in screen coordinates after every rotation.
 const occupied=[];
 for(const label of labels){
  const parts=label.svg.match(/x="([^"]+)" y="([^"]+)".*?font-size="([^"]+)".*?>(.*?)<\/text>/);
  if(!parts)continue;
  const size=+parts[3],mid=label.svg.includes('text-anchor="middle"');
  const len=Array.from(parts[4]).reduce((s,c)=>s+(c.charCodeAt(0)>255?1:.62)*size,0)+6;
  if(len>width-8)label.svg=label.svg.replace('<text ','<text textLength="'+(width-14)+'" lengthAdjust="spacingAndGlyphs" ');
  const left=Math.max(4,Math.min(width-len-4,+parts[1]-(mid?len/2:0)));
  const initial=Math.max(size+5,Math.min(height-8,+parts[2]));
  for(let i=0;i<60;i++){
   const y=initial+(i%2?1:-1)*Math.ceil(i/2)*(size+7);
   if(y<size+4||y>height-6||occupied.some(r=>r.left<left+len&&r.right>left&&y-size<r.bottom&&y+5>r.top))continue;
   occupied.push({left,right:left+len,top:y-size,bottom:y+5});
   label.svg=label.svg.replace(/x="[^"]+" y="[^"]+"/,
    'x="'+f(left+(mid?len/2:0))+'" y="'+f(y)+'"').replace('<text ','<text stroke="white" stroke-width="3" paint-order="stroke" ');
   break;
  }
 }
 layers.sort((a,b)=>b.depth-a.depth);labels.sort((a,b)=>b.depth-a.depth);
 return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+width+' '+height+'" role="img" aria-label="'+escape(v?.alt||v?.title||'三维示意图')+'"><defs><marker id="space-arrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0 0L8 4L0 8Z" fill="#64748b"/></marker></defs>'+axesSvg+layers.map(layer=>layer.svg).join('')+labels.map(layer=>layer.svg).join('')+'</svg>';
}
const spaceKeys=['type','color','fill','fillOpacity','stroke','dashed','p','from','to','points','text','label','size','r','len'];
function spaceItems(v){
 const vector=value=>[num(value?.[0],0,-50,50),num(value?.[1],0,-50,50),num(value?.[2],0,-50,50)];
 return (Array.isArray(v.items)?v.items:[]).slice(0,40).filter(item=>item&&typeof item==='object').map(item=>{
  const out={};
  if(Array.isArray(item.position))out.p=vector(item.position);
  for(const key of spaceKeys){
   if(!(key in item))continue;
   if(key==='points')out.points=(Array.isArray(item.points)?item.points:[]).slice(0,12).map(vector);
   else if(key==='p'||key==='from'||key==='to')out[key]=vector(item[key]);
   else if(key==='color'||key==='fill')out[key]=text(item[key],20);
   else if(key==='text'||key==='label')out[key]=text(item[key],60);
   else if(key==='type')out.type=text(item.type,12);
   else if(key==='dashed')out.dashed=item.dashed===true;
   else out[key]=num(item[key]);
  }
  return out;
 });
}
// Recognize an actual pair of labelled orthogonal complements, including
// older drawings that simulated two viewports by translating the second origin.
function planePair(items){
 const diff=(a,b)=>a.map((x,i)=>x-b[i]);
 const normals=[];
 for(const [planeName,lineName] of [[/行空间/,/零空间/],[/列空间/,/左零空间/]]){
  const plane=items.find(item=>item.type==='polygon'&&planeName.test(item.label));
  const line=items.find(item=>['segment','vector','line'].includes(item.type)&&lineName.test(item.label)&&(normals.length||!item.label.includes('左零空间')));
  if(!plane?.points?.[2]||!line?.to)return null;
  const dir=diff(line.to,line.from||[0,0,0]);
  const len=Math.hypot(...dir);
  const edges=plane.points.slice(1).map(p=>diff(p,plane.points[0]));
  const [a,b]=edges;
  if(!len||Math.hypot(a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0])<1e-8)return null;
  if(edges.some(edge=>Math.abs(edge.reduce((s,x,i)=>s+x*dir[i],0))>1e-5*len*Math.hypot(...edge)))return null;
  const divisor=Math.min(...dir.filter(x=>Math.abs(x)>len*1e-8).map(Math.abs));
  normals.push(dir.map(x=>Number((x/divisor).toFixed(3))));
 }
 return normals.map(n=>'('+n.join(', ')+')');
}

export function refreshSpatialBlock(block){
 if(!block?.spatial||block.kind!=='html'||typeof block.html!=='string'||block.layoutVersion===2)return block;
 // Parse only the data embedded by the previous renderer, never its script.
 const data=block.html.match(/<script>const config=([\s\S]+?);const spaceSvg=/)?.[1];
 if(!data)return block;
 try{
  const config=JSON.parse(data);
  const result=space({...config,title:block.title,alt:block.alt});
  return result?{...block,...result}:block;
 }catch{return block;}
}

function space(v){
 const config={width:num(v.width,640,280,900),height:num(v.height,360,200,580),scale:num(v.scale,70,10,220),
  yaw:num(v.yaw,32,-360,720),pitch:num(v.pitch,22,-89,89),alt:text(v.alt||v.title,240),items:spaceItems(v)};
 config.directions=planePair(config.items);
 if(config.directions)Object.assign(config,{width:720,height:344});
 const svg=spaceSvg(config);
 if(!svg)return null;
 const html='<div class="demo-shell"><style>body{margin:0!important}.demo-hint{text-align:center}'+css+'.space-stage{touch-action:none;cursor:grab;user-select:none}.space-stage:active{cursor:grabbing}.demo-hint{margin-top:6px;color:#8a97a6;font-size:12px}</style><div id="space-stage" class="space-stage" role="group" aria-label="拖动图形旋转观察">'+svg+'</div><div class="demo-hint">拖动图形旋转观察</div></div><script>const config='+json(config)+';const spaceSvg='+spaceSvg.toString()+';('+spaceRuntime.toString()+')();</script>';
 return {...meta(v),kind:'html',html,compact:true,layoutVersion:2,spatial:true,aspect:Math.round(640*(config.height+26)/config.width)};
}
function spaceRuntime(){
 const stage=document.querySelector('#space-stage');
 let yaw=config.yaw,pitch=config.pitch,drag=null;
 function render(){stage.innerHTML=spaceSvg({...config,yaw,pitch});}
 stage.addEventListener('pointerdown',event=>{drag={x:event.clientX,y:event.clientY,yaw,pitch};if(stage.setPointerCapture)stage.setPointerCapture(event.pointerId);event.preventDefault();});
 stage.addEventListener('pointermove',event=>{
  if(!drag)return;
  yaw=drag.yaw+(event.clientX-drag.x)*.5;
  pitch=Math.max(-85,Math.min(85,drag.pitch+(event.clientY-drag.y)*.4));
  render();
 });
 const stop=()=>{drag=null;};
 stage.addEventListener('pointerup',stop);stage.addEventListener('pointercancel',stop);
}
// Arithmetic grammar; no JavaScript evaluation or arbitrary identifiers.
const functions=['sin','cos','tan','sqrt','exp','log','ln','abs'];
export function plotExpression(source){
 if(typeof source!=='string'||source.length>160)return null;
 const compact=source.replace(/\s/g,'').replace(/\*\*/g,'^');
 const tokens=compact.match(/\d+(?:\.\d*)?(?:e[+-]?\d+)?|\.\d+|[a-z]+|[+\-*/^()]/gi)||[];
 if(tokens.join('')!==compact||tokens.length>100)return null;
 let at=0,depth=0;
 function primary(){
  if(++depth>24)throw Error('expression depth');
  try{
   const t=tokens[at++];
   if(t==='('){const v=sum();if(tokens[at++]!==')')throw Error('parenthesis');return v;}
   if(/^(?:\d|\.)/.test(t||'')){const n=Number(t);if(!Number.isFinite(n))throw Error('number');return n;}
   if(['x','a','b','c','d','pi','e'].includes(t))return t;
   if(functions.includes(t)){if(tokens[at++]!=='(')throw Error('function');const v=sum();if(tokens[at++]!==')')throw Error('function');return [t,v];}
   throw Error('token');
  }finally{depth--;}
 }
 function unary(){if(tokens[at]==='+'||tokens[at]==='-'){const op=tokens[at++];return op==='-'?['neg',unary()]:unary();}return power();}
 function power(){const left=primary();return tokens[at]==='^'?(at++,['^',left,unary()]):left;}
 function product(){let left=unary();while(['*','/'].includes(tokens[at]))left=[tokens[at++],left,unary()];return left;}
 function sum(){let left=product();while(['+','-'].includes(tokens[at]))left=[tokens[at++],left,product()];return left;}
 try{const tree=sum();return at===tokens.length?tree:null;}catch{return null;}
}
const usesParameter=(tree,id)=>tree===id||(Array.isArray(tree)&&tree.slice(1).some(branch=>usesParameter(branch,id)));
function plot(v){
 const curves=(Array.isArray(v.curves)?v.curves:[]).slice(0,4).map((a,i)=>{
  const tree=plotExpression(a?.expr);
  return tree===null?null:{tree,label:text(a.label||a.expr,60),color:color(a.color||['blue','orange','green','purple'][i])};
 }).filter(Boolean);
 if(!curves.length)return null;
 const xRange=Array.isArray(v.x)&&v.x.length===2?v.x.map(n=>num(n)):[-5,5];
 if(!(xRange[1]>xRange[0]))return null;
 const controls=(Array.isArray(v.controls)?v.controls:[]).slice(0,4).map(a=>{
  if(!a||typeof a!=='object')return null;
  const min=num(a.min,0),max=num(a.max,2);
  if(!['a','b','c','d'].includes(a.id)||!(max>min))return null;
  return {id:a.id,min,max,value:num(a.value,1,min,max),step:sliderStep(a.step,max-min),label:text(a.label||a.id,35)};
 }).filter(Boolean);
 const yRange=Array.isArray(v.y)&&v.y.length===2&&v.y.every(Number.isFinite)&&v.y[1]>v.y[0]?v.y:null;
 const animation=controls.find(control=>control.id===v.animate&&curves.some(curve=>usesParameter(curve.tree,control.id)));
 const config={curves,xRange,yRange,controls,animation,xLabel:text(v.xLabel||'x',40),yLabel:text(v.yLabel||'y',40)};
 const html='<div class="demo-shell"><style>'+css+'</style><canvas width="720" height="340" aria-label="函数图像"></canvas><div id="legend"></div><div id="controls" class="demo-controls"></div>'+(animation?'<button id="plot-play" type="button" aria-pressed="false">播放</button>':'')+'</div><script>const config='+json(config)+';'+evaluateExpression.toString()+';'+(animation?plotPlayback.toString()+';':'')+'('+plotRuntime.toString()+')();</script>';
 return {...meta(v),kind:'html',html,compact:true,staticScene:!controls.length};
}
function plotRuntime(){
 const canvas=document.querySelector('canvas'),ctx=canvas.getContext('2d'),state={a:1,b:1,c:1,d:1},controls=document.querySelector('#controls'),legend=document.querySelector('#legend');
 const fmt=n=>Number(n.toPrecision(3)).toString();
 const [xmin,xmax]=config.xRange;
 const seriesAt=()=>config.curves.map(c=>Array.from({length:361},(_,i)=>{const x=xmin+(xmax-xmin)*i/360;return [x,evaluateExpression(c.tree,x,state)];}));
 function bounds(){
  if(config.yRange)return config.yRange;
  const initial={...state},values=[];
  const sample=(index)=>{
   const c=config.controls[index];
   if(c){for(const value of [c.min,(c.min+c.max)/2,c.max]){state[c.id]=value;sample(index+1);}return;}
   for(const points of seriesAt())for(const [,y] of points)if(Number.isFinite(y)&&Math.abs(y)<1e12)values.push(y);
  };
  sample(0);Object.assign(state,initial);
  values.sort((a,b)=>a-b);
  let low=Math.min(0,values[0]??-1),high=Math.max(0,values.at(-1)??1);
  if(low===high){low-=1;high+=1;}
  const pad=(high-low)*.08;return [low-pad,high+pad];
 }
 let range;
 function draw(){
  const series=seriesAt();const [ymin,ymax]=range;
  const X=x=>64+(x-xmin)/(xmax-xmin)*622,Y=y=>300-(y-ymin)/(ymax-ymin)*264;
  ctx.clearRect(0,0,720,340);ctx.font='12px system-ui';ctx.fillStyle='#64748b';ctx.strokeStyle='#e8edf3';ctx.lineWidth=1;
  for(let i=0;i<=5;i++){const x=xmin+(xmax-xmin)*i/5,y=ymin+(ymax-ymin)*i/5;ctx.beginPath();ctx.moveTo(X(x),36);ctx.lineTo(X(x),300);ctx.moveTo(64,Y(y));ctx.lineTo(686,Y(y));ctx.stroke();ctx.fillText(fmt(x),X(x)-12,317);ctx.fillText(fmt(y),4,Y(y)+4);}
  ctx.strokeStyle='#94a3b8';ctx.beginPath();if(xmin<=0&&xmax>=0){ctx.moveTo(X(0),36);ctx.lineTo(X(0),300);}if(ymin<=0&&ymax>=0){ctx.moveTo(64,Y(0));ctx.lineTo(686,Y(0));}ctx.stroke();ctx.fillText(config.yLabel,64,18);ctx.textAlign='right';ctx.fillText(config.xLabel,686,330);ctx.textAlign='left';
  ctx.save();ctx.beginPath();ctx.rect(64,36,622,264);ctx.clip();
  series.forEach((points,i)=>{ctx.strokeStyle=config.curves[i].color;ctx.lineWidth=2.4;ctx.beginPath();let last=null;for(const [x,y] of points){if(!Number.isFinite(y)||Math.abs(y)>1e12){last=null;continue;}if(last===null||Math.abs(Y(y)-last)>264)ctx.moveTo(X(x),Y(y));else ctx.lineTo(X(x),Y(y));last=Y(y);}ctx.stroke();});ctx.restore();
 }
 for(const c of config.curves){const span=document.createElement('span');span.style.color=c.color;span.style.marginRight='16px';span.textContent='━ '+c.label;legend.append(span);}
 let playback;
 for(const c of config.controls){
  const l=document.createElement('label'),input=document.createElement('input'),out=document.createElement('output');
  l.textContent=c.label;input.type='range';input.min=c.min;input.max=c.max;input.step=c.step;input.value=c.value;state[c.id]=Number(input.value);out.textContent=fmt(state[c.id]);l.append(input,out);controls.append(l);
  const sync=()=>{state[c.id]=Number(input.value);out.textContent=fmt(state[c.id]);draw();};
  if(config.animation?.id===c.id)playback=plotPlayback(document.querySelector('#plot-play'),input,c,sync);
  input.oninput=()=>{if(config.animation?.id===c.id)playback?.();sync();};
 }
 if(!config.controls.length)controls.hidden=true;range=bounds();draw();
}
function plotPlayback(button,input,control,draw){
 let frame=null;
 function stop(){
  if(frame!==null)cancelAnimationFrame(frame);
  frame=null;button.textContent='播放';button.setAttribute('aria-pressed','false');
 }
 button.onclick=()=>{
  if(frame!==null){stop();return;}
  button.textContent='暂停';button.setAttribute('aria-pressed','true');
  const span=control.max-control.min,start=(Number(input.value)-control.min)/span;
  let began;
  function tick(now){
   began??=now;
   const phase=(start+(now-began)/3200)%2;
   input.value=control.min+span*(phase<=1?phase:2-phase);draw();
   frame=requestAnimationFrame(tick);
  }
  frame=requestAnimationFrame(tick);
 };
 return stop;
}

// Compact mathematical descriptions expand locally, with no generated script or second model call.
function normalPlane(v){
 const n=v.normal;
 if(!Array.isArray(n)||n.length!==3||!n.every(Number.isFinite))return null;
 const magnitude=Math.hypot(...n);
 if(!magnitude||!Number.isFinite(magnitude))return null;
 const unit=n.map(x=>x/magnitude);
 const [x,y,z]=unit;
 const ref=Math.abs(z)<.9?[-y,x,0]:[0,-z,y];
 const u=ref.map(a=>a/Math.hypot(...ref));
 const w=[y*u[2]-z*u[1],z*u[0]-x*u[2],x*u[1]-y*u[0]];
 const point=(a,b,c=0)=>u.map((t,i)=>a*t+b*w[i]+c*unit[i]);
 const [line,plane]=v.subspaces===true?['行空间','零空间']:['法向量','过原点的平面'];
 return space({...v,width:640,height:360,scale:65,yaw:Math.atan2(-y,x)*180/Math.PI+25,pitch:15,items:[
  {type:'polygon',points:[point(-1.8,-1.6),point(1.8,-1.6),point(1.8,1.6),point(-1.8,1.6)],color:'orange'},
  {type:'segment',from:point(0,0,-1.72),to:[0,0,0],color:'blue',dashed:true},
  {type:'vector',to:point(0,0,2.25),color:'blue',stroke:4},
  {type:'polyline',points:[point(.26,0),point(.26,0,.26),point(0,0,.26)],color:'gray'},
  {type:'point',p:[0,0,0],color:'gray',r:4},
  {type:'label',p:point(0,0,2.35),label:line,color:'blue',size:16},
  {type:'label',p:point(-.7,1),label:plane,color:'orange',size:16},
 ]});
}

function rankOne(v){
 const m=v.matrix;
 if(!Array.isArray(m)||m.length!==2||!m.every(r=>Array.isArray(r)&&r.length===2&&r.every(a=>Number.isFinite(a)&&Math.abs(a)<=1e5)))return null;
 const [[a,b],[c,d]]=m;
 const gain=Math.hypot(a,b,c,d);
 if(gain<1e-6||Math.abs(a*d-b*c)>1e-12*gain*gain)return null;
 const row=Math.hypot(a,b)>=Math.hypot(c,d)?m[0]:m[1];
 const u=row.map(x=>x/Math.hypot(...row));
 const col=m.map(([p,q])=>(p*u[0]+q*u[1])/gain);
 const config={gain,u,col};
 const slider=(id,label,tone,value)=>'<label style="--tone:'+tone+'">'+label+'<input type="range" id="'+id+'" min="-3" max="3" step=".1" value="'+value+'"><output></output></label>';
 const html='<div class="demo-shell"><style>'+css+
 '.planes{display:flex;gap:4%;text-align:center}.planes section{width:48%}.planes p{margin:0;font-variant-numeric:tabular-nums}.planes small{display:block;margin:6px 0 12px;font-size:13px}.demo-shell label{display:flex;align-items:center;gap:12px;padding:7px 0}.demo-shell input{accent-color:var(--tone);min-width:0;flex:1}.demo-shell output{width:3em;text-align:right} @media(max-width:420px){.demo-shell{font-size:12px}.planes small{font-size:11px}}</style>'+
 '<div class="planes"><section>输入空间<svg viewBox="-130 -130 260 260" aria-label="输入向量分解"></svg><p></p><small style="color:#2f6fd0">行空间　<span style="color:#b75a00">零空间</span></small></section>'+
 '<section>输出空间<svg viewBox="-130 -130 260 260" aria-label="输出向量"></svg><p></p><small style="color:#19804e">列空间　<span style="color:#7a5ac8">左零空间</span></small></section></div>'+
 slider('r','有效分量',colors.blue,num(v.r,1,-3,3))+slider('n','零空间分量',colors.orange,num(v.n,1,-3,3))+
 '<button id="motion" style="border:0;border-radius:8px;background:#eff5ff;color:#215caa;padding:6px 12px;cursor:pointer">播放零空间变化</button>'+
 '</div><script>('+rankOneRuntime.toString()+')('+json(config)+');</script>';
 return {...meta(v),kind:'html',html,compact:true,paired:true,aspect:510};
}

function rankOneRuntime({gain,u,col}){
 const sliders=[...document.querySelectorAll('input')];
 const panes=[...document.querySelectorAll('section')];
 const pair=p=>'('+p.map(n=>Number(n.toPrecision(5))).join(', ')+')';
 const perp=([x,y])=>[-y,x];
 const times=(v,t)=>v.map(x=>x*t);
 function draw(pane,axis,p,scale,colors,label,projection){
  const xy=([x,y])=>[x*scale,-y*scale];
  const line=([x,y],[a,b],color,width,dash='')=>'<line x1="'+x+'" y1="'+y+'" x2="'+a+'" y2="'+b+'" stroke="'+color+'" stroke-width="'+width+'" stroke-dasharray="'+dash+'"/>';
  let svg='';
  for(let i=-4;i<=4;i++){
   const t=i*27;
   svg+=line([-120,t],[120,t],'#e9edf1',1)+line([t,-120],[t,120],'#e9edf1',1);
  }
  svg+='<text x="-119" y="-105" font-size="12" fill="#64748b">每格 '+Number((27/scale).toPrecision(4))+'</text>';
  const end=xy(p);
  [axis,perp(axis)].forEach(([x,y],i)=>{svg+=line([-120*x,120*y],[120*x,-120*y],colors[i],3);});
  if(projection)svg+=line(xy(projection),end,'#667085',1.6,'4 4');
  const ink=projection?'#151a21':colors[0];
  svg+=line([0,0],end,ink,4)+'<circle cx="'+end[0]+'" cy="'+end[1]+'" r="6" fill="'+ink+'"/>';
  pane.querySelector('svg').innerHTML=svg;
  pane.querySelector('p').textContent=label+' = '+pair(p);
 }
 function update(){
  const [r,n]=sliders.map(s=>{s.nextElementSibling.textContent=s.value;return Number(s.value);});
  const projection=times(u,r);
  const x=perp(u).map((v,i)=>v*n+projection[i]);
  draw(panes[0],u,x,27,['#3478eb','#e69525'],'x',projection);
  draw(panes[1],col,times(col,r*gain),27/gain,['#199c56','#9456de'],'Ax');
 }
 const play=document.querySelector?.('#motion');
 let frame=0;
 function pause(){
  if(frame)cancelAnimationFrame(frame);
  frame=0;
  if(play)play.textContent='播放零空间变化';
 }
 play?.addEventListener('click',()=>{
  if(frame){pause();return;}
  play.textContent='暂停';
  const start=performance.now(),phase=Math.asin(Number(sliders[1].value)/3);
  function animate(now){
   sliders[1].value=(3*Math.sin(phase+(now-start)/1100)).toFixed(1);
   update();
   frame=requestAnimationFrame(animate);
  }
  frame=requestAnimationFrame(animate);
 });
 sliders.forEach(s=>s.addEventListener('input',()=>{pause();update();}));
 update();
}

export function lessonVisual(value){
 if(value?.kind==="rankOne")return rankOne(value);
 if(value?.kind==="normalPlane")return normalPlane(value);
 return value?.kind==='scene'?scene(value):value?.kind==='space'?space(value):value?.kind==='plot'?plot(value):null;
}

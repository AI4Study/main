// Bounded teaching graphics: data supplied by the model, local rendering code.
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const json=v=>JSON.stringify(v).replace(/</g,'\\u003c');
const num=(v,d=0,min=-10000,max=10000)=>Number.isFinite(v)?Math.min(max,Math.max(min,v)):d;
const text=(v,max=100)=>String(v??'').slice(0,max);
const colors={green:'#37765d',blue:'#4278a8',red:'#bd6255',amber:'#b58c41',purple:'#7867a8',gray:'#687b70',light:'#e7efe7'};
const color=v=>typeof v==='string'&&Object.hasOwn(colors,v)?colors[v]:(typeof v==='string'&&/^#[0-9a-f]{6}$/i.test(v)?v:colors.green);
const meta=v=>({t:'view',title:text(v.title,100),alt:text(v.alt,240)});
const css='.demo-shell{max-width:760px;margin:auto;color:#293b2d;font:14px/1.45 system-ui}.demo-shell svg,.demo-shell canvas{display:block;width:100%;height:auto}.demo-controls{display:flex;align-items:center;gap:9px;flex-wrap:wrap;border-top:1px solid #e0e7dd;padding:10px 4px 0}.demo-controls label{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.demo-controls input{accent-color:#37765d;width:125px}.demo-controls button{border:1px solid #c9d7c4;background:#f1f6ef;border-radius:6px;padding:5px 11px;color:#28573d;cursor:pointer}.demo-controls output{min-width:36px;color:#28573d}';
function scene(v){
 const motions=[];
 const items=Array.isArray(v.items)?v.items.slice(0,45):[];
 const shapes=items.map((a,i)=>{
  if(!a||typeof a!=='object')return '';
  const x=num(a.x),y=num(a.y),stroke=color(a.color),fill=a.fill==='none'?'none':a.fill?color(a.fill):'#f1f6f0';
  const style='stroke="'+stroke+'" stroke-width="'+num(a.stroke,2,1,8)+'" fill="'+fill+'"';
  let s='';
  if(a.type==='circle')s='<circle cx="'+x+'" cy="'+y+'" r="'+num(a.r,15,1,320)+'" '+style+'/>';
  if(a.type==='rect')s='<rect x="'+x+'" y="'+y+'" width="'+num(a.w,40,1,640)+'" height="'+num(a.h,30,1,340)+'" rx="'+num(a.radius,3,0,30)+'" '+style+'/>';
  if(a.type==='ellipse')s='<ellipse cx="'+x+'" cy="'+y+'" rx="'+num(a.w,20,1,320)+'" ry="'+num(a.h,12,1,170)+'" '+style+'/>';
  if(a.type==='line'||a.type==='arrow')s='<line x1="'+x+'" y1="'+y+'" x2="'+num(a.x2)+'" y2="'+num(a.y2)+'" stroke="'+stroke+'" stroke-width="'+num(a.stroke,2,1,8)+'"'+(a.type==='arrow'?' marker-end="url(#lesson-arrow)"':'')+(a.dashed?' stroke-dasharray="6 5"':'')+'/>';
  if(a.type==='path'&&typeof a.d==='string'&&a.d.length<1800&&/^[0-9\s,.+\-eEMmLlHhVvCcSsQqTtAaZz]+$/.test(a.d))s='<path d="'+esc(a.d)+'" '+style+'/>';
  if(a.type==='polygon'||a.type==='polyline'){
   const pts=(Array.isArray(a.points)?a.points:[]).slice(0,40).filter(p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)).map(p=>p.map(n=>num(n)).join(',')).join(' ');
   if(pts)s='<'+a.type+' points="'+pts+'" '+(a.type==='polyline'?'stroke="'+stroke+'" stroke-width="2" fill="none"':style)+'/>';
  }
  if(a.type==='text')s='<text x="'+x+'" y="'+y+'" font-size="'+num(a.size,15,11,28)+'" fill="'+(a.color?stroke:'#293b2d')+'" text-anchor="'+(a.align==='center'?'middle':a.align==='right'?'end':'start')+'">'+esc(text(a.text,100))+'</text>';
  if(!s)return '';
  const dx=num(a.dx),dy=num(a.dy),rotate=num(a.rotate,0,-720,720);
  if(dx||dy||rotate)motions.push({id:i,dx,dy,rotate,x,y});
  return '<g data-shape="'+i+'">'+s+'</g>';
 }).filter(Boolean).join('');
 if(!shapes)return null;
 const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 340" role="img" aria-label="'+esc(v.alt||v.title||'示意图')+'"><defs><marker id="lesson-arrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0 0L8 4L0 8Z" fill="#687b70"/></marker></defs>'+shapes+'</svg>';
 if(!motions.length)return {...meta(v),kind:'draw',svg};
 const html='<div class="demo-shell"><style>'+css+'</style>'+svg+'<div class="demo-controls"><label>'+esc(text(v.parameter||'过程进度',30))+' <input id="progress" type="range" min="0" max="100" value="0"></label><output id="progress-value">0%</output><button id="play">播放</button><button id="reset">重置</button></div></div><script>const motions='+json(motions)+';('+sceneRuntime.toString()+')();</script>';
 return {...meta(v),kind:'html',html,compact:true};
}
function sceneRuntime(){
 const slider=document.querySelector('#progress'),out=document.querySelector('#progress-value'),play=document.querySelector('#play');
 let running=false,start=0,frame=0;
 function draw(p){
  slider.value=p;out.value=Math.round(p)+'%';
  for(const m of motions)document.querySelector('[data-shape="'+m.id+'"]').setAttribute('transform','translate('+m.dx*p/100+' '+m.dy*p/100+') rotate('+m.rotate*p/100+' '+m.x+' '+m.y+')');
 }
 function tick(t){if(!running)return;const p=((t-start)/32)%200;draw(p<=100?p:200-p);frame=requestAnimationFrame(tick);}
 function stop(){running=false;cancelAnimationFrame(frame);play.textContent='播放';}
 slider.oninput=()=>{stop();draw(Number(slider.value));};
 play.onclick=()=>{if(running){stop();return;}running=true;play.textContent='暂停';start=performance.now()-Number(slider.value)*32;frame=requestAnimationFrame(tick);};
 document.querySelector('#reset').onclick=()=>{stop();draw(0);};draw(0);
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
   if(['x','a','b','pi','e'].includes(t))return t;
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
function plot(v){
 const curves=(Array.isArray(v.curves)?v.curves:[]).slice(0,4).map((a,i)=>{
  const tree=plotExpression(a?.expr);
  return tree===null?null:{tree,label:text(a.label||a.expr,60),color:color(a.color||['green','blue','red','amber'][i])};
 }).filter(Boolean);
 if(!curves.length)return null;
 const xRange=Array.isArray(v.x)&&v.x.length===2?v.x.map(n=>num(n)):[-5,5];
 if(!(xRange[1]>xRange[0]))return null;
 const controls=(Array.isArray(v.controls)?v.controls:[]).slice(0,2).map(a=>{
  if(!a||typeof a!=='object')return null;
  const min=num(a.min,0),max=num(a.max,2);
  if(!['a','b'].includes(a.id)||!(max>min))return null;
  return {id:a.id,min,max,value:num(a.value,1,min,max),step:num(a.step,(max-min)/100,(max-min)/1000,max-min),label:text(a.label||a.id,35)};
 }).filter(Boolean);
 const yRange=Array.isArray(v.y)&&v.y.length===2&&v.y.every(Number.isFinite)&&v.y[1]>v.y[0]?v.y:null;
 const config={curves,xRange,yRange,controls,xLabel:text(v.xLabel||'x',40),yLabel:text(v.yLabel||'y',40)};
 const html='<div class="demo-shell"><style>'+css+'</style><canvas width="720" height="340" aria-label="函数图像"></canvas><div id="legend"></div><div id="controls" class="demo-controls"></div></div><script>const config='+json(config)+';('+plotRuntime.toString()+')();</script>';
 return {...meta(v),kind:'html',html,compact:true};
}
function plotRuntime(){
 const canvas=document.querySelector('canvas'),ctx=canvas.getContext('2d'),state={a:1,b:1},controls=document.querySelector('#controls'),legend=document.querySelector('#legend');
 const f={sin:Math.sin,cos:Math.cos,tan:Math.tan,sqrt:Math.sqrt,exp:Math.exp,log:Math.log,ln:Math.log,abs:Math.abs};
 function calc(v,x){
  if(typeof v==='number')return v;
  if(typeof v==='string')return v==='x'?x:v==='pi'?Math.PI:v==='e'?Math.E:state[v];
  const [op,a,b]=v,u=calc(a,x);if(op==='neg')return -u;if(Object.hasOwn(f,op))return f[op](u);
  const w=calc(b,x);if(op==='+')return u+w;if(op==='-')return u-w;if(op==='*')return u*w;if(op==='/')return u/w;return Math.pow(u,w);
 }
 const fmt=n=>Number(n.toPrecision(3)).toString();
 const [xmin,xmax]=config.xRange;
 const seriesAt=()=>config.curves.map(c=>Array.from({length:361},(_,i)=>{const x=xmin+(xmax-xmin)*i/360;return [x,calc(c.tree,x)];}));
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
  ctx.clearRect(0,0,720,340);ctx.font='12px system-ui';ctx.fillStyle='#53665a';ctx.strokeStyle='#e1e8e0';ctx.lineWidth=1;
  for(let i=0;i<=5;i++){const x=xmin+(xmax-xmin)*i/5,y=ymin+(ymax-ymin)*i/5;ctx.beginPath();ctx.moveTo(X(x),36);ctx.lineTo(X(x),300);ctx.moveTo(64,Y(y));ctx.lineTo(686,Y(y));ctx.stroke();ctx.fillText(fmt(x),X(x)-12,317);ctx.fillText(fmt(y),4,Y(y)+4);}
  ctx.strokeStyle='#8da393';ctx.beginPath();if(xmin<=0&&xmax>=0){ctx.moveTo(X(0),36);ctx.lineTo(X(0),300);}if(ymin<=0&&ymax>=0){ctx.moveTo(64,Y(0));ctx.lineTo(686,Y(0));}ctx.stroke();ctx.fillText(config.yLabel,64,18);ctx.textAlign='right';ctx.fillText(config.xLabel,686,330);ctx.textAlign='left';
  ctx.save();ctx.beginPath();ctx.rect(64,36,622,264);ctx.clip();
  series.forEach((points,i)=>{ctx.strokeStyle=config.curves[i].color;ctx.lineWidth=2.4;ctx.beginPath();let last=null;for(const [x,y] of points){if(!Number.isFinite(y)||Math.abs(y)>1e12){last=null;continue;}if(last===null||Math.abs(Y(y)-last)>264)ctx.moveTo(X(x),Y(y));else ctx.lineTo(X(x),Y(y));last=Y(y);}ctx.stroke();});ctx.restore();
 }
 for(const c of config.curves){const span=document.createElement('span');span.style.color=c.color;span.style.marginRight='16px';span.textContent='━ '+c.label;legend.append(span);}
 for(const c of config.controls){
  state[c.id]=c.value;const l=document.createElement('label'),input=document.createElement('input'),out=document.createElement('output');l.textContent=c.label;input.type='range';input.min=c.min;input.max=c.max;input.step=c.step;input.value=c.value;out.textContent=fmt(c.value);l.append(input,out);controls.append(l);input.oninput=()=>{state[c.id]=Number(input.value);out.textContent=fmt(state[c.id]);draw();};
 }
 if(!config.controls.length)controls.hidden=true;range=bounds();draw();
}
export function lessonVisual(value){
 return value?.kind==='scene'?scene(value):value?.kind==='plot'?plot(value):null;
}

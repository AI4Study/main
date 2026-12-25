export {separateAnswerBlocks} from './model-output.mjs';
// Interactive documents are data. Only the sandboxed preview may execute them.
import {lessonVisual} from './lesson-visuals.mjs';
export {streamVisualPreview} from './visual-stream.mjs';
const list=value=>Array.isArray(value)?value:[];
const text=(value,max)=>typeof value==='string'?value.trim().slice(0,max):'';
const label=(value,max)=>text(value,max).replace(/\s+/g,' ');
const retiredKinds=new Set(['tree','web','flow','compare','cause','analogy','layers']);

export function lessonImageQuery(value){
 return typeof value==='string'?value.normalize('NFKC').replace(/[^\p{L}\p{N}\s.-]/gu,' ').replace(/\s+/g,' ').trim().slice(0,100):'';
}

export function retiredLearningVisual(block){
 if(block?.t!=='view')return block?.t==='visual'&&block.kind!=='custom';
 if(retiredKinds.has(block.kind))return true;
 if(!['draw','steps'].includes(block.kind))return false;
 const svg=String(block.svg||'').toLowerCase();
 return (svg.includes('#edf1eb')&&svg.includes('#d8e6db'))
  || (svg.includes('#dee9de')&&svg.includes('#ebf0e8'))
  || (svg.includes('#eef5f1')&&svg.includes('#426f64')) || isBoxDiagram(svg);
}

function isBoxDiagram(svg){
 const body=svg.replace(/<(defs|marker|clipPath)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,'');
 const rects=[...body.matchAll(/<rect\b([^>]*)>/gi)];
 const labels=[...body.matchAll(/<text\b([^>]*)>/gi)];
 if(rects.length<2||labels.length<2||/<(?:ellipse|polyline)\b|<path\b[^>]*\bd\s*=\s*["'][^"']*[qca][\d\s.,-]/i.test(body))return false;
 const attr=(tag,key)=>Number(tag.match(new RegExp('\\b'+key+'\\s*=\\s*["\\\'](-?\\d+(?:\\.\\d+)?)["\\\']','i'))?.[1]);
 const points=labels.map(([,tag])=>[attr(tag,'x'),attr(tag,'y')]);
 const filled=rects.filter(([,tag])=>{
  const x=attr(tag,'x')||0,y=attr(tag,'y')||0,w=attr(tag,'width'),h=attr(tag,'height');
  return w>=45&&h>=20&&points.some(([px,py])=>px>x&&px<x+w&&py>y&&py<y+h);
 });
 return filled.length>=2&&(filled.length===rects.length||filled.length>=rects.length*.6);
}

// A single rule applies to streaming previews, saved answers and background visuals.
export function learningVisualBlock(value){
 if(value?.t!=='view'||retiredLearningVisual(value))return null;
 if(value.kind==='demo')return quickDemo(value);
 if(value.kind==='html')return interactiveBlock(value);
 if(['rankOne','normalPlane','plot'].includes(value.kind))return lessonVisual(value);
 if(value.kind==='space')return lessonVisual(value);
 if(value.kind==='scene'){
  // Reject scenes where the only job of shapes is to contain text and connect the labels.
  const items=list(value.items);
  const boxes=items.filter(item=>item?.type==='rect'&&item.w>=45&&item.h>=20);
  const words=items.filter(item=>item?.type==='text');
  const boxOnly=boxes.length>=2&&items.every(item=>['rect','text','line','arrow'].includes(item?.type))&&
   boxes.filter(box=>words.some(word=>word.x>box.x&&word.x<box.x+box.w&&word.y>box.y&&word.y<box.y+box.h)).length>=2;
  return boxOnly?null:lessonVisual(value);
 }
 const base={t:'view',kind:value.kind,title:label(value.title,120),alt:label(value.alt,320)};
 if(value.kind==='photo'){
  const query=lessonImageQuery(value.query);
  return query.length>=2?{...base,query}:null;
 }
 if(value.kind==='chart'){
  const series=points=>list(points).slice(0,36).filter(p=>Array.isArray(p)&&p.length===2&&p.every(n=>Number.isFinite(n)&&Math.abs(n)<=1e12));
  const usable=points=>new Set(points.map(p=>p[0])).size>=2;
  const scenarios=list(value.scenarios).slice(0,6).map(s=>({label:label(s?.label,55),points:series(s?.points)})).filter(s=>usable(s.points));
  const points=series(value.points);
  if(!scenarios.length&&!usable(points))return null;
  return {...base,xLabel:label(value.xLabel,65),yLabel:label(value.yLabel,65),note:label(value.note,220),
   ...(scenarios.length?{scenarios,parameter:label(value.parameter,60)}:{points})};
 }
 if(!['draw','steps'].includes(value.kind))return null;
 const svg=typeof value.svg==='string'?value.svg.trim():'';
 if(!/^<svg\b/i.test(svg)||svg.length>65536||!/<(?:path|rect|circle|ellipse|line|polygon|polyline|text)\b/i.test(svg))return null;
 if(value.kind==='draw')return {...base,svg};
 const steps=list(value.steps).slice(0,12).map(step=>({md:text(step?.md,2000),say:text(step?.say,500)})).filter(step=>step.md||step.say);
 return steps.length>=2?{...base,svg,steps}:null;
}
export function withholdsVisual(action,question=''){
 return action==='hint'||String(question).split(/[，。！？；,;!?\n]/).some(clause=>
  /(?:别|不要|先不|暂不|暂时不).{0,12}(?:给|报|说|告诉|揭晓|展示).{0,12}(?:答案|结果|结论|概率|解法|解答|数值)/.test(clause)
  || /(?:给|来|请|先).{0,8}(?:提示|线索)/.test(clause)&&!/(?:不要|别|不必|无需|不用).{0,8}(?:提示|线索)/.test(clause));
}
export function interactiveBlock(value) {
 const html=typeof value?.html==='string'?value.html.trim():'';
 if(!html||html.length>120000||!/<(?:html|body|button|input|canvas|svg|select)\b/i.test(html))return null;
 return {t:'view',kind:'html',title:String(value.title||'互动演示').slice(0,120),
  alt:String(value.alt||'操作页面中的控件，观察变化。').slice(0,400),html};
}
// For common teaching demos, only the parameters are generated by the model.
// The same sandboxed HTML renderer and offline export handle the result.
export function quickDemo(value) {
 const kind=value?.preset;
 if(!['wave','oscillator','slope','quadratic'].includes(kind))return null;
 const title=String(value.title||'互动演示').slice(0,100);
 const alt=String(value.alt||'调节滑块，观察曲线与参数变化。').slice(0,240);
 const initial=Number.isFinite(value.value)?Math.min(3,Math.max(.1,value.value)):1;
 const html=`<div style="max-width:680px;margin:auto;color:#1f2937"><canvas width="640" height="300" style="width:100%;height:auto"></canvas><div style="display:flex;gap:12px;flex-wrap:wrap;align-items:center"><label id="label">参数 <input id="param" type="range" min="0.1" max="3" step="0.05" value="1"></label><output id="value">1</output><button id="play">播放</button><button id="reset">重置</button></div><script>
 const kind=${JSON.stringify(kind)},canvas=document.querySelector('canvas'),ctx=canvas.getContext('2d'),p=document.querySelector('#param'),out=document.querySelector('#value'),play=document.querySelector('#play');
 const initial=${initial};p.value=initial;let phase=0,running=false,raf=0;
 const names={wave:'相位差 / rad',oscillator:'角频率 / rad·s⁻¹',slope:'割线间距 Δx',quadratic:'二次项系数'};
 document.querySelector('#label').firstChild.textContent=names[kind]+' ';
 const X=x=>320+x*48,Y=y=>150-y*45;
 function line(points,color){ctx.strokeStyle=color;ctx.lineWidth=2;ctx.beginPath();points.forEach(([x,y],i)=>i?ctx.lineTo(X(x),Y(y)):ctx.moveTo(X(x),Y(y)));ctx.stroke();}
 function curve(fn,color){line(Array.from({length:241},(_,i)=>{const x=-6+i*.05;return [x,fn(x)];}),color);}
 function dot(x,y,color){ctx.fillStyle=color;ctx.beginPath();ctx.arc(X(x),Y(y),5,0,Math.PI*2);ctx.fill();}
 function draw(){const a=Number(p.value);out.value=a.toFixed(2);ctx.clearRect(0,0,640,300);ctx.strokeStyle='#e8edf3';ctx.lineWidth=1;for(let x=-6;x<=6;x++){ctx.beginPath();ctx.moveTo(X(x),10);ctx.lineTo(X(x),290);ctx.stroke();}for(let y=-3;y<=3;y++){ctx.beginPath();ctx.moveTo(12,Y(y));ctx.lineTo(628,Y(y));ctx.stroke();}line([[-6,0],[6,0]],'#94a3b8');line([[0,-3],[0,3]],'#94a3b8');ctx.font='13px system-ui';ctx.fillStyle='#475569';ctx.fillText('x',620,145);ctx.fillText('y',326,18);
 if(kind==='wave'){curve(x=>Math.sin(x-phase),'#2f6fd0');curve(x=>Math.sin(x-phase+a),'#e07b1a');curve(x=>Math.sin(x-phase)+Math.sin(x-phase+a),'#2f9e62');ctx.fillText('蓝：波1   橙：波2   绿：叠加',16,22);}
 if(kind==='oscillator'){curve(x=>Math.cos(a*x-phase),'#2f9e62');dot(0,Math.cos(phase),'#e07b1a');ctx.fillText('位移 cos(ωt)；横轴时间，橙点为当前相位',16,22);}
 if(kind==='quadratic'){curve(x=>a*x*x/4,'#2f9e62');ctx.fillText('y = a x² / 4',16,22);}
 if(kind==='slope'){const f=x=>x*x/4;curve(f,'#2f9e62');const x1=1,x2=1+a,m=(f(x2)-f(x1))/a;line([[-4,f(x1)+m*(-5)],[5,f(x1)+m*4]],'#e07b1a');dot(x1,f(x1),'#2f9e62');dot(x2,f(x2),'#e07b1a');ctx.fillText('割线斜率 = '+m.toFixed(3)+'，切线斜率 = 0.5',16,22);}
 }
 function tick(){phase+=.04;draw();if(running)raf=requestAnimationFrame(tick);}
 p.oninput=draw;play.hidden=!['wave','oscillator'].includes(kind);play.onclick=()=>{running=!running;play.textContent=running?'暂停':'播放';if(running)tick();else cancelAnimationFrame(raf);};document.querySelector('#reset').onclick=()=>{running=false;cancelAnimationFrame(raf);play.textContent='播放';p.value=initial;phase=0;draw();};draw();
 </script></div>`;
 return {t:'view',kind:'html',title,alt,html,compact:true};
}
export function wantsInteractive(question='') {
 return /互动|交互|可(?:以)?点击|滑块|拖动|动画|仿真|模拟器/.test(question)
  &&!/(?:只看|只要|只输出|只展示).{0,12}(?:源码|代码)|(?:不要|无需)运行/.test(question);
}
export function visualsDisabled(action,question=''){
 const text=String(question).trim();
 return withholdsVisual(action,text)
  ||/(?:不要|不用|无需|别|不必)\s*(?:配图|画图|加图|做动画|生成动画|可视化)(?:$|[，。！？；,.!?;\s])/.test(text)
  ||/(?:只要|只用|只输出)\s*(?:纯)?(?:文字|文本|源码|代码)/.test(text);
}
export function requestedVisualKind(question=''){
 const text=String(question);
 if(withholdsVisual('',text)||/^(?:请|帮我)?\s*(?:翻译|润色|校对|抄写|改写)/.test(text)
   ||/(?:不要|不用|无需|别|不必).{0,6}(?:照片|图|动画|演示|交互|互动)/.test(text)
   ||/(?:只看|只要|只输出|只展示).{0,12}(?:源码|代码|文字|文本)|(?:不要|无需)运行/.test(text))return '';
 if(/动画|动起来|动态演示/.test(text))return 'animation';
 if(wantsInteractive(text))return 'interactive';
 if(/照片|实拍|实物图|网图|(?:真实|实物|网上|网络).{0,4}(?:图像|图片|图)/.test(text))return 'photo';
 if(/(?:画|绘|生成|配|做|给|用|展示).{0,10}(?:图|几何|坐标系)|示意图|思维图/.test(text))return 'drawing';
 return '';
}
export function matchesVisualKind(block,kind){
 if(block?.t!=='view')return false;
 if(kind==='photo')return block.kind==='photo';
 if(kind==='drawing')return ['draw','steps','chart'].includes(block.kind)||block.spatial===true;
 if(kind==='animation')return block.kind==='html'&&/(?:requestAnimationFrame|setInterval|setTimeout|\.animate\(|@keyframes|<animate\b)/i.test(block.html);
 if(kind==='interactive')return block.kind==='html'&&/\b(?:on(?:input|change|click|pointerdown|keydown|mousedown|touchstart)|addEventListener)\b/i.test(block.html);
 return true;
}
export function recoverInteractiveBlocks(blocks,question) {
 if(!Array.isArray(blocks)||!wantsInteractive(question)||blocks.some(b=>b?.kind==='html'))return blocks;
 let found=false;
 return blocks.flatMap(block=>{
  if(found||block?.t!=='text'||typeof block.md!=='string')return [block];
  const match=/```html[^\n]*\n([\s\S]*?)```/i.exec(block.md);
  const page=match&&interactiveBlock({html:match[1]});
  if(!page||!matchesVisualKind(page,requestedVisualKind(question)))return [block];
  found=true;const before=block.md.slice(0,match.index).trim(),after=block.md.slice(match.index+match[0].length).trim();
  return [...(before?[{...block,md:before}]:[]),page,...(after?[{...block,md:after}]:[])];
 });
}

// Add explicitly labelled, independent examples only to conceptual overviews.
export function illustrateSubspaces(qa,blocks){
 if(!Array.isArray(blocks)||!qa?.q||qa.thread||qa.interrupted||qa.generating||qa.reading||
    visualsDisabled(qa.guideAction,qa.q)||!/四(?:大|个)(?:基本)?子空间|four fundamental subspaces/i.test(qa.q)||
    /简短|简述|简答|一句|不要|不用|无需|不画|纯文本|仅|只|求解|计算|[0-9]|[=＝]/.test(qa.q))return blocks;
 const count=blocks.filter(b=>b.t==='view'||b.t==='visual-slot').length;
 if(count>=2)return blocks;
 const body=blocks.filter(b=>b.t==='text').map(b=>b.md).join('\n');
 if(!['行空间','列空间','零空间','左零空间'].every(term=>body.includes(term)))return blocks;
 const result=[...blocks];
 if(!count){
  const index=result.findIndex(b=>b.t==='text'&&/正交|垂直/.test(b.md));
  if(index>=0){
   const original=result[index];
   const boundary=original.md.indexOf('\n\n',original.md.search(/正交|垂直/));
   const plane=lessonVisual({kind:'normalPlane',normal:[1,2,3],subspaces:true,title:'几何示例 · 行空间由 (1, 2, 3) 张成，零空间是与它垂直的平面'});
   const head=original.md.slice(0,boundary);
   if(boundary>0&&!/~~~|```/.test(head)&&head.split('$$').length%2===1){
    result.splice(index,1,{...original,md:head},plane,{t:'text',md:original.md.slice(boundary+2)});
   }else result.splice(index+1,0,plane);
  }
 }
 if(!result.some(b=>b.paired||b.kind==='html'&&!b.spatial)){
  result.push(lessonVisual({kind:'rankOne',matrix:[[2,0],[0,0]],r:2.3,n:.9,
   title:'换一个二维例子 · A = diag(2, 0)',alt:'拖动第二个滑块，比较输入与输出。'}));
 }
 return result;
}

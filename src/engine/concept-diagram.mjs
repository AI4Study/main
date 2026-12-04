const list = value => Array.isArray(value) ? value : [];
const valueText = (value, limit) => typeof value === 'string' || Number.isFinite(value) ? Array.from(String(value).replace(/\s+/g,' ').trim()).slice(0,limit).join('') : '';
const escape = value => String(value).replace(/[&<>"]/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'})[char]);
const accent = '#467064';
const solid = '#263c32';
const round = n => Math.round(n*10)/10;

function wrap(value,width) {
  const chars=Array.from(value);
  if(chars.length<=width)return [value];
  return [chars.slice(0,width).join(''),chars.slice(width,width*2).join('')+(chars.length>width*2?'…':'')];
}
function svgText(value,x,y,{width=15,size=18,bold=false,color=solid}={}) {
  return wrap(value,width).map((line,index)=>'<text x="'+x+'" y="'+(y+index*(size+3))+'" text-anchor="middle" fill="'+color+'" font-size="'+size+'"'+(bold?' font-weight="700"':'')+'>'+escape(line)+'</text>').join('');
}
function picture(title,alt,width,height,shapes,frames) {
  return {
    t:'view',kind:'steps',title,alt,steps:frames,
    svg:'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+width+' '+height+'"><title>'+escape(title)+'</title><desc>'+escape(alt)+'</desc>'+shapes+'</svg>',
  };
}
function pointOnBox(node,dx,dy) {
  const distance=Math.min(72/Math.max(.01,Math.abs(dx)),24/Math.max(.01,Math.abs(dy)));
  return [node.x+distance*dx,node.y+distance*dy];
}
function drawArrow(from,to,label,prominent=false,bidirectional=false) {
  const dx=to.x-from.x,dy=to.y-from.y;
  const unit=Math.hypot(dx,dy);
  const [ux,uy]=[dx/unit,dy/unit];
  const shift=bidirectional?10:0;
  const [ax,ay]=pointOnBox(from,dx,dy),[bx,by]=pointOnBox(to,-dx,-dy);
  const start=[ax-uy*shift,ay+ux*shift],end=[bx-uy*shift,by+ux*shift];
  const textX=(start[0]+end[0])/2,textY=(start[1]+end[1])/2;
  const base=[end[0]-ux*11,end[1]-uy*11];
  const wing1=[base[0]-uy*5,base[1]+ux*5],wing2=[base[0]+uy*5,base[1]-ux*5];
  const coord=(point)=>point.map(round).join(',');
  const tone=prominent?'#376958':'#778a7d';
  const pillWidth=Math.min(126,Array.from(label).length*15+12);
  return '<line x1="'+round(start[0])+'" y1="'+round(start[1])+'" x2="'+round(base[0])+'" y2="'+round(base[1])+'" stroke="'+tone+'" stroke-width="'+(prominent?3:2)+'"/>' +
    '<polygon points="'+[end,wing1,wing2].map(coord).join(' ')+'" fill="'+tone+'"/>'+
    '<rect x="'+round(textX-pillWidth/2)+'" y="'+round(textY-11)+'" width="'+pillWidth+'" height="22" rx="7" fill="#fafbf7" stroke="'+tone+'" stroke-opacity=".4"/>'+
    svgText(label,round(textX),round(textY+5),{width:8,size:13,bold:true});
}

const locations = {
  2:[[120,133],[480,133]],
  3:[[110,95],[490,95],[300,257]],
  4:[[105,86],[495,86],[105,249],[495,249]],
  5:[[105,70],[495,70],[300,154],[105,260],[495,260]],
  6:[[85,71],[300,71],[515,71],[85,255],[300,255],[515,255]],
};
function connectionPicture(spec,title,alt) {
  const nodes=[];
  const byId=new Map();
  for(const node of list(spec.nodes).slice(0,8)){
    const id=valueText(node?.id,24), label=valueText(node?.label,32),detail=valueText(node?.detail,360);
    if(!/^[a-zA-Z][\w-]*$/.test(id)||!label||byId.has(id))continue;
    const entry={id,label,detail};
    nodes.push(entry);byId.set(id,entry);
    if(nodes.length===6)break;
  }
  if(nodes.length<2)return null;
  const links=[];
  for(const edge of list(spec.links).slice(0,16)){
    const from=byId.get(edge?.from),to=byId.get(edge?.to),label=valueText(edge?.label,8);
    if(!from||!to||from===to||!label||/^(关系|关联|连接|相关)$/.test(label)||links.some(link=>link.from===from&&link.to===to))continue;
    links.push({from,to,label});
    if(links.length===8)break;
  }
  if(!links.length)return null;
  const connected=nodes.filter(node=>links.some(link=>link.from===node||link.to===node));
  connected.forEach((node,index)=>{[node.x,node.y]=locations[connected.length][index];node.step=index+2;});
  const frames=[{md:alt,label:'查看关系'}];
  const example=valueText(spec.example,180);
  for(const node of connected){
    const relations=links.filter(link=>link.from===node||link.to===node);
    const statements=relations.map(({from,to,label})=>from.label+' → '+label+' → '+to.label).join('；');
    frames.push({md:[node.detail,statements,example && node.step===2?example:''].filter(Boolean).join('\n\n'),label:node.label});
  }
  const arrows=links.map(edge=>{
    const {from,to,label}=edge;
    const reverse=links.some(other=>other.from===to&&other.to===from);
    const overview='<g data-step="1-1">'+drawArrow(from,to,label,false,reverse)+'</g>';
    return overview+[from,to].map(node=>'<g data-step="'+node.step+'-'+node.step+'">'+drawArrow(from,to,label,true,reverse)+'</g>').join('');
  }).join('');
  const blocks=connected.map(node=> {
    const {x,y,step,label}=node;
    const rows=wrap(label,8);
    return '<g data-visual-step="'+step+'"><title>'+escape(label)+'</title>'+
      '<rect x="'+(x-72)+'" y="'+(y-24)+'" width="144" height="48" rx="11" fill="#edf1eb" stroke="'+accent+'" stroke-width="1.4"/>'+
      '<rect data-step="'+step+'-'+step+'" x="'+(x-72)+'" y="'+(y-24)+'" width="144" height="48" rx="11" fill="#d8e6db" stroke="#467064" stroke-width="2.5"/>'+
      svgText(label,x,y+(rows.length===1?6:-4),{width:8,size:16,bold:true})+'</g>';
  }).join('');
  return picture(title,alt,600,connected.length===2?265:310,arrows+blocks,frames);
}

function comparisonPicture(spec,title,alt) {
  const columns=list(spec.columns).slice(0,3).map(label=>valueText(label,22)).filter(Boolean);
  if(columns.length<2 || new Set(columns).size!==columns.length)return null;
  const rows=list(spec.rows).slice(0,7).map(row=>({
    label:valueText(row?.label,24),
    values:list(row?.values).map(value=>valueText(value,30)),
    insight:valueText(row?.insight,350),
  })).filter(row=>row.label && row.values.length===columns.length && row.values.every(Boolean));
  if(!rows.length)return null;
  const width=600,column=(width-24)/(columns.length+1),rowHeight=53,height=60+rows.length*rowHeight;
  const xAt=i=>12+i*column,centerAt=i=>xAt(i)+column/2;
  const body=['对比维度',...columns].map((label,i)=>
    '<rect x="'+xAt(i)+'" y="6" width="'+(column-2)+'" height="44" rx="7" fill="#dee9de"/>'+
    svgText(label,centerAt(i),26,{width:9,size:16,bold:true})
  ).join('');
  const frames=[{md:alt,label:'对照总览'}];
  const contrasts=rows.map((row,index)=>{
    const y=55+index*rowHeight,step=index+2;
    frames.push({label:row.label,md:row.insight || row.label+'：'+columns.map((label,i)=>label+' — '+row.values[i]).join('；')});
    return '<g data-visual-step="'+step+'"><title>'+escape(row.label)+'</title>'+
      [row.label,...row.values].map((label,i)=>'<rect x="'+xAt(i)+'" y="'+y+'" width="'+(column-2)+'" height="49" rx="6" fill="'+(i===0?'#ebf0e8':'#f5f7f1')+'"/>'+
        svgText(label,centerAt(i),y+22,{width:8,size:15,bold:i===0})).join('')+
      '<rect data-step="'+step+'-'+step+'" x="12" y="'+y+'" width="'+(width-24)+'" height="49" rx="6" fill="none" stroke="#467064" stroke-width="2"/>'+
      '</g>';
  }).join('');
  return picture(title,alt,width,height,body+contrasts,frames);
}

export function conceptDiagram(spec) {
  if(spec?.t!=='visual')return null;
  const title=valueText(spec.title,100) || (spec.kind==='compare'?'条件对照':'概念关系');
  const alt=valueText(spec.alt,330) || title;
  if(spec.kind==='compare' && Array.isArray(spec.columns))return comparisonPicture(spec,title,alt);
  if(['flow','relation','graph'].includes(spec.kind) && Array.isArray(spec.nodes))return connectionPicture(spec,title,alt);
  return null;
}

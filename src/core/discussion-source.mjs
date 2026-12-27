const arr=value=>Array.isArray(value)?value:[];
export function discussionFrame(d,role,sourceMessage){
 if(!sourceMessage||sourceMessage==='s-'+role)return d;
 return arr(d?.rounds).find(round=>sourceMessage==='r-'+round.id+'-'+role)||null;
}
export function discussionVoice(d,role,quote='',sourceMessage=''){
 const frames=(sourceMessage?[discussionFrame(d,role,sourceMessage)]:[d,...arr(d?.rounds)]).filter(Boolean);
 const voices=role==='moderator'?frames.filter(frame=>frame.map).map(frame=>({id:'moderator',name:'主持人',claim:[frame.map.recap,...['consensus','conflict','premise','evidence','terms','open'].flatMap(key=>arr(frame.map[key]).map(point=>point.point))].filter(Boolean).join('\n\n'),evidence:[]})):frames.flatMap(frame=>arr(frame.statements)).filter(s=>s.id===role&&!s.absent);
 return voices.find(s=>quote&&[s.claim,...arr(s.evidence),s.scope].some(value=>String(value||'').includes(quote)))||voices[0]||null;
}

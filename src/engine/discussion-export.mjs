import {createHash} from 'node:crypto';
import {exportBlocks,htmlExport,markdownExport} from './export.mjs';
import {zipFiles} from './zip.mjs';
import {discussionVoice} from '../core/discussion-source.mjs';
const arr=v=>Array.isArray(v)?v:[],id=v=>'d'+createHash('sha256').update(String(v)).digest('hex').slice(0,20);
const voiceText=s=>[s.claim,...arr(s.premises).map(t=>'前提：'+t),...arr(s.evidence).map(t=>'依据：'+t),s.scope?'适用条件：'+s.scope:'',s.uncertainty?'不确定性：'+s.uncertainty:''].filter(Boolean).join('\n\n');
export function discussionSnapshot(d,sessions=[]){
 const qas=[],pages=[{id:'',title:'讨论主线'}],sourceIds=new Map(),sources=[];
 const add=(key,q,blocks,extra={})=>{const qa={id:id(key),q,blocks:exportBlocks({blocks}),...extra};qas.push(qa);return qa;};
 const frame=(value,key)=>{
  if(key!=='first')add(key+'question',value.question||'继续探讨',[{t:'text',md:value.question||''}]);
  for(const s of arr(value.statements).filter(s=>!s.absent)){
   const qa=add(key+s.id,s.name||s.id,[{t:'text',md:voiceText(s)}]);sources.push({role:s.id,text:voiceText(s),id:qa.id});if(!sourceIds.has(s.id))sourceIds.set(s.id,qa.id);
  }
  if(value.map){const s=discussionVoice({...value,rounds:[]},'moderator');if(s?.claim){const qa=add(key+'moderator','主持人',[{t:'text',md:s.claim}]);sources.push({role:'moderator',text:s.claim,id:qa.id});if(!sourceIds.has('moderator'))sourceIds.set('moderator',qa.id);}}
 };
 frame(d,'first');arr(d.rounds).forEach((r,i)=>frame(r,'round'+i));
 arr(d.followups).filter(f=>f.text&&!arr(d.rounds).some(round=>round.id===f.roundId&&arr(round.statements).some(s=>s.id===f.role&&!s.absent)))
  .forEach((f,i)=>add('follow'+i,f.question||'追问',[{t:'text',md:f.text}]));
 const kept=sessions.filter(s=>s.retention==='kept'&&arr(s.turns).length);
 for(const s of kept){
  const thread=id('side'+s.id),source=sources.find(item=>item.role===s.role&&s.text&&item.text.includes(s.text))?.id||sourceIds.get(s.role),title=String(s.text||'侧边追问').slice(0,80);
  pages.push({id:thread,title,parent:'',retention:'kept',anchor:{qa:source||'',text:s.text||''}});
  arr(s.turns).forEach((turn,i)=>add(s.id+i,turn.question,turn.blocks,{thread,retention:'kept',anchor:{qa:source||'',text:s.text||''}}));
 }
 const groups=pages.map(page=>({id:id('page'+page.id),title:page.title,page,items:qas.filter(q=>(q.thread||'')===page.id).map(q=>({id:q.id,q:q.q,blocks:q.blocks,offline:true,...(q.anchor?{provenance:{label:'侧边追问来源',source:q.anchor.qa,quote:q.anchor.text}}:{})}))}));
 return {topic:{schema:2,slug:'discussion-'+id(d.id),title:d.question||'分枝讨论',guided:true},qas,pages,groups,discussions:[]};
}
export function discussionDownload(d,sessions,format){
 const snapshot=discussionSnapshot(d,sessions),stem=String(d.question||'分枝讨论').replace(/[\\/:*?"<>|\u0000-\u001f]/g,'').slice(0,45)||'分枝讨论';
 if(format==='html')return {name:stem+'.html',data:htmlExport(snapshot),mime:'text/html; charset=utf-8'};
 if(format==='md')return {name:stem+'-Markdown.zip',data:markdownExport(snapshot),mime:'application/zip'};
 if(format!=='zip')throw Error('请选择有效的导出格式');
 const files=[{name:'topic.json',data:Buffer.from(JSON.stringify(snapshot.topic,null,2))},{name:'index.html',data:Buffer.from(htmlExport(snapshot))},{name:'迁移说明.txt',data:Buffer.from('双击 index.html 即可阅读。需要继续学习时，可在一问生枝中导入本文件夹。只包含讨论正文及已保留的侧边追问，不包含未保留对话、API密钥或设置。')}];
 for(const qa of snapshot.qas)files.push({name:'data/qa/'+qa.id+'.json',data:Buffer.from(JSON.stringify(qa,null,2))});
 return {name:stem+'-学习项目.zip',data:zipFiles(files),mime:'application/zip'};
}

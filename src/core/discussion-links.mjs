import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {discussionRevision as contentRevision} from './workflow-state.mjs';
import {FileStore} from './files.mjs';
import {writeJsonAtomic as write} from './json-storage.mjs';
const ID=/^[A-Za-z0-9_-]{1,80}$/,SLUG=/^[a-z0-9][a-z0-9-]*$/;
const arr=x=>Array.isArray(x)?x:[];
const read=f=>{try{return JSON.parse(fs.readFileSync(f,'utf8'));}catch{return null;}};
const hash=(s,length=24)=>createHash('sha256').update(s).digest('hex').slice(0,length);
const fail=(message,status=400)=>Object.assign(new Error(message),{status});
function integrationSources(d,store,slug,warnings=[]) {
 return arr(d.sources).map(source=>{
  const snapshot=structuredClone(source);
  if(source.type==='material'||!source.scope)return snapshot;
  try{store.copy({scope:source.scope,id:source.id,units:arr(source.units).map(u=>u.index),vision:arr(source.images).length>0},slug);snapshot.scope=slug;}
  catch{warnings.push('附件「'+source.name+'」未能复制；已保存的引用快照仍可核对。');}
  return snapshot;
 });
}
export function discussionLinks(root,slug){
 const result=[];let names=[];try{names=fs.readdirSync(path.join(root,'discussions'));}catch{return [];}
 for(const name of names){
  if(!/^[\w-]+\.json$/.test(name))continue;
  const d=read(path.join(root,'discussions',name));if(!d)continue;
  const common={id:d.id||name.slice(0,-5),question:d.question,mode:d.mode,status:d.status||'completed',at:d.createdAt};
  if(d.origin?.slug===slug)result.push({...common,qa:d.origin.qa||'',thread:d.origin.thread||'',relation:'origin'});
  for(const link of arr(d.integrations))if(link.slug===slug&&!result.some(x=>x.id===common.id&&x.qa===link.qa))result.push({...common,qa:link.qa,thread:link.thread||'',relation:link.kind});
 }
 return result.sort((a,b)=>String(a.at).localeCompare(String(b.at)));
}
export const discussionRevision=(root,slug)=>hash(JSON.stringify(discussionLinks(root,slug)));
function branchText(d,role){
 const present=arr(d.statements).filter(s=>!s.absent&&(!role||s.id===role));
 if(!present.length)throw fail('还没有可用于继续学习的发言');
 const parts=['这条学习分支来自一场 AI 模拟视角讨论，原发言和材料不是已核实的事实。','讨论题目：'+d.question];
 if(d.material)parts.push('讨论材料：\n'+String(d.material).slice(0,5000));
 for(const s of present)parts.push('【'+s.name+'】\n主张：'+s.claim+'\n前提：'+arr(s.premises).join('；')+'\n依据：'+arr(s.evidence).join('；')+'\n范围：'+(s.scope||'')+'\n不确定：'+(s.uncertainty||''));
 if(d.map&&!role)for(const [key,label] of [['consensus','共识'],['conflict','冲突'],['premise','前提分歧'],['evidence','依据分歧'],['terms','术语分歧'],['open','未决问题']]){const points=arr(d.map[key]).map(x=>x.point);if(points.length)parts.push('【主持人整理 · '+label+'】'+points.join('；'));}
 if(d.summary&&!role)parts.push('【已生成的讨论摘要】\n'+d.summary);
 for(const f of arr(d.followups).filter(f=>!role||f.role===role).slice(-8))parts.push('【讨论追问】'+f.question+'\n'+f.text);
 return parts.join('\n\n').slice(0,18000);
}
// One synchronous read/merge/write transaction per integration. Deterministic IDs
// make repeated clicks and retries safe without requiring another model request.
export function integrateDiscussion(root,input,{learner='从零学习，用准确术语和大白话解释。',temporary=false,store=new FileStore(root)}={}){
 const id=String(input.id||'');if(!ID.test(id))throw fail('讨论编号无效');
 const file=path.join(root,'discussions',id+'.json'),d=read(file);if(!d)throw fail('找不到这场讨论',404);
 if(['running','queued'].includes(d.status))throw fail('请等当前讨论完成或停止后再归入项目',409);
 const kind=input.kind||'summary',role=String(input.role||'');if(!['summary','branch'].includes(kind))throw fail('保存方式无效');
 if(kind==='summary'&&((d.summaryRevision&&d.summaryRevision!==contentRevision(d))||(!d.summaryRevision&&arr(d.followups).length)))throw fail('讨论有新的追问，请重写并预览摘要后再接收',409);
 if(kind==='summary'&&!d.summary)throw fail('请先生成讨论摘要');
 if(role&&!arr(d.statements).some(s=>s.id===role&&!s.absent))throw fail('找不到所选视角');
 const text=kind==='summary'?d.summary:branchText(d,role);
 const title=(String(input.title||d.question||'从讨论继续学习').trim()||'从讨论继续学习').slice(0,80);
 const slug=input.newProject===true?(temporary?'tempchat-'+hash(id+'|'+title,32):'discussion-'+hash(id+'|'+title)):String(input.slug||d.origin?.slug||'');
 if(!SLUG.test(slug))throw fail('请选择已有项目，或选择新建学习项目');
 const dir=path.join(root,slug),topicFile=path.join(dir,'topic.json');let topic=read(topicFile);
 if(!topic&&input.newProject!==true)throw fail('目标学习项目已不存在',404);
 let thread=String(input.thread??(slug===d.origin?.slug?d.origin.thread||'':''));
 if(thread&&!ID.test(thread))throw fail('目标页面编号无效');
 if(thread&&!fs.existsSync(path.join(dir,'data','qa')))thread='';
 if(thread){const found=fs.readdirSync(path.join(dir,'data','qa')).some(n=>n.endsWith('.json')&&read(path.join(dir,'data','qa',n))?.thread===thread);if(!found)thread='';}
 const key=[slug,kind,role,kind==='summary'?thread:''].join('|');
 const previous=arr(d.integrations).find(x=>x.key===key)||(kind==='summary'&&d.accepted?.slug===slug&&(d.accepted.thread||'')===thread?{...d.accepted,kind}:null);
 if(previous?.qa&&fs.existsSync(path.join(dir,'data','qa',previous.qa+'.json'))){
  const existingFile=path.join(dir,'data','qa',previous.qa+'.json'),qa=read(existingFile);
  if(kind==='summary'&&qa&&qa.blocks?.[0]?.md!==text){
   qa.summaryHistory=arr(qa.summaryHistory).concat([{at:qa.updatedAt||qa.at,blocks:qa.blocks,sources:qa.sources}]);qa.blocks=[{t:'text',md:text}];qa.sources=integrationSources(d,store,slug);qa.updatedAt=new Date().toISOString();qa.knowledge='model-unverified';write(existingFile,qa);
   return {...previous,updated:true,project:topic?.title||previous.project||slug};
  }
  return {...previous,project:topic?.title||previous.project||slug,reused:true};
 }
 const at=new Date().toISOString(),qaId='d-'+hash(id+'|'+key);
 let created=false;
 try{
  if(!topic){topic={schema:2,slug,...(temporary?{temporary:true}:{}),title,scope:'围绕「'+d.question+'」继续学习',learner,order:'concrete',createdAt:at,brief:'',sources:[],starters:[],discussionSource:id};write(topicFile,topic);created=true;}
  if(kind==='branch')thread=qaId;
  const sameSource=slug===d.origin?.slug;
  const origin={discussionId:id,quote:role?arr(d.statements).find(s=>s.id===role)?.claim||d.question:d.question,role,sourceQa:sameSource?d.origin.qa||'':'',sourceThread:sameSource?d.origin.thread||'':'',project:slug};
  const qa={id:qaId,at,q:(kind==='summary'?'多视角探讨：':'从讨论继续学习：')+String(d.question).slice(0,100),...(thread?{thread}:{}),kind:kind==='summary'?'summary':'discussion',origin,retention:'kept',blocks:[{t:'text',md:text}]};
  const warnings=[];qa.sources=integrationSources(d,store,slug,warnings);qa.knowledge='model-unverified';
  write(path.join(dir,'data','qa',qaId+'.json'),qa);
  const link={key,kind,role,slug,qa:qaId,thread,project:topic.title,at,warnings};
  d.integrations=arr(d.integrations).filter(x=>x.key!==key).concat(link);
  if(kind==='summary'&&(!d.accepted||sameSource))d.accepted=link;
  write(file,d);return link;
 }catch(e){if(created)fs.rmSync(dir,{recursive:true,force:true});throw e;}
}

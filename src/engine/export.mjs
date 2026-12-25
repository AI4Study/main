// All export formats share this retained snapshot. Never copy raw QA folders.
import fs from 'node:fs';
import {FileStore} from '../core/files.mjs';
import {asMap,crossNarrator} from './perspectives.mjs';
import path from 'node:path';
import {standaloneHTML,stripUnsafeSVG} from './standalone.mjs';
import {readTree,zipFiles} from './zip.mjs';
import {recoverInteractiveBlocks,retiredLearningVisual} from '../core/interactive-blocks.mjs';
const arr=x=>Array.isArray(x)?x:[],text=x=>typeof x==='string'?x:'',read=f=>{try{return JSON.parse(fs.readFileSync(f,'utf8'));}catch{return null;}};
const id=(prefix,value)=>prefix+'-'+Buffer.from(String(value)).toString('hex');
const mdEsc=s=>String(s??'').replace(/[\\`*_[\]<>]/g,'\\$&').replace(/\s+/g,' ');
export function exportBlocks(qa){
 const blocks=arr(qa.blocks).flatMap(block=>block?.t==='visual-slot'?(block.preview?[block.preview]:[]):[block]);
 return arr(recoverInteractiveBlocks(blocks,qa.q)).filter(b=>b&&typeof b==='object'&&!retiredLearningVisual(b)).map(({inlineTask,...b})=>{
  if(b.t==='view'&&['draw','steps'].includes(b.kind))return {...b,svg:stripUnsafeSVG(b.svg),...(b.kind==='steps'?{steps:arr(b.steps).map(s=>({...s,svg:stripUnsafeSVG(s?.svg)}))}:{})};
  return b;
 });
}
function embedSourcePreviews(sources, store) {
  for (const source of arr(sources)) for (const preview of arr(source.previews)) {
    try {
      const asset = store.asset(source.scope, source.id, preview.name);
      const format = preview.name.endsWith('.png') ? 'png' : 'jpeg';
      preview.dataURL = 'data:image/'+format+';base64,'+fs.readFileSync(asset.file).toString('base64');
    } catch { /* 旧记录找不到原图时，仍可保留来源文字。 */ }
  }
}
export async function attachLessonImages(records,lookup){
 const images=new Map();
 const groups=records.flatMap(record=>[record,...arr(record.extra)]);
 const queries=[...new Set(groups.flatMap(record=>arr(record?.blocks).filter(b=>b?.kind==='photo').map(b=>b.query)))].slice(0,12);
 for(let start=0;start<queries.length;start+=6){
  await Promise.all(queries.slice(start,start+6).map(async query=>{images.set(query,await lookup(query));}));
 }
 const blocks=record=>arr(record?.blocks).map(block=>block?.kind==='photo'?{...block,image:images.get(block.query)||null}:block);
 return records.map(record=>({...record,blocks:blocks(record),
  ...(Array.isArray(record.extra)?{extra:record.extra.map(extra=>({...extra,blocks:blocks(extra)}))}:{})}));
}

export function answerHTML(qa, root) {
  const question = String(qa.q || '').trim().toWellFormed();
  const heading = question.replace(/\s+/g, ' ');
  const shortHeading = Array.from(heading).slice(0,48).join('');
  const title = shortHeading ? shortHeading+(shortHeading!==heading?'…':'') : '学习页';
  const filename = shortHeading.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '').trim();
  const item = offlineAnswer(qa,new FileStore(root),question===title?'':question);
  return {
    name: (filename ? filename+' - ' : '')+'学习页.html',
    html: standaloneHTML({title,groups:[{items:[item]}]}),
  };
}

function offlineAnswer(qa,store,question=qa.q) {
  const extra = arr(qa.extra).flatMap(item => arr(item?.blocks));
  const blocks = exportBlocks({...qa,blocks:[...arr(qa.blocks),...extra]});
  const sources = structuredClone(arr(qa.sources));
  embedSourcePreviews(sources,store);
  return {id:id('q',qa.id),q:question,blocks,sources,knowledge:qa.knowledge,offline:true};
}

export function selectedAnswersHTML(qas,topic,root,name='',demo=null) {
  const title = String(name || topic?.title || '离线学习页').trim().slice(0,100) || '离线学习页';
  const store = new FileStore(root);
  const selected = new Set(qas.map(qa => qa.id));
  const items = qas.map(qa => {
    const item = offlineAnswer(qa,store);
    const sourceId = qa.guideFigure?.qa || qa.anchor?.qa || qa.retell?.qa || qa.origin?.sourceQa;
    if (sourceId && sourceId !== qa.id && selected.has(sourceId)) {
      item.provenance = {
        label:'从所选问答继续',
        source:id('q',sourceId),
        quote:qa.anchor?.text || qa.origin?.quote || '',
        ...(Number.isInteger(qa.guideFigure?.block) ? {figure:qa.guideFigure.block+1} : {}),
        ...(Number.isInteger(qa.guideFigure?.step) ? {step:qa.guideFigure.step} : {}),
      };
    }
    return item;
  });
  const filename = title.replace(/[\\/:*?"<>|\u0000-\u001f]/g,'').trim().replace(/[. ]+$/g,'') || '学习';
  const groups=[{items}];
  if(demo)groups.push({id:'study-demo',title:'分步演示',items:[{blocks:[demo],offline:true}]});
  return {name:filename+' - 学习页.html',html:standaloneHTML({title,groups})};
}

export function retainedAnswers(pages,qas){
 const temporary=new Set(pages.filter(p=>p.retention==='temporary').map(p=>p.id));
 let changed=true;while(changed){changed=false;for(const p of pages)if(p.id&&temporary.has(p.parent)&&!temporary.has(p.id)){temporary.add(p.id);changed=true;}}
 return qas.filter(q=>q.retention!=='temporary'&&!temporary.has(q.thread||''));
}

export function exportSnapshot(dir,root,pages,qas){
 const topic=read(path.join(dir,'topic.json'))||{},slug=path.basename(dir);
 qas=retainedAnswers(pages,qas);
 const ids=new Set(qas.map(q=>q.id)),threads=new Set(qas.map(q=>q.thread||'')),refs=new Set(qas.map(q=>q.origin?.discussionId).filter(Boolean));
 const discussions=[];let names=[];try{names=fs.readdirSync(path.join(root,'discussions'));}catch{}
 for(const name of names){
  if(!/^[A-Za-z0-9_-]{1,80}\.json$/.test(name))continue;
  const d=read(path.join(root,'discussions',name));if(!d)continue;
  const sourceKept=d.origin?.slug===slug&&(d.origin.qa?ids.has(d.origin.qa):threads.has(d.origin.thread||''));
  const integrations=arr(d.integrations).filter(l=>l.slug===slug&&ids.has(l.qa));
  if(!sourceKept&&!refs.has(d.id||name.slice(0,-5))&&!integrations.length)continue;
  // Whitelist persisted discussion content; no task inputs or other project links.
  const copy={};for(const k of ['id','question','mode','interaction','material','statements','map','note','status','createdAt','followups','summary','summaryRevision','summaryPromptRevision','updatedAt','sources'])if(d[k]!==undefined)copy[k]=d[k];
  if(copy.map)copy.map=asMap(copy.map,(copy.statements||[]).filter(s=>!s.absent).map(s=>s.id),copy.statements);
  copy.id = name.slice(0,-5);copy.integrations=integrations;
  if(sourceKept){copy.origin=d.origin;if(d.sourceContext)copy.sourceContext=d.sourceContext;copy.materialIds=d.materialIds;}
  if(d.accepted?.slug===slug&&ids.has(d.accepted.qa))copy.accepted=d.accepted;
  discussions.push(copy);
 }
 const sourceStore=new FileStore(root);
 for (const q of [...qas,...discussions]) embedSourcePreviews(q.sources, sourceStore);
 const byId=new Map(qas.map(q=>[q.id,q]));
 const groups=pages.filter(p=>threads.has(p.id)).map(p=>({
  id:id('p',p.id||'main'),title:p.id?p.title:'主线',page:p,
  items:qas.filter(q=>(q.thread||'')===p.id).map(q=>{
   const d=discussions.find(d=>d.id===q.origin?.discussionId),origin=q.origin||{},a=q.anchor||{};
   const sourceId=a.qa||q.retell?.qa||origin.sourceQa||origin.qa||d?.origin?.qa||q.near;
   const source=byId.get(sourceId),figure=a.figure??origin.figure??d?.origin?.figure,step=a.step??origin.step??d?.origin?.step;
   const provenance=(source||a.text||origin.quote||d)?{source:source?id('q',source.id):'',quote:a.text||origin.quote||'',figure:Number.isInteger(figure)?figure+1:null,step:Number.isInteger(step)?step:null,discussion:d?id('d',d.id):'',discussionTitle:d?.question||'',label:q.retell?'复述来源':q.kind==='summary'?'讨论摘要来源':q.kind==='learning-summary'?'学习分支结论来源':'分叉来源'}:null;
   return {id:id('q',q.id),qaId:q.id,q:q.q,blocks:exportBlocks(q),sources:q.sources||[],knowledge:q.knowledge,lesson:q.lesson,offline:true,provenance};
  })
 }));
 // Order branches immediately after their parent, regardless of creation time.
 const ordered=[],visited=new Set();function visit(g){if(visited.has(g.id))return;visited.add(g.id);ordered.push(g);for(const c of groups)if(c.page.id&&c.page.parent===g.page.id)visit(c);}
 for(const g of groups.filter(g=>!g.page.id))visit(g);for(const g of groups)visit(g);
 return {topic,slug,qas,pages,groups:ordered,discussions};
}
function discussionGroups(snapshot){return snapshot.discussions.map(d=>({id:id('d',d.id),title:'讨论记录：'+d.question,items:[{id:id('ds',d.id),q:'',sources:d.sources||[],offline:true,blocks:[{t:'text',md:[
 '状态：'+({completed:'已完成',running:'进行中',failed:'失败，保留已有内容',interrupted:'已中断',stopped:'已停止'}[d.status]||'已保存')+'。',
 ...arr(d.statements).filter(s=>s&&typeof s==='object').map(s=>s.id===crossNarrator.id?s.claim:'### '+s.name+'\n\n'+(s.absent?'此视角未完成。':s.claim+'\n\n前提：'+arr(s.premises).join('；')+'\n\n依据：'+arr(s.evidence).join('；')+'\n\n范围：'+text(s.scope)+'\n\n不确定：'+text(s.uncertainty))),
 ...(['cross','levels'].includes(d.mode)&&d.map?.recap?['### 主持人总结\n\n'+d.map.recap]:[]),
 ...['consensus','conflict','premise','evidence','terms','open'].flatMap(k=>arr(d.map?.[k]).map(x=>'- '+x.point)),
 ...(d.summary?['### 讨论摘要\n\n'+d.summary]:[]),...arr(d.followups).filter(f=>f&&typeof f==='object').map(f=>'### 追问：'+f.question+'\n\n'+text(f.text))
 ].join('\n\n')}],provenance:d.origin?.qa&&snapshot.qas.some(q=>q.id===d.origin.qa)?{label:'讨论发起位置',source:id('q',d.origin.qa),quote:d.origin.quote||''}:null}]}));}
export function exportGroups(snapshot,structure='outline'){
 return [...snapshot.groups.map(g=>({id:g.id,title:g.title,items:g.items.map(it=>({...it,q:structure==='outline'?it.q:''}))})),...discussionGroups(snapshot)];
}
export function htmlExport(snapshot,structure='outline'){
 return standaloneHTML({title:snapshot.topic.title||'学习讲义',subtitle:snapshot.topic.scope||'',groups:exportGroups(snapshot,structure)});
}
function originMarkdown(o){if(!o)return '';return '> '+o.label+(o.source?'：[回到原问答](#'+o.source+')':'')+(o.figure?' · 图 '+o.figure:'')+(o.step?' · 第 '+o.step+' 步':'')+(o.quote?'\n> 原文选段：'+mdEsc(o.quote):'')+(o.discussion?'\n> [查看对应讨论记录](#'+o.discussion+')':'')+'\n';}
export function markdownExport(snapshot,structure='outline'){
 const groups=exportGroups(snapshot,structure),figs=[],lines=['# '+snapshot.topic.title,'',snapshot.topic.scope||'','','## 目录',''];let n=0;
 for(const g of groups)lines.push('- ['+mdEsc(g.title)+'](#'+g.id+')');
 for(const g of groups){lines.push('','<a id="'+g.id+'"></a>','## '+g.title,'');for(const it of g.items){
  lines.push('<a id="'+it.id+'"></a>',...(it.q?['### '+it.q,'']:[]),originMarkdown(it.provenance));
  for(const b of it.blocks){
   if(b.t==='text'||b.t==='fold'){lines.push(b.title?'#### '+b.title:'',text(b.md),'');continue;}
   if(b.t!=='view')continue;
   if(b.kind==='html'){
    const fname='figures/interactive'+(++n)+'.html';
    figs.push({name:fname,data:Buffer.from(standaloneHTML({title:b.title||'互动演示',groups:[{items:[{blocks:[b]}]}]}))});
    lines.push('[打开互动演示：'+mdEsc(b.title||'互动网页')+']('+fname+')','');continue;
   }
   const figure=(svg,title)=>{if(!svg){lines.push('> 图解未能显示：'+mdEsc(title||b.title||b.alt||'图数据缺失或格式无效'),'');return;}const fname='figures/f'+(++n)+'.svg';figs.push({name:fname,data:Buffer.from('<?xml version="1.0" encoding="UTF-8"?>\n'+svg)});lines.push('!['+mdEsc(title||b.alt||b.title||'图')+']('+fname+')','');};
   if(b.kind==='steps'){
    if(b.svg)figure(b.svg,b.title);else if(!arr(b.steps).length)figure('',b.title);
    arr(b.steps).forEach((s,i)=>{lines.push((i+1)+'. '+text(s.md||s.say));if(!b.svg)figure(s.svg,'第 '+(i+1)+' 步');});
   }else if(b.kind==='draw')figure(b.svg,b.title);else lines.push('> 图解以文字数据保留：'+mdEsc(b.title||b.alt||b.kind),'```json',JSON.stringify(b,null,2),'```','');
  }
 }}
 return zipFiles([{name:'讲义.md',data:Buffer.from(lines.join('\n').trim()+'\n')},...figs]);
}
export function projectFiles(dir,snapshot){
 const allowed=new Set(['topic.json','files','materials','media','source','reading-state.json']);
 const out=readTree(dir,new Set(['discussions','data'])).filter(f=>allowed.has(f.name.split('/')[0]));
 for(const q of snapshot.qas)if(/^[A-Za-z0-9_-]{1,80}$/.test(q.id))out.push({name:'data/qa/'+q.id+'.json',data:Buffer.from(JSON.stringify(q,(key,value)=>key==='dataURL'?undefined:value,2))});
 for(const d of snapshot.discussions)out.push({name:'discussions/'+d.id+'.json',data:Buffer.from(JSON.stringify(d,(key,value)=>key==='dataURL'?undefined:value,2))});
 out.push({name:'index.html',data:Buffer.from(htmlExport(snapshot))},{name:'迁移说明.txt',data:Buffer.from('双击 index.html 即可离线阅读讲义、翻图、查看分叉来源和讨论记录，无需安装软件。\n继续提问：在一问生枝中导入这个包含 topic.json 的文件夹。\n仅导出已保留的学习内容，临时对话不带；模型密钥和本机设置不带。\n')});
 return out;
}

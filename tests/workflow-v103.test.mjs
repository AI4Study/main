import test from 'node:test';import assert from 'node:assert/strict';
import {isPlanPrompt,planReply,planResponse} from './plan-helper.mjs';
import fs from 'node:fs/promises';import path from 'node:path';import os from 'node:os';import vm from 'node:vm';
import {startLearningEngine} from '../src/engine/serve.mjs';import {projectMemory,branchInput,saveBranchDraft,acceptBranchDraft,discussionHistory,discussionRevision} from '../src/core/workflow-state.mjs';import {asMap,summaryPrompt} from '../src/engine/perspectives.mjs';
const stmt=(id)=>({id,name:id,claim:'共用的前提是线性条件。'+id,premises:['小信号前提'],evidence:['实验材料'],scope:'线性范围',uncertainty:'需要核实'});
test('10–24 learning/discussion continuity, explicit materials, previews and history',async t=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'yiwen-workflow-')),dir=path.join(root,'sample'),requests=[];
 const write=async(p,x)=>{const f=path.join(root,p);await fs.mkdir(path.dirname(f),{recursive:true});await fs.writeFile(f,JSON.stringify(x));};
 const qa=(id,extra={})=>write('sample/data/qa/'+id+'.json',{id,at:'2026-12-03T00:00:00Z',q:'问题 '+id,blocks:[{t:'text',md:'完整回答 '+id}],...extra});
 await write('sample/topic.json',{slug:'sample',title:'连续学习',brief:'项目背景'});await qa('source',{q:'FULL-SOURCE-QUESTION',blocks:[{t:'text',md:'FULL-SOURCE-ANSWER：这个近似需要小信号条件。'}]});
 await write('sample/materials/yes.json',{id:'yes',title:'选中材料',text:'SELECTED-PASSAGE\n\n第二段原文'});await write('sample/materials/no.json',{id:'no',title:'取消材料',text:'DESELECTED-SECRET'});
 await qa('branch1',{thread:'branch',retention:'kept',anchor:{qa:'source',text:'这个近似'},blocks:[{t:'text',md:'EARLY-BRANCH-CONCLUSION'}]});await qa('branch2',{thread:'branch',q:'后续问题',blocks:[{t:'text',md:'LATER-BRANCH-CONCLUSION'}]});
 const provider={config:()=>({baseUrl:'https://fake.test/v1',model:'fake',apiKey:'synthetic',protocol:'chat'})};let followCount=0;
 const engine=await startLearningEngine({root,port:0,provider,fetcher:async(_u,o)=>{const p=JSON.parse(o.body).messages[1].content;if(isPlanPrompt(p))return new Response(JSON.stringify({choices:[{message:{content:planReply()}}]}));requests.push(p);let text=p.includes('你只扮演')?JSON.stringify({claim:'共用的前提是线性条件。',premises:['小信号前提'],evidence:['资料'],scope:'范围',uncertainty:'待核实'}):p.includes('你是整理者')&&p.includes('JSON 对象')?JSON.stringify({agreement:true,consensus:[{point:'至少两个视角同意',ids:['humanities','science']}]}):p.includes('你继续扮演')?'FOLLOWUP-ANSWER-'+(++followCount):p.includes('整理这条学习分支')?'PREVIEW-CONCLUSION-EARLY-AND-LATER':p.includes('你是整理者')?'DISCUSSION-SUMMARY-WITH-FOLLOWUPS-'+requests.length:'{"t":"text","md":"MODEL-ANSWER【资料:M-yes-1】"}';return new Response(JSON.stringify({choices:[{message:{content:text}}]}));}});
 t.after(async()=>{await engine.close();await fs.rm(root,{recursive:true,force:true});});
 const get=p=>fetch(engine.origin+p),post=(p,b)=>fetch(engine.origin+p,{method:'POST',headers:{Origin:engine.origin,'Content-Type':'application/json'},body:JSON.stringify(b)});let discussion;
 await t.test('10,21,22 draft is inert and discussion freezes full source QA plus only selected materials',async()=>{
  const before=requests.length,draft=await(await post('/api/discussion-draft',{question:'从物理学和数学看这个近似为什么成立',mode:'levels',origin:{slug:'sample',qa:'source',quote:'这个近似',figure:1,step:2},materialIds:['yes'],files:[]})).json();assert.equal(requests.length,before);const stored=await(await get('/api/discussion-draft?id='+draft.id)).json();assert.deepEqual(stored.materialIds,['yes']);
  const html=await(await get('/discuss/?draft='+draft.id+'&start=1')).text();for(const m of html.matchAll(/<script>([\s\S]*?)<\/script>/g))new vm.Script(m[1]);assert.equal(requests.length,before);assert.ok(!html.includes("setTimeout(() => $('go').click()"));
  const rows=(await(await post('/api/discuss',{...stored,material:'首轮补充材料'})).text()).trim().split('\n').map(JSON.parse);assert.ok(rows.some(x=>x.done),JSON.stringify(rows));discussion=rows.find(x=>x.done).id;
  const rolePrompts=requests.filter(p=>p.includes('你只扮演'));assert.equal(rolePrompts.length,2);for(const p of rolePrompts){assert.match(p,/FULL-SOURCE-QUESTION/);assert.match(p,/FULL-SOURCE-ANSWER/);assert.match(p,/SELECTED-PASSAGE/);assert.match(p,/首轮补充材料/);assert.ok(!p.includes('DESELECTED-SECRET'));}
  const d=await(await get('/api/discussions/'+discussion)).json();assert.equal(d.sourceContext.qa,'source');assert.equal(d.origin.figure,1);assert.equal(d.sources[0].units[0].text,'SELECTED-PASSAGE');
 });
 await t.test('19 next question uses authoritative same-role history and revised summary uses new followups',async()=>{
  assert.equal((await post('/api/followup',{id:discussion,role:'discipline-physics',question:'SCIENCE-FIRST'})).status,200);
  await post('/api/followup',{id:discussion,role:'discipline-mathematics',question:'OTHER-ROLE-ONLY'});
  await post('/api/followup',{id:discussion,role:'discipline-physics',question:'SCIENCE-SECOND'});const p=requests.at(-1);assert.match(p,/SCIENCE-FIRST/);assert.match(p,/FOLLOWUP-ANSWER-1/);assert.ok(!p.includes('OTHER-ROLE-ONLY'));
  await post('/api/discuss/summary',{id:discussion,regenerate:true});assert.match(requests.at(-1),/SCIENCE-SECOND/);assert.match(requests.at(-1),/FOLLOWUP-ANSWER-3/);
  const accepted=await(await post('/api/discuss/integrate',{id:discussion,kind:'summary',slug:'sample'})).json();
  await post('/api/followup',{id:discussion,role:'discipline-physics',question:'AFTER-SUMMARY'});assert.equal((await post('/api/discuss/integrate',{id:discussion,kind:'summary',slug:'sample'})).status,409);
  const revised=await(await post('/api/discuss/summary',{id:discussion})).json();assert.match(requests.at(-1),/AFTER-SUMMARY/);const updated=await(await post('/api/discuss/integrate',{id:discussion,kind:'summary',slug:'sample'})).json();assert.equal(updated.qa,accepted.qa);assert.equal(updated.updated,true);assert.equal(JSON.parse(await fs.readFile(path.join(dir,'data/qa',updated.qa+'.json'))).blocks[0].md,revised.text);
 });
 await t.test('11 branch summary previews all rounds and only writes a main-line card when accepted',async()=>{
  const count=(await fs.readdir(path.join(dir,'data/qa'))).length;const draft=await(await post('/api/branch/summary',{slug:'sample',thread:'branch'})).json();assert.ok(draft.draftId);assert.match(requests.at(-1),/EARLY-BRANCH-CONCLUSION/);assert.match(requests.at(-1),/LATER-BRANCH-CONCLUSION/);assert.equal((await fs.readdir(path.join(dir,'data/qa'))).length,count);
  const a=await(await post('/api/branch/accept',{slug:'sample',draftId:draft.draftId,text:'用户核对后的结论'})).json(),b=await(await post('/api/branch/accept',{slug:'sample',draftId:draft.draftId})).json();assert.equal(a.qa,b.qa);const card=JSON.parse(await fs.readFile(path.join(dir,'data/qa',a.qa+'.json')));assert.equal(card.kind,'learning-summary');assert.equal(card.origin.sourceQa,'source');assert.equal(card.origin.branchThread,'branch');assert.equal(card.blocks[0].md,'用户核对后的结论');assert.ok(!card.thread);
 });
 await t.test('11 stale branch draft is rejected after a new answer',async()=>{
  const input=branchInput(root,'sample','branch'),draft=saveBranchDraft(root,input,'旧结论');await qa('branch3',{thread:'branch'});assert.throws(()=>acceptBranchDraft(root,{slug:'sample',draftId:draft.id}),/已变化/);
 });
 await t.test('13 every accepted result survives recent turns and more than eight branches share memory fairly',async()=>{
  for(let i=0;i<12;i++)await qa('kept-'+i,{thread:'kept-'+i,retention:'kept',anchor:{qa:'source',text:'概念 '+i},blocks:[{t:'text',md:'BRANCH-MEMORY-'+i}]});
  await qa('old-summary',{kind:'summary',blocks:[{t:'text',md:'PINNED-DISCUSSION-RESULT'}]});for(let i=0;i<7;i++)await qa('later-'+i);
  const memory=projectMemory(dir);assert.equal(memory.entries.filter(e=>e.type==='branch').length,12);for(let i=0;i<12;i++)assert.ok(memory.text.includes('BRANCH-MEMORY-'+i));assert.match(memory.text,/PINNED-DISCUSSION-RESULT/);assert.match(memory.text,/用户核对后的结论/);
  await(await post('/sample/api/ask',{turns:[{role:'user',content:'继续学习'}],qa:{id:'now',q:'继续学习'},materialIds:[]})).text();assert.match(requests.at(-1),/PINNED-DISCUSSION-RESULT/);assert.ok(!requests.at(-1).includes('DESELECTED-SECRET'));
 });
 await t.test('23 numbered references preserve exact transmitted paragraphs and model verification status',async()=>{
  await(await post('/sample/api/ask',{turns:[{role:'user',content:'查资料'}],qa:{id:'cited',q:'查资料'},materialIds:['yes']})).text();const q=JSON.parse(await fs.readFile(path.join(dir,'data/qa/cited.json')));assert.equal(q.sources[0].units[0].key,'M-yes-1');assert.equal(q.sources[0].units[0].text,'SELECTED-PASSAGE');assert.equal(q.knowledge,'model-unverified');assert.match(requests.at(-1),/模型知识·未独立核验/);
 });
 await t.test('24 old discussions remain searchable and paginate; followup activity returns them to recent records',async()=>{
  for(let i=0;i<30;i++)await write('discussions/history-'+i+'.json',{id:'history-'+i,question:'历史记录 '+i,createdAt:'2025-01-'+String(i+1).padStart(2,'0')+'T00:00:00Z',statements:[stmt('science')]});
  const first=await(await get('/api/discussions?limit=10')).json();assert.equal(first.discussions.length,10);assert.ok(first.total>=31);const last=await(await get('/api/discussions?limit=10&page='+first.pages)).json();assert.ok(last.discussions.some(d=>d.id==='history-0'));
  const search=await(await get('/api/discussions?q='+encodeURIComponent('历史记录 0'))).json();assert.equal(search.discussions[0].id,'history-0');await post('/api/followup',{id:'history-0',role:'science',question:'重新继续旧讨论'});assert.equal((await(await get('/api/discussions?limit=10')).json()).discussions[0].id,'history-0');
 });
 await t.test('migration keeps complete source QA and selected material snapshots for later followups',async()=>{
  const {unzipSync}=await import('fflate'),{importProject}=await import('../src/core/project-import.mjs');const z=unzipSync(new Uint8Array(await(await get('/api/project/zip?slug=sample')).arrayBuffer())),unpacked=path.join(root,'unpacked');
  for(const [name,bytes] of Object.entries(z)){const file=path.join(unpacked,name);await fs.mkdir(path.dirname(file),{recursive:true});await fs.writeFile(file,bytes);}
  const imported=await importProject(path.join(unpacked,'sample'),root),names=await fs.readdir(path.join(root,imported.slug,'discussions'));let moved;
  for(const name of names){const d=JSON.parse(await fs.readFile(path.join(root,imported.slug,'discussions',name)));if(d.question==='从物理学和数学看这个近似为什么成立')moved=d;}
  assert.ok(moved?.sourceContext);assert.match(moved.sourceContext.answer,/FULL-SOURCE-ANSWER/);await post('/api/followup',{id:moved.id,role:'discipline-physics',question:'换电脑后接着问'});assert.match(requests.at(-1),/FULL-SOURCE-ANSWER/);assert.match(requests.at(-1),/SELECTED-PASSAGE/);assert.ok(!requests.at(-1).includes('DESELECTED-SECRET'));
 });
 await t.test('12 learning and discussion scripts compile with source locations, summaries and original placement',async()=>{
  for(const u of ['/sample/','/learn/','/discuss/'+discussion+'/']){const html=await(await get(u)).text();assert.ok(!html.includes('__SOURCES_SCRIPT__'));for(const m of html.matchAll(/<script>([\s\S]*?)<\/script>/g))new vm.Script(m[1]);}
 });
});
test('20 moderator references must match original wording and consensus needs two distinct roles',()=>{
 const statements=[stmt('science'),stmt('humanities')],refs=statements.map(s=>({role:s.id,field:'premises',index:0,quote:'小信号前提'}));
 const result=asMap({agreement:true,consensus:[{point:'有效共识',refs},{point:'单方观点',refs:refs.slice(0,1)},{point:'伪造引文',refs:[{...refs[0],quote:'不存在的话'}]}]},statements.map(s=>s.id),statements);assert.equal(result.consensus.length,1);assert.equal(result.consensus[0].refs[0].field,'premises');assert.equal(result.open[0].point,'单一视角观点（不构成共识）：单方观点');assert.equal(result.consensus[0].ids.length,2);
 const d={statements,followups:[{role:'science',question:'Q',text:'NEW-ANSWER'}]};assert.match(summaryPrompt(d),/NEW-ANSWER/);const rev=discussionRevision(d);d.followups.push({text:'更新'});assert.notEqual(discussionRevision(d),rev);
});
test('12 quick learning keeps the exact discussion role and quote on its retained branch',async()=>{
 const {carryQuick}=await import('../src/core/quick-session.mjs');const root=await fs.mkdtemp(path.join(os.tmpdir(),'yiwen-quick-origin-'));
 try{await fs.mkdir(path.join(root,'sample/data/qa'),{recursive:true});await fs.mkdir(path.join(root,'discussions'));await fs.writeFile(path.join(root,'sample/topic.json'),JSON.stringify({slug:'sample',title:'项目'}));await fs.writeFile(path.join(root,'discussions/d.json'),JSON.stringify({id:'d',statements:[stmt('science')],origin:{slug:'sample',qa:'q1'}}));
 const x=carryQuick(root,{slug:'sample',mode:'branch',transferId:'transfer-one',discussionId:'d',role:'science',quote:'共用的前提是线性条件。',turns:[{question:'讲懂这个',blocks:[{t:'text',md:'解释'}]}]});const q=JSON.parse(await fs.readFile(path.join(root,'sample/data/qa',x.qa+'.json')));assert.equal(q.origin.discussionId,'d');assert.equal(q.origin.role,'science');assert.equal(q.origin.quote,'共用的前提是线性条件。');
 }finally{await fs.rm(root,{recursive:true,force:true});}
});
test('web compatibility provider preserves legacy settings and blank keys without leaking secrets',async()=>{
 const {WebProvider}=await import('../src/core/web-provider.mjs');const root=await fs.mkdtemp(path.join(os.tmpdir(),'yiwen-web-provider-'));
 try{await fs.writeFile(path.join(root,'settings.json'),JSON.stringify({baseUrl:'https://fake.test/v1',model:'fake',apiKey:'synthetic-web-key'}));const p=new WebProvider(root);assert.equal(p.config().apiKey,'synthetic-web-key');assert.ok(!JSON.stringify(p.public()).includes('synthetic-web-key'));p.save({apiKey:'',model:'changed'});assert.equal(p.config().apiKey,'synthetic-web-key');assert.throws(()=>p.save({baseUrl:'http://remote.test'}),/HTTPS/);p.save({clearKey:true});assert.equal(p.public().keySet,false);
 }finally{await fs.rm(root,{recursive:true,force:true});}
});

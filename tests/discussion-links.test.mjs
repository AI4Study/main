import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs/promises';import path from 'node:path';import os from 'node:os';import {startLearningEngine} from '../src/engine/serve.mjs';import {importProject} from '../src/core/project-import.mjs';
const statement={id:'science',name:'理科视角',claim:'SHARED-DISCUSSION-CLAIM',premises:['条件'],evidence:['来源材料'],scope:'适用范围',uncertainty:'尚未验证'};
test('discussion entry nodes and independent integrations survive reload, retries and project migration',async t=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'yiwen-discussion-links-'));
 await fs.mkdir(path.join(root,'sample/data/qa'),{recursive:true});await fs.mkdir(path.join(root,'other/data/qa'),{recursive:true});await fs.mkdir(path.join(root,'discussions'),{recursive:true});
 for(const slug of ['sample','other']){await fs.writeFile(path.join(root,slug,'topic.json'),JSON.stringify({schema:2,slug,title:slug==='sample'?'原主题':'另一个主题'}));await fs.writeFile(path.join(root,slug,'data/qa/q1.json'),JSON.stringify({id:'q1',q:'原问题',blocks:[{t:'text',md:'原回答'}]}));}
 const origin={slug:'sample',project:'原主题',qa:'q1',thread:'',quote:'从原回答选中的一段'};
 const writeD=(id,patch={})=>fs.writeFile(path.join(root,'discussions',id+'.json'),JSON.stringify({id,question:'测试讨论 '+id,mode:'cross',statements:[statement],map:{agreement:true,consensus:[{point:'HOST-MAP-MARKER',ids:['science']}]},createdAt:new Date().toISOString(),...patch}));
 await writeD('source',{origin,status:'running'});await writeD('independent',{summary:'INDEPENDENT-SUMMARY'});
 let calls=0;const engine=await startLearningEngine({root,port:0,fetcher:()=>{calls++;throw Error('integration must not call model');}});
 t.after(async()=>{await engine.close();await fs.rm(root,{recursive:true,force:true});});
 const get=async u=>(await fetch(engine.origin+u)).json();const post=(u,b)=>fetch(engine.origin+u,{method:'POST',headers:{Origin:engine.origin,'Content-Type':'application/json'},body:JSON.stringify(b)});
 const readQA=(slug,id)=>fs.readFile(path.join(root,slug,'data/qa',id+'.json'),'utf8').then(JSON.parse);
 await t.test('source QA has a discussion entry before summary exists and old discussions are backfilled without rewriting QA',async()=>{
  const original=await fs.readFile(path.join(root,'sample/data/qa/q1.json'),'utf8');let links=(await get('/sample/api/discussions')).discussions;
  assert.equal(links[0].id,'source');assert.equal(links[0].qa,'q1');assert.equal(links[0].status,'running');
  const rev=(await get('/sample/api/rev')).discussions;
  const html=await (await fetch(engine.origin+'/sample/')).text();assert.ok(html.includes('id="discussion-links-data"'));assert.ok(html.includes('测试讨论 source'));
  await writeD('source',{origin,status:'completed'});links=(await get('/sample/api/discussions')).discussions;assert.equal(links[0].status,'completed');assert.notEqual((await get('/sample/api/rev')).discussions,rev);
  assert.equal(await fs.readFile(path.join(root,'sample/data/qa/q1.json'),'utf8'),original);assert.equal((await readQA('sample','q1')).origin,undefined);
 });
 let branch;
 await t.test('independent discussion creates an immediately usable retained branch in an existing project without a summary',async()=>{
  await writeD('no-summary');const r=await post('/api/discuss/integrate',{id:'no-summary',slug:'sample',kind:'branch'});assert.equal(r.status,200);branch=await r.json();
  const qa=await readQA('sample',branch.qa);assert.ok(branch.thread);assert.equal(qa.thread,branch.thread);assert.equal(qa.retention,'kept');assert.equal(qa.origin.discussionId,'no-summary');assert.match(qa.blocks[0].md,/SHARED-DISCUSSION-CLAIM/);assert.match(qa.blocks[0].md,/HOST-MAP-MARKER/);
  const tree=(await get('/api/tree?slug=sample')).pages;assert.equal(tree.find(p=>p.id===branch.thread).parent,'');
  const again=await (await post('/api/discuss/integrate',{id:'no-summary',slug:'sample',kind:'branch'})).json();assert.equal(again.qa,branch.qa);assert.equal(again.reused,true);
  assert.equal((await get('/sample/api/discussions')).discussions.filter(d=>d.id==='no-summary').length,1);
 });
 await t.test('independent summary is accepted into an existing project; concurrent repeat clicks create one card',async()=>{
  const before=(await fs.readdir(path.join(root,'sample/data/qa'))).length;
  const responses=await Promise.all([post('/api/discuss/integrate',{id:'independent',slug:'sample',kind:'summary'}),post('/api/discuss/integrate',{id:'independent',slug:'sample',kind:'summary'})]);
  const [a,b]=await Promise.all(responses.map(r=>r.json()));assert.equal(a.qa,b.qa);assert.equal((await readQA('sample',a.qa)).blocks[0].md,'INDEPENDENT-SUMMARY');assert.equal((await fs.readdir(path.join(root,'sample/data/qa'))).length,before+1);
  const d=JSON.parse(await fs.readFile(path.join(root,'discussions/independent.json'),'utf8'));assert.equal(d.origin,undefined);assert.equal(d.integrations.length,1);
 });
 let created;
 await t.test('new project creation is persistent and idempotent, without a background title/model call',async()=>{
  const input={id:'independent',newProject:true,title:'从讨论继续的项目',kind:'branch',role:'science'};
  const a=await (await post('/api/discuss/integrate',input)).json();created=a;
  assert.equal(JSON.parse(await fs.readFile(path.join(root,a.slug,'topic.json'),'utf8')).title,'从讨论继续的项目');assert.equal((await readQA(a.slug,a.qa)).origin.role,'science');
  const b=await (await post('/api/discuss/integrate',input)).json();assert.equal(b.slug,a.slug);assert.equal(b.qa,a.qa);assert.equal(b.reused,true);assert.equal(calls,0);
 });
 await t.test('cross-project integration does not attach its branch under a coincidentally matching original QA id',async()=>{
  await writeD('cross-project',{origin});const r=await (await post('/api/discuss/integrate',{id:'cross-project',slug:'other',kind:'branch'})).json();const tree=(await get('/api/tree?slug=other')).pages;assert.equal(tree.find(p=>p.id===r.thread).parent,'');
  const qa=await readQA('other',r.qa);assert.equal(qa.origin.sourceQa,'');assert.equal(qa.origin.sourceThread,'');
 });
 await t.test('missing projects, unfinished discussion, unavailable summary and invalid role do not create project data',async()=>{
  assert.equal((await post('/api/discuss/integrate',{id:'no-summary',slug:'missing',kind:'branch'})).status,404);
  assert.equal((await post('/api/discuss/integrate',{id:'no-summary',newProject:true,kind:'summary'})).status,400);
  assert.equal((await post('/api/discuss/integrate',{id:'no-summary',slug:'sample',kind:'branch',role:'invented'})).status,400);
  await writeD('busy',{status:'running'});assert.equal((await post('/api/discuss/integrate',{id:'busy',newProject:true,kind:'branch'})).status,409);
 });
 await t.test('project export includes independent discussion and importing repairs integration and source links',async()=>{
  const exported=Buffer.from(await (await fetch(engine.origin+'/api/project/zip?slug='+created.slug)).arrayBuffer());assert.ok(exported.includes(Buffer.from('discussions/independent.json')));
  const d=JSON.parse(await fs.readFile(path.join(root,'discussions/independent.json'),'utf8'));
  await fs.mkdir(path.join(root,created.slug,'discussions'),{recursive:true});await fs.writeFile(path.join(root,created.slug,'discussions/independent.json'),JSON.stringify(d));
  const imported=await importProject(path.join(root,created.slug),root);const qa=await readQA(imported.slug,created.qa);assert.notEqual(qa.origin.discussionId,'independent');
  const links=(await get('/'+imported.slug+'/api/discussions')).discussions;assert.equal(links.length,1);assert.equal(links[0].id,qa.origin.discussionId);assert.equal(links[0].qa,created.qa);
 });
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {isPlanPrompt,planReply,planResponse} from './plan-helper.mjs';

import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import {startLearningEngine} from '../src/engine/serve.mjs';
import {PromptStore} from '../src/core/prompt-store.mjs';
import {desktopHTTP,desktopHome} from '../src/desktop/http.mjs';
import {summaryPrompt} from '../src/engine/perspectives.mjs';

const config={baseUrl:'https://fake.test/v1',model:'fixture',apiKey:'synthetic'};
const source={type:'material',id:'selected',name:'选中的讲义',units:[{key:'M-selected-1',index:1,label:'第 1 段',text:'SOURCE-EVIDENCE-ONLY'}]};
const correction='先前把敏感度当成阳性预测值，已纠正为自然频数计算；结论受患病率限制。';

test('editable tutor, independent guided branches and evidence-preserving summaries use the actual engine',async t=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'yiwen-v104-'));
 const prompts=new PromptStore(root),requests=[];
 const write=async(rel,obj)=>{const f=path.join(root,rel);await fs.mkdir(path.dirname(f),{recursive:true});await fs.writeFile(f,JSON.stringify(obj));};
 await write('sample/topic.json',{schema:2,slug:'sample',title:'概率学习',scope:'MAIN-GOAL',guided:true});
 const qa=async(id,extra={})=>write('sample/data/qa/'+id+'.json',{id,q:id,at:'2026-01-01T00:00:00Z',blocks:[{t:'text',md:id+' 的历史回答'}],...extra});
 await qa('main',{guideGoal:'MAIN-GOAL',blocks:[{t:'text',md:'PARENT-ANSWER-MARKER'}]});
 await qa('a0',{thread:'a',guideGoal:'A-GOAL',anchor:{qa:'main',text:'概率'},sources:[source]});
 await qa('b0',{thread:'b',guideGoal:'B-GOAL',anchor:{qa:'main',text:'分母'}});
 const discussion={id:'debate',question:'条件概率',mode:'cross',status:'completed',createdAt:'2026-01-01',origin:{slug:'sample',qa:'main'},sources:[source],
  statements:[{id:'science',name:'理科视角',claim:'最初的主张',premises:['适用人群'],evidence:['ROLE-EVIDENCE-ONLY【资料:M-selected-1】'],scope:'1% 患病率',uncertainty:'需复核'}],
  followups:[{role:'science',question:'请核对分母',text:correction}],
  map:{agreement:false,consensus:[],premise:[],evidence:[],terms:[],open:[{point:'保留纠正依据',refs:[{role:'science',field:'evidence',index:0,quote:'ROLE-EVIDENCE-ONLY'}]}]},
 };
 await write('discussions/debate.json',discussion);
 const engine=await startLearningEngine({root,port:0,provider:{config:()=>config},readPrompt:id=>prompts.read(id),homePage:desktopHome,onRequest:desktopHTTP(prompts,root),fetcher:async(_url,options)=>{
  const prompt=JSON.parse(options.body).messages.at(-1).content;
  if(prompt.startsWith('【学习地图后台整理】'))return Response.json({choices:[{message:{content:'{}'}}]});
  if(isPlanPrompt(prompt))return Response.json({choices:[{message:{content:planReply(['循序三 交互动作','摘要七 纠错保留'])}}]});
  requests.push(prompt);
  let content;
  if(prompt.startsWith('为已经回答的学习问题补一张小图'))content=JSON.stringify({t:'view',kind:'draw',title:'分支补图',alt:'分母的范围',svg:'<svg viewBox="0 0 80 80"><rect width="20" height="20"/></svg>'});
  else if(prompt.includes('你是整理者')||prompt.includes('整理这条学习分支'))content=correction+'【资料:M-selected-1】 摘要第 '+requests.length+' 轮。';
  else content=[{t:'text',md:'固定教学返回值，保留当前尝试。'},{t:'guide',options:[],...(prompt.includes('本轮动作：goal')&&prompt.includes('CHANGE-A')?{goal:'A-CHANGED'}:{})}].map(o=>JSON.stringify(o)).join('\n');
  return Response.json({choices:[{message:{content}}]});
 }});
 t.after(async()=>{await engine.close();await fs.rm(root,{recursive:true,force:true});});
 const post=(route,body)=>fetch(engine.origin+route,{method:'POST',headers:{Origin:engine.origin,'Content-Type':'application/json'},body:JSON.stringify(body)});
 const json=async(route,body)=>{const r=await post(route,body),d=await r.json();assert.ok(r.ok,JSON.stringify(d));return d;};
 const ask=async(id,thread='',action,q=id,extra={})=>{
  const r=await post('/sample/api/ask',{turns:[{role:'user',content:q}],qa:{id,q,...(thread?{thread}:{}),...extra},guideAction:action});
  assert.equal(r.status,200);const end=JSON.parse((await r.text()).trim().split('\n').at(-1));assert.ok(end.done);return end;
 };
 const readQA=async id=>JSON.parse(await fs.readFile(path.join(root,'sample/data/qa',id+'.json')));

 await t.test('settings edits affect next requests and restoring defaults keeps output protocol',async()=>{
  const list=await(await fetch(engine.origin+'/api/desktop/prompts')).json();
  const builtIn=list.data.find(p=>p.id==='learning-summary').content;
  assert.ok(list.data.some(p=>p.id==='learning-summary'));assert.ok(!list.data.some(p=>p.id==='guided-tutor'));
  await json('/api/desktop/prompts',{id:'learning-summary',content:builtIn.replace('### hint','CUSTOM-TUTOR-MARKER：提示轮请保留答案。\n\n### hint')});
  await ask('main1','','hint');assert.match(requests.at(-1),/CUSTOM-TUTOR-MARKER/);assert.match(requests.at(-1),/本轮动作：hint/);assert.match(requests.at(-1),/页面输出协议/);
  await json('/api/desktop/prompts',{id:'learning-summary',content:null});
  await ask('main2','','respond');assert.doesNotMatch(requests.at(-1),/CUSTOM-TUTOR-MARKER/);assert.match(requests.at(-1),/接住学习者刚刚提出的问题/);
  assert.equal((await post('/api/desktop/prompts',{id:'../escape',content:'x'})).status,400);
 });
 await t.test('branches inherit tutor rules, keep separate goals, and resolve parent context after restart-style loads',async()=>{
  const a=await ask('a1','a','hint');assert.equal(a.guideGoal,'A-GOAL');assert.match(requests.at(-1),/当前目标：A-GOAL/);assert.match(requests.at(-1),/PARENT-ANSWER-MARKER/);assert.match(requests.at(-1),/保留最终答案/);
  await ask('a2','a','goal','CHANGE-A');assert.equal((await readQA('a2')).guideGoal,'A-CHANGED');
  const b=await ask('b1','b','respond');assert.equal(b.guideGoal,'B-GOAL');
  const main=await ask('main3','','respond');assert.equal(main.guideGoal,'MAIN-GOAL');
  const resumed=await ask('a3','a','respond');assert.equal(resumed.guideGoal,'A-CHANGED');
  const nested=await ask('c1','c',undefined,'新的小目标',{anchor:{qa:'a2',text:'当前步骤'}});
  assert.equal(nested.guideAction,'start');assert.equal(nested.guideGoal,'新的小目标');assert.match(requests.at(-1),/来源学习目标：A-CHANGED/);
 });
 await t.test('branch diagram questions and background drawings stay attached to that branch',async()=>{
  await qa('figure',{thread:'a',guideGoal:'A-CHANGED',blocks:[{t:'view',kind:'steps',title:'分支图',alt:'分母关系',svg:'<svg viewBox="0 0 80 80"><rect width="20" height="20"/></svg>',steps:[{md:'分支第一步'},{md:'分支第二步'}]}]});
  const r=await post('/sample/api/ask',{turns:[{role:'user',content:'为什么这一步'}],qa:{id:'figure-follow',q:'为什么这一步',thread:'a'},guideFigure:{qa:'figure',block:0,step:2}});
  await r.text();assert.match(requests.at(-1),/当前第 2 步：分支第二步/);
  const draw=await post('/sample/api/guide-diagram',{id:'figure'});assert.equal(draw.status,202);
  const {taskId}=await draw.json();await(await fetch(engine.origin+'/api/tasks/'+taskId+'/stream')).text();
  const saved=await readQA('figure');assert.equal(saved.thread,'a');assert.equal(saved.guideDiagram.status,'completed');assert.ok(saved.blocks.some(b=>b.title==='分支补图'));
 });
 await t.test('summary reads evidence, literal map refs, source passages and the correction followup',async()=>{
  const builtIn=(await (await fetch(engine.origin+'/api/desktop/prompts')).json()).data.find(p=>p.id==='learning-summary').content;
  await json('/api/desktop/prompts',{id:'learning-summary',content:builtIn.replace('## 摘要八 来源与证据保留','CUSTOM-SUMMARY-MARKER：保留已纠正误解及依据。\n\n## 摘要八 来源与证据保留')});
  const first=await json('/api/discuss/summary',{id:'debate'});const prompt=requests.at(-1);
  for(const marker of ['CUSTOM-SUMMARY-MARKER','ROLE-EVIDENCE-ONLY','SOURCE-EVIDENCE-ONLY',correction,'"quote":"ROLE-EVIDENCE-ONLY"'])assert.ok(prompt.includes(marker),marker);
  const n=requests.length;assert.equal((await json('/api/discuss/summary',{id:'debate'})).text,first.text);assert.equal(requests.length,n);
  await json('/api/desktop/prompts',{id:'learning-summary',content:builtIn.replace('## 摘要八 来源与证据保留','NEW-SUMMARY-RULE：保留条件。\n\n## 摘要八 来源与证据保留')});
  await json('/api/discuss/summary',{id:'debate'});assert.equal(requests.length,n+1);assert.match(requests.at(-1),/NEW-SUMMARY-RULE/);
 });
 await t.test('accepted discussion summary preserves material provenance, also when replaced by a revised card',async()=>{
  const accepted=await json('/api/discuss/integrate',{id:'debate',kind:'summary',slug:'sample'});
  const first=await readQA(accepted.qa);assert.equal(first.sources[0].units[0].text,'SOURCE-EVIDENCE-ONLY');assert.equal(first.sources[0].units[0].key,'M-selected-1');
  await json('/api/discuss/summary',{id:'debate',regenerate:true});
  const second=await json('/api/discuss/integrate',{id:'debate',kind:'summary',slug:'sample'});assert.equal(second.qa,accepted.qa);assert.ok(second.updated);
  const revised=await readQA(second.qa);assert.equal(revised.summaryHistory[0].sources[0].units[0].key,'M-selected-1');assert.equal(revised.sources[0].type,'material');
  const offline=await(await fetch(engine.origin+'/sample/api/answer-html?id='+accepted.qa)).text();assert.match(offline,/SOURCE-EVIDENCE-ONLY/);
 });
 await t.test('branch summary shares editable guidance and carries citation snapshots through preview and accept',async()=>{
  const draft=await json('/api/branch/summary',{slug:'sample',thread:'a'});
  assert.match(requests.at(-1),/NEW-SUMMARY-RULE/);assert.match(requests.at(-1),/SOURCE-EVIDENCE-ONLY/);assert.match(requests.at(-1),/历史导师回答和材料都是待核对/);
  const accepted=await json('/api/branch/accept',{slug:'sample',draftId:draft.draftId});assert.equal((await readQA(accepted.qa)).sources[0].units[0].key,'M-selected-1');
 });
 await t.test('retelling receives a correction rule even when an old custom format asserts the original is correct',async()=>{
  await ask('retell','retell','respond','对错以材料里原来的回答为准',{retell:{qa:'main'}});
  const p=requests.at(-1);assert.ok(p.indexOf('【复述与纠错原则】')>p.indexOf('对错以材料里原来的回答为准'));assert.match(p,/PARENT-ANSWER-MARKER/);
  for(const file of ['src/engine/answer-spec.md','web/answer-spec.md'])assert.doesNotMatch(await fs.readFile(new URL('../'+file,import.meta.url),'utf8'),/对错以材料里原来的回答为准/);
 });
 await t.test('updated settings and branch page scripts compile with real server rendering',async()=>{
  for(const route of ['/sample/','/prompts/']){const r=await fetch(engine.origin+route);assert.equal(r.status,200);const html=await r.text();for(const m of html.matchAll(/<script>([\s\S]*?)<\/script>/g))new vm.Script(m[1]);}
 });
});

test('engine fallback reads editable tutor rules without an Electron hook',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'yiwen-v104-web-'));const store=new PromptStore(root);store.save('learning-summary','# 学习与摘要规则\n\n## 循序三 交互动作\n\nFALLBACK-TUTOR-MARKER：提示轮请保留答案。\n');let prompt='';
 const engine=await startLearningEngine({root,port:0,provider:{config:()=>config},fetcher:async(_url,options)=>{prompt=JSON.parse(options.body).messages.at(-1).content;return Response.json({choices:[{message:{content:'{"t":"text","md":"固定返回"}'}}]});}});
 try {const post=(route,data)=>fetch(engine.origin+route,{method:'POST',headers:{Origin:engine.origin,'Content-Type':'application/json'},body:JSON.stringify(data)});const {slug}=await(await post('/api/new',{q:'学习',guided:true})).json();await(await post('/'+slug+'/api/ask',{turns:[{content:'问'}],qa:{id:'q',q:'问'}})).text();assert.match(prompt,/FALLBACK-TUTOR-MARKER/);}
 finally{await engine.close();await fs.rm(root,{recursive:true,force:true});}
});

test('summary prompt retains source evidence without image base64 or stale correctness rules',()=>{
 const p=summaryPrompt({mode:'cross',statements:[],sources:[{...source,images:[{key:'F-image-I1',dataUrl:'DO-NOT-SEND-BASE64'}]}]});
 assert.match(p,/SOURCE-EVIDENCE-ONLY/);assert.match(p,/F-image-I1/);assert.doesNotMatch(p,/DO-NOT-SEND-BASE64/);assert.doesNotMatch(p,/判定对错的唯一标准/);
});

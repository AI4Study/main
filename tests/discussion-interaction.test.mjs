import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {startLearningEngine} from '../src/engine/serve.mjs';
import {MODES,rolesFor} from '../src/engine/perspectives.mjs';
const answer=text=>new Response(JSON.stringify({choices:[{message:{content:text}}]}),{headers:{'Content-Type':'application/json'}});
test('dialogue roles speak in turn and independent roles in parallel; only dialogue roles see earlier claims',async t=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'yiwen-interaction-'));let mode,active=0,maximum=0,roleIndex=0;const seen=[],peak={};
 const engine=await startLearningEngine({root,port:0,provider:{config:()=>({baseUrl:'https://fake.test/v1',model:'fake',apiKey:'synthetic'})},fetcher:async(_u,o)=>{
  const p=JSON.parse(o.body).messages.at(-1).content;
  seen.push(p);if(mode==='branches')assert.ok(!p.includes('【模型知识·未独立核验】'),'branch prompts must not request verification labels');
  if(p.startsWith('从以下理科课程')){
   assert.equal(mode,'levels');assert.match(p,/discipline-physics/);assert.doesNotMatch(p,/discipline-law/);
   return answer(JSON.stringify({disciplineIds:['discipline-physics','discipline-mathematics','discipline-law']}));
  }
  if(!p.includes('你只扮演')){assert.match(p,mode==='cross'?/互相不可见/:/后者看过前者/);if(mode==='cross'){assert.match(p,/recap/);assert.doesNotMatch(p,/落地视角/);return answer(JSON.stringify({recap:'主持人将文理两边合在一起。'}));}return answer('{}');}
  const name=p.match(/你只扮演「([^」]+)」/)?.[1];
  if(mode==='levels')assert.match(p,/用文档中与问题相关的学科分支名称组织内容[\s\S]*分类留给主持人总结/);
  for(const marker of ['【哲学分科方法】','【政治学分科方法】','【经济学分科方法】','【社会学分科方法】','【数学学科文档】','【物理学科文档】'])assert.ok(!p.includes(marker),mode+' '+name+' leaked '+marker);
  active++;maximum=Math.max(maximum,active);peak[mode]=Math.max(peak[mode]||0,active);const n=roleIndex++;
  for(let i=0;i<3;i++)assert.equal(p.includes('UNIQUE-CLAIM-'+i),mode!=='cross'&&i<n,'mode '+mode+' role '+n+' previous '+i);
  if(n&&mode!=='cross'){const names=await fs.readdir(path.join(root,'discussions'));const d=JSON.parse(await fs.readFile(path.join(root,'discussions',names.at(-1)),'utf8'));assert.ok(d.statements.length>=n,'previous role persisted before next call');}
  await new Promise(r=>setTimeout(r,5));active--;
  return answer(JSON.stringify({claim:'UNIQUE-CLAIM-'+n,premises:[],evidence:[],scope:'test',uncertainty:'test'}));
 }});t.after(async()=>{await engine.close();await fs.rm(root,{recursive:true,force:true});});
 for(mode of ['cross','levels','branches']){roleIndex=0;const question={cross:'测试 cross 哲学 概率论',levels:'测试 levels 量子力学',branches:'测试 branches 政治学 经济学 社会学'}[mode],expectedRoles=rolesFor(mode,question,mode==='levels'?['discipline-physics','discipline-mathematics']:null);const r=await fetch(engine.origin+'/api/discuss',{method:'POST',headers:{Origin:engine.origin,'Content-Type':'application/json'},body:JSON.stringify({question,mode})});const rows=(await r.text()).trim().split('\n').map(JSON.parse);assert.ok(rows.at(-1).done,JSON.stringify(rows.at(-1)));const d=await (await fetch(engine.origin+'/api/discussions/'+rows[0].id)).json();assert.equal(d.interaction,MODES[mode].interaction);assert.deepEqual(d.statements.map(s=>s.id).sort(),expectedRoles.map(r=>r.id).sort());if(mode==='branches')assert.deepEqual(d.roles.map(r=>r.name),['政治学','经济学','社会学']);}
 assert.equal(peak.cross,2);assert.equal(peak.levels,1);assert.equal(peak.branches,1);assert.equal(seen.length,11);
});

test('cross moderator preserves supported common ground, conflicts and open questions',async t=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'yiwen-cross-relations-'));
 const engine=await startLearningEngine({root,port:0,provider:{config:()=>({baseUrl:'https://fake.test/v1',model:'fake',apiKey:'synthetic'})},fetcher:async(_url,options)=>{
  const prompt=JSON.parse(options.body).messages.at(-1).content;
  if(prompt.includes('你只扮演「文科视角」'))return answer(JSON.stringify({claim:'文科发言依据'}));
  if(prompt.includes('你只扮演「理科视角」'))return answer(JSON.stringify({claim:'理科发言依据'}));
  const science={role:'science',field:'claim',index:0,quote:'理科发言依据'};
  const humanities={role:'humanities',field:'claim',index:0,quote:'文科发言依据'};
  return answer(JSON.stringify({recap:'主持人整理',agreement:true,
   consensus:[{point:'共同前提',refs:[science,humanities]}],
   conflict:[{point:'有据可查的冲突',refs:[science,humanities]},{point:'无效的单方冲突',refs:[science]}],
   open:[{point:'仍需验证的问题',refs:[science]}],
  }));
 }});
 t.after(async()=>{await engine.close();await fs.rm(root,{recursive:true,force:true});});
 const run=async question=>{
  const r=await fetch(engine.origin+'/api/discuss',{method:'POST',headers:{Origin:engine.origin,'Content-Type':'application/json'},body:JSON.stringify({mode:'cross',question})});
  const rows=(await r.text()).trim().split('\n').map(JSON.parse);
  assert.equal(rows.at(-1).done,true,JSON.stringify(rows.at(-1)));
  return rows;
 };
 const wide=await run('怎样比较这两个观点？');
 assert.deepEqual(wide.at(-1).map.consensus.map(x=>x.point),['共同前提']);
 assert.deepEqual(wide.at(-1).map.conflict.map(x=>x.point),['有据可查的冲突']);
 assert.deepEqual(wide.at(-1).map.open.map(x=>x.point),['仍需验证的问题']);
 const narrow=await run('只问半导体这一处');
 assert.deepEqual(narrow.flatMap(row=>row.statement&&!row.statement.absent?[row.statement.name]:[]).sort(),['文科视角','理科视角']);
 assert.equal(narrow.at(-1).map.recap,'主持人整理');
});

test('one science discipline uses only document branches as speakers and the moderator organizes the recap',async t=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'yiwen-science-branches-'));
 const prompts=[];
 const engine=await startLearningEngine({root,port:0,provider:{config:()=>({baseUrl:'https://fake.test/v1',model:'fake',apiKey:'synthetic'})},fetcher:async(_url,options)=>{
  const prompt=JSON.parse(options.body).messages.at(-1).content;
  prompts.push(prompt);
  if(prompt.startsWith('从以下理科课程'))return answer(JSON.stringify({disciplineIds:['discipline-physics']}));
  if(prompt.startsWith('只从物理分科文档')){
   const theory=prompt.match(/^(b\d+) 理论物理$/m)?.[1];
   const quantum=prompt.match(/^(b\d+) 理论物理 \/ 量子力学基础$/m)?.[1];
   assert.ok(theory&&quantum);
   const branchIds=prompt.includes('文档没有匹配')?[]:prompt.includes('只讲一个分支')?[quantum]:[theory,quantum,'invented'];
   return answer(JSON.stringify({branchIds}));
  }
  if(prompt.includes('你只扮演'))return answer(JSON.stringify({claim:prompt.match(/你只扮演「([^」]+)」/)?.[1]+'的实质观点'}));
  assert.match(prompt,/只提炼已出现的关键联系/);
  return answer(JSON.stringify({recap:'主持人按相关原理整理学科观点。'}));
 }});
 t.after(async()=>{await engine.close();await fs.rm(root,{recursive:true,force:true});});
 const discuss=async question=>{
  const response=await fetch(engine.origin+'/api/discuss',{method:'POST',
   headers:{Origin:engine.origin,'Content-Type':'application/json'},body:JSON.stringify({mode:'levels',question})});
  const rows=(await response.text()).trim().split('\n').map(JSON.parse);
  assert.equal(rows.at(-1).done,true,JSON.stringify(rows.at(-1)));
  return (await fetch(engine.origin+'/api/discussions/'+rows[0].id)).json();
 };
 const first=await discuss('量子力学怎么理解？');
 assert.deepEqual(first.statements.map(statement=>statement.name),['物理（理论物理）','物理（量子力学基础）']);
 assert.ok(first.roles.every(role=>role.disciplineId==='discipline-physics'));
 assert.equal(first.map.recap,'主持人按相关原理整理学科观点。');
 assert.match(prompts.find(prompt=>prompt.includes('你只扮演「物理（量子力学基础）」')),/物理（理论物理）的实质观点/);
 const narrow=await discuss('量子力学基础，只讲一个分支。');
 assert.deepEqual(narrow.statements.map(statement=>statement.name),['物理（量子力学基础）']);
 const noBranch=await discuss('文档没有匹配时如何解释这个现象？');
 assert.deepEqual(noBranch.statements.map(statement=>statement.name),['物理']);
});
test('branch routing selects a relevant built-in discipline and excludes unrelated voices',async t=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'yiwen-branch-routing-'));let calls=0;const seen=[];
 const engine=await startLearningEngine({root,port:0,provider:{config:()=>({baseUrl:'https://fake.test/v1',model:'fake',apiKey:'synthetic'})},fetcher:async(_u,o)=>{
  const p=JSON.parse(o.body).messages.at(-1).content;
  calls++;seen.push(p);
  if(p.startsWith('从以下内置学科'))return answer(JSON.stringify({disciplineIds:p.includes('合同效力')?['discipline-law','invented']:[]}));
  return answer(p.includes('你只扮演')?JSON.stringify({claim:'合同效力需结合构成要件判断',premises:[],evidence:['以题目给出的法律事实为依据'],scope:'仅适用于本题',uncertainty:''}):'{}');
 }});t.after(async()=>{await engine.close();await fs.rm(root,{recursive:true,force:true});});
 const post=question=>fetch(engine.origin+'/api/discuss',{method:'POST',headers:{Origin:engine.origin,'Content-Type':'application/json'},body:JSON.stringify({question,mode:'branches'})});
 const unrelated=await post('帮我看看，随便说点什么');
 const fallback=(await unrelated.text()).trim().split('\n').map(JSON.parse);
 assert.equal(fallback.at(-1).done,true);
 const general=await (await fetch(engine.origin+'/api/discussions/'+fallback[0].id)).json();
 assert.deepEqual(general.statements.map(statement=>statement.name),['通用分析']);
 assert.equal(calls,3);
 const response=await post('合同效力如何认定');const rows=(await response.text()).trim().split('\n').map(JSON.parse);assert.ok(rows.at(-1).done,JSON.stringify(rows.at(-1)));
 const discussion=await (await fetch(engine.origin+'/api/discussions/'+rows[0].id)).json();assert.equal(discussion.statements.length,1);assert.equal(discussion.statements[0].name,'法学');assert.ok(discussion.map);assert.equal(calls,6);
 const options={method:'POST',headers:{Origin:engine.origin,'Content-Type':'application/json'}};
 const followed=await fetch(engine.origin+'/api/followup',{...options,body:JSON.stringify({id:discussion.id,role:discussion.statements[0].id,question:'继续说明'})});assert.ok(followed.ok);assert.match(seen.at(-1),/你继续扮演「法学」/);assert.ok(!seen.at(-1).includes('【模型知识·未独立核验】'));
 const summarized=await fetch(engine.origin+'/api/discuss/summary',{...options,body:JSON.stringify({id:discussion.id})});assert.ok(summarized.ok);assert.match(seen.at(-1),/不要输出“模型知识·未独立核验”/);assert.equal(calls,8);
});

test('high-low loads engineering classification and shared output rules throughout a discussion',async t=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'yiwen-engineering-'));
 const engineeringId='discipline-mechanical-engineering';
 const physicsId='discipline-physics';
 const seen=[];
 const engine=await startLearningEngine({root,port:0,provider:{config:()=>({baseUrl:'https://fake.test/v1',model:'fake',apiKey:'synthetic'})},fetcher:async(_url,options)=>{
  const prompt=JSON.parse(options.body).messages.at(-1).content;
  seen.push(prompt);
  if(prompt.startsWith('从以下理科课程与工科课程')){
   assert.match(prompt,/物理［理科］/);
   assert.match(prompt,/机械与控制工程［工科］/);
   return answer(JSON.stringify({disciplineIds:prompt.includes('同时理解底层原理')?[physicsId,engineeringId]:[engineeringId]}));
  }
  if(prompt.startsWith('只从机械与控制工程分科文档')){
   const coolingId=prompt.match(/^(b\d+) 热流体工程 \/ 散热$/m)?.[1];
   assert.ok(coolingId);
   return answer(JSON.stringify({branchIds:[coolingId]}));
  }
  if(prompt.includes('你继续扮演'))return answer('在相同工况下比较设计。');
  if(prompt.includes('你只扮演'))return answer(JSON.stringify({claim:'从当前视角解释散热。'}));
  return answer(JSON.stringify({recap:'汇总基础原理与设计。'}));
 }});
 t.after(async()=>{await engine.close();await fs.rm(root,{recursive:true,force:true});});
 const post=(route,body)=>fetch(engine.origin+route,{method:'POST',
  headers:{Origin:engine.origin,'Content-Type':'application/json'},body:JSON.stringify(body)});
 const read=async response=>(await response.text()).trim().split('\n').map(JSON.parse).at(-1);
 const mixed=await read(await post('/api/discuss',{mode:'levels',question:'怎么理解散热片设计，同时理解底层原理？'}));
 assert.equal(mixed.done,true,JSON.stringify(mixed));
 assert.doesNotMatch(seen.find(prompt=>prompt.includes('你只扮演「物理」')),/【物理学科文档】/);
 assert.doesNotMatch(seen.find(prompt=>prompt.includes('你只扮演「机械与控制工程」')),/【机械与控制工程学科文档】/);
 assert.match(seen.at(-1),/群聊主持人/);

 const response=await post('/api/discuss',{mode:'levels',question:'散热片方案怎么设计？'});
 const rows=(await response.text()).trim().split('\n').map(JSON.parse);
 assert.equal(rows.at(-1).done,true,JSON.stringify(rows.at(-1)));
 const id=rows[0].id;
 const stored=await (await fetch(engine.origin+'/api/discussions/'+id)).json();
 assert.deepEqual(stored.roles.map(role=>[role.disciplineId,role.name]),[[engineeringId,'机械与控制工程（散热）']]);
 const round=await read(await post('/api/discuss/follow',{id,question:'怎样对照验证？'}));
 assert.equal(round.done,true,JSON.stringify(round));
 assert.match(seen.findLast(prompt=>prompt.includes('你只扮演')),/【本轮追问】/);
 const single=await post('/api/followup',{id,role:stored.roles[0].id,question:'设计应先比较什么？'});
 assert.equal(single.status,200);
 assert.match(seen.at(-1),/不要 JSON/);
});

test('one group follow-up persists one user turn, lets disciplines respond in order, and closes with the moderator',async t=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'yiwen-group-follow-'));
 const seen=[];
 const start=()=>startLearningEngine({root,port:0,provider:{config:()=>({baseUrl:'https://fake.test/v1',model:'fake',apiKey:'synthetic'})},fetcher:async(_url,options)=>{
  const prompt=JSON.parse(options.body).messages.at(-1).content;
  seen.push(prompt);
  if(!prompt.includes('你只扮演'))return answer('{}');
  const law=prompt.includes('你只扮演「法学」'),follow=prompt.includes('【本轮追问】');
  return answer(JSON.stringify({claim:follow?(law?'本轮法律观点':'本轮经济观点'):(law?'首轮法律观点':'首轮经济观点'),premises:[],evidence:[],scope:'',uncertainty:''}));
 }});
 let engine=await start();
 t.after(async()=>{await engine.close();await fs.rm(root,{recursive:true,force:true});});
 const post=(route,body)=>fetch(engine.origin+route,{method:'POST',headers:{Origin:engine.origin,'Content-Type':'application/json'},body:JSON.stringify(body)});
 const read=async response=>(await response.text()).trim().split('\n').map(JSON.parse);
 const first=await read(await post('/api/discuss',{mode:'branches',question:'从法学和经济学讨论租赁合同'}));
 assert.equal(first.at(-1).done,true);
 const id=first[0].id;
 const next=await read(await post('/api/discuss/follow',{id,question:'租金上涨时怎么继续判断？'}));
 assert.equal(next.at(-1).done,true);
 assert.ok(next.at(-1).round.map);
 assert.deepEqual(next.at(-1).round.statements.map(item=>item.name),['法学','经济学']);
 const second=seen.find(prompt=>prompt.includes('【本轮追问】')&&prompt.includes('你只扮演「经济学」'));
 assert.match(second,/首轮法律观点[\s\S]*本轮法律观点/);
 assert.match(seen.at(-1),/群聊主持人/);
 await engine.close();
 engine=await start();
 const saved=await (await fetch(engine.origin+'/api/discussions/'+id)).json();
 assert.equal(saved.rounds.length,1);
 assert.equal(saved.rounds[0].question,'租金上涨时怎么继续判断？');
 assert.equal(saved.followups.filter(item=>item.roundId===saved.rounds[0].id).length,2);
 assert.ok(saved.rounds[0].map);
});

test('old cross discussions hide the practice role and new follow-ups end with a recap from the same two voices',async t=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'yiwen-cross-recap-'));
 const dir=path.join(root,'discussions');
 await fs.mkdir(dir,{recursive:true});
 const file=path.join(dir,'old.json');
 const statements=[
  {id:'humanities',name:'文科视角',claim:'分析语境。',premises:[],evidence:[]},
  {id:'science',name:'理科视角',claim:'分析变量。',premises:[],evidence:[]},
  {id:'practice',name:'落地视角',claim:'只属于旧角色的发言。',premises:[],evidence:[]},
 ];
 await fs.writeFile(file,JSON.stringify({id:'old',mode:'cross',status:'completed',question:'文理如何互补？',statements,
  stages:{practice:{name:'落地视角'}},map:{open:[{point:'旧角色的补充',ids:['practice']}]}}));
 let rolePrompts=0;
 const engine=await startLearningEngine({root,port:0,provider:{config:()=>({baseUrl:'https://fake.test/v1',model:'fake',apiKey:'synthetic'})},fetcher:async(_u,o)=>{
  const p=JSON.parse(o.body).messages.at(-1).content;
  assert.doesNotMatch(p,/只属于旧角色的发言|落地视角/);
  if(p.includes('你只扮演')){rolePrompts++;return answer(JSON.stringify({claim:rolePrompts===1?'先解释语境。':'再比较变量。'}));}
  assert.match(p,/主持人[\s\S]*recap/);
  return answer(JSON.stringify({recap:'语境确定问题，变量帮助检验。'}));
 }});
 t.after(async()=>{await engine.close();await fs.rm(root,{recursive:true,force:true});});
 const saved=await(await fetch(engine.origin+'/api/discussions/old')).json();
 assert.deepEqual(saved.statements.map(s=>s.id),['humanities','science']);
 assert.match(saved.map.recap,/分析语境[\s\S]*分析变量/);
 assert.doesNotMatch(JSON.stringify(saved),/落地视角/);
 assert.equal(JSON.parse(await fs.readFile(file,'utf8')).statements.length,3);
 const post=body=>fetch(engine.origin+'/api/discuss/follow',{method:'POST',
  headers:{Origin:engine.origin,'Content-Type':'application/json'},body:JSON.stringify({id:'old',question:'如何一起分析？',...body})});
 assert.equal((await post({role:'practice'})).status,400);
 const r=await post({});
 assert.equal(r.status,200);
 const round=(await r.text()).trim().split('\n').map(JSON.parse).at(-1).round;
 assert.deepEqual(round.statements.map(s=>s.id),['humanities','science']);
 assert.equal(round.map.recap,'语境确定问题，变量帮助检验。');
 assert.equal(rolePrompts,2);
});
test('medicine in multi-view filters sub-disciplines first and every call carries the AI notice rule',async t=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'yiwen-medicine-'));
 const seen=[],systems=[];
 const engine=await startLearningEngine({root,port:0,provider:{config:()=>({baseUrl:'https://fake.test/v1',model:'fake',apiKey:'synthetic'})},fetcher:async(_u,o)=>{
  const body=JSON.parse(o.body),p=body.messages.at(-1).content;systems.push(body.messages[0].content);
  seen.push(p);
  if(p.startsWith('从以下内置学科')){assert.match(p,/医科［医科］/);return answer(JSON.stringify({disciplineIds:['discipline-medicine','discipline-psychology']}));}
  if(p.startsWith('只从医科分科文档')){
   const endocrine=p.match(/^(b\d+) 临床医学 \/ 内分泌与代谢科$/m)?.[1];
   assert.ok(endocrine,'医科文档应列出细分学科');
   return answer(JSON.stringify({branchIds:[endocrine,'invented']}));
  }
  if(p.includes('你只扮演'))return answer(JSON.stringify({claim:p.match(/你只扮演「([^」]+)」/)?.[1]+'的参考观点'}));
  return answer('{}');
 }});
 t.after(async()=>{await engine.close();await fs.rm(root,{recursive:true,force:true});});
 const response=await fetch(engine.origin+'/api/discuss',{method:'POST',headers:{Origin:engine.origin,'Content-Type':'application/json'},body:JSON.stringify({mode:'branches',question:'糖尿病的形成机制是什么？'})});
 const rows=(await response.text()).trim().split('\n').map(JSON.parse);
 assert.equal(rows.at(-1).done,true,JSON.stringify(rows.at(-1)));
 const discussion=await (await fetch(engine.origin+'/api/discussions/'+rows[0].id)).json();
 assert.deepEqual(discussion.roles.map(role=>role.name),['医科（内分泌与代谢科）','心理学']);
 assert.match(seen.find(p=>p.includes('你只扮演「医科（内分泌与代谢科）」')),/【医科发言要求】[\s\S]*先声明内容由 AI 生成/);
 assert.match(seen.find(p=>p.includes('你只扮演「心理学」')),/【此前群聊消息】/);
 assert.ok(systems.length>0&&systems.every(system=>/以下内容由 AI 生成，可能存在错误或遗漏/.test(system)&&/# 医科安全规则/.test(system)));
});
test('a group follow-up adds a named discipline or an AI-invented perspective, keeps them, and skips the check for one role',async t=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'yiwen-followup-add-'));const seen=[];let decisions=0;
 const engine=await startLearningEngine({root,port:0,provider:{config:()=>({baseUrl:'https://fake.test/v1',model:'fake',apiKey:'synthetic'})},fetcher:async(_u,o)=>{
  const p=JSON.parse(o.body).messages.at(-1).content;
  seen.push(p);
  if(p.startsWith('学习者在一场多视角讨论里继续追问')){
   decisions++;assert.match(p,/本场已有角色：法学/);
   if(p.includes('从经济学角度'))return answer(JSON.stringify({disciplineIds:['discipline-law','discipline-economics','invented'],adhoc:[],onlyNew:true}));
   if(p.includes('从博弈论角度'))return answer(JSON.stringify({disciplineIds:[],adhoc:[{name:'博弈论',care:'策略互动',method:'看激励与均衡',ignore:'容易把一切写成算计'}],onlyNew:true}));
   return answer(JSON.stringify({disciplineIds:[],adhoc:[],onlyNew:true,direct:'内置学科里没有与本题相关的其他视角。'}));
  }
  if(p.includes('你只扮演'))return answer(JSON.stringify({claim:p.match(/你只扮演「([^」]+)」/)?.[1]+'的追问观点'}));
  return answer('{}');
 }});
 t.after(async()=>{await engine.close();await fs.rm(root,{recursive:true,force:true});});
 const post=(route,body)=>fetch(engine.origin+route,{method:'POST',headers:{Origin:engine.origin,'Content-Type':'application/json'},body:JSON.stringify(body)});
 const read=async response=>(await response.text()).trim().split('\n').map(JSON.parse);
 const first=await read(await post('/api/discuss',{mode:'branches',question:'从法学讨论租赁合同'}));
 assert.equal(first.at(-1).done,true,JSON.stringify(first.at(-1)));
 const id=first[0].id;
 const named=await read(await post('/api/discuss/follow',{id,question:'从经济学角度看，违约金怎么定？'}));
 assert.equal(named.at(-1).done,true,JSON.stringify(named.at(-1)));
 assert.deepEqual(named.at(-1).round.statements.map(item=>item.name),['经济学']);
 assert.equal(decisions,1);
 const invented=await read(await post('/api/discuss/follow',{id,question:'从博弈论角度再看看？'}));
 assert.equal(invented.at(-1).done,true,JSON.stringify(invented.at(-1)));
 assert.deepEqual(invented.at(-1).round.statements.map(item=>item.name),['博弈论视角']);
 const none=await read(await post('/api/discuss/follow',{id,question:'有没有更多的视角？'}));
 assert.equal(none.at(-1).done,true,JSON.stringify(none.at(-1)));
 assert.deepEqual(none.at(-1).round.statements,[]);assert.equal(none.at(-1).round.map.recap,'内置学科里没有与本题相关的其他视角。');
 const saved=await (await fetch(engine.origin+'/api/discussions/'+id)).json();
 assert.deepEqual(saved.roles.map(role=>role.name),['法学','经济学','博弈论视角']);
 assert.deepEqual(saved.statements.map(item=>item.name),['法学','经济学','博弈论视角']);
 assert.ok(saved.statements.slice(1).every(item=>item.joinedRound));
 const single=await read(await post('/api/discuss/follow',{id,question:'只问经济学',role:'discipline-economics'}));
 assert.equal(single.at(-1).done,true,JSON.stringify(single.at(-1)));
 assert.deepEqual(single.at(-1).round.statements.map(item=>item.name),['经济学']);
 assert.equal(decisions,3);
});

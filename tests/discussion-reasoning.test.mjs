import test from 'node:test';
import assert from 'node:assert/strict';

import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {TaskStore} from '../src/core/tasks.mjs';
import {startLearningEngine} from '../src/engine/serve.mjs';

const config={baseUrl:'https://fixture.invalid',model:'fixture',apiKey:'synthetic'};
const sse=(text,reasoning)=>new Response([
 {choices:[{delta:{reasoning_content:reasoning}}]},
 {choices:[{delta:{content:text}}]},
 {choices:[{delta:{},finish_reason:'stop'}]},
].map(packet=>'data: '+JSON.stringify(packet)+'\n\n').join('')+'data: [DONE]\n\n',{headers:{'Content-Type':'text/event-stream'}});
const read=async response=>(await response.text()).trim().split('\n').map(JSON.parse);

test('all discussion modes publish stage and answer data without private reasoning',async t=>{
 for(const mode of ['cross','levels','branches'])await t.test(mode,async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'yiwen-speaker-reasoning-'));let phase='first';
  const start=()=>startLearningEngine({root,port:0,provider:{config:()=>config},fetcher:async(_url,options)=>{
   const prompt=JSON.parse(options.body).messages.at(-1).content;
   if(prompt.startsWith('从以下理科课程'))return sse(JSON.stringify({disciplineIds:['discipline-physics','discipline-mathematics']}),'不应当显示为角色思考的课程路由');
   const name=prompt.match(/你只扮演「([^」]+)」/)?.[1]||'主持人';
   const content=name==='主持人'?{recap:phase+'主持人整理。'}:{claim:phase+name+'观点。',premises:[],evidence:[],scope:'适用范围',uncertainty:''};
   return sse(JSON.stringify(content),phase+'-'+name+'-接口思考');
  }});
  let engine=await start();t.after(async()=>{await engine.close();await fs.rm(root,{recursive:true,force:true});});
  const post=(route,body)=>fetch(engine.origin+route,{method:'POST',headers:{Origin:engine.origin,'Content-Type':'application/json'},body:JSON.stringify(body)});
  const first=await read(await post('/api/discuss',{mode,question:mode==='levels'?'物理与数学怎样描述变化？':mode==='branches'?'从法学和经济学讨论合同':'文理怎样理解AI？'}));
  assert.equal(first.at(-1).done,true,JSON.stringify(first.at(-1)));const id=first[0].id;
  let d=await(await fetch(engine.origin+'/api/discussions/'+id)).json();
  assert.ok(d.statements.length);
  assert.equal(d.reasoning,undefined);
  assert.doesNotMatch(JSON.stringify(first),/接口思考|reasoningDelta/);
  phase='follow';const next=await read(await post('/api/discuss/follow',{id,question:'条件改变后应该怎样理解？'}));
  assert.equal(next.at(-1).done,true,JSON.stringify(next.at(-1)));const round=next.at(-1).round;
  assert.equal(round.reasoning,undefined);
  assert.doesNotMatch(JSON.stringify(next),/接口思考|reasoningDelta/);
  const replay=await read(await fetch(engine.origin+'/api/tasks/'+round.id+'/stream'));
  assert.doesNotMatch(JSON.stringify(replay),/接口思考|reasoningDelta/);
  await engine.close();engine=await start();
  d=await(await fetch(engine.origin+'/api/discussions/'+id)).json();
  assert.equal(d.rounds[0].reasoning,undefined);
  const persisted=await fs.readFile(path.join(root,'_tasks',round.id+'.json'),'utf8');
  assert.doesNotMatch(persisted,/接口思考|reasoningDelta/);
 });
});

test('speaker progress is public while retries exclude upstream private content',async t=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'yiwen-live-reasoning-'));let release;const gate=new Promise(resolve=>release=resolve);let attempts=0;
 const engine=await startLearningEngine({root,port:0,provider:{config:()=>config},fetcher:async(_url,options)=>{
  const prompt=JSON.parse(options.body).messages.at(-1).content;
  if(prompt.includes('你只扮演「文科视角」')){
   attempts++;if(attempts===1)return sse('invalid-structured-answer','DISCARDED-ATTEMPT');
   const packet=delta=>'data: '+JSON.stringify({choices:[{delta}]})+'\n\n';
   return new Response(new ReadableStream({async start(controller){controller.enqueue(new TextEncoder().encode(packet({reasoning_content:'ACTIVE-ATTEMPT'})));await gate;controller.enqueue(new TextEncoder().encode(packet({content:JSON.stringify({claim:'完整文科回答'})})+'data: [DONE]\n\n'));controller.close();}}),{headers:{'Content-Type':'text/event-stream'}});
  }
  return sse(prompt.includes('你只扮演')?JSON.stringify({claim:'完整理科回答'}):JSON.stringify({recap:'主持人完成。'}),'OTHER-REASONING');
 }});t.after(async()=>{release();await engine.close();await fs.rm(root,{recursive:true,force:true});});
 const response=await fetch(engine.origin+'/api/discuss',{method:'POST',headers:{Origin:engine.origin,'Content-Type':'application/json'},body:JSON.stringify({mode:'cross',question:'分别如何理解概念？'})});
 const reader=response.body.getReader(),dec=new TextDecoder();let text='';
 while(!text.includes('正在思考并组织语言')){const r=await reader.read();assert.equal(r.done,false);text+=dec.decode(r.value);}
 const id=JSON.parse(text.split('\n')[0]).id;
 const saved=await(await fetch(engine.origin+'/api/discussions/'+id)).json();assert.equal(saved.status,'running');assert.equal(saved.reasoning,undefined);assert.ok(!saved.statements.some(statement=>statement.id==='humanities'));
 release();while(true){const r=await reader.read();if(r.done)break;text+=dec.decode(r.value);}
 const final=await(await fetch(engine.origin+'/api/discussions/'+id)).json();assert.equal(final.reasoning,undefined);
 const task=await(await fetch(engine.origin+'/api/tasks/'+final.taskId)).json();
 assert.doesNotMatch(JSON.stringify(task),/DISCARDED|ACTIVE-ATTEMPT/);
});

test('task store discards reasoning events before saving them',async t=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'yiwen-reasoning-reset-'));const store=new TaskStore(root);t.after(async()=>{await store.close();await fs.rm(root,{recursive:true,force:true});});
 const task=store.create('fixture',{},{});store.start(task,async(t,ctx)=>{ctx.emit({reasoningDelta:'old',role:'science'});ctx.emit({reasoningReset:'science'});ctx.emit({reasoningDelta:'new',role:'science'});return {};});await store.live.get(task.id).done;
 assert.equal(task.reasoning,undefined);assert.ok(!task.events.some(e=>e.reasoningReset));
});

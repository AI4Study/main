import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {openDshContext,projectedTurns} from '../src/core/dsh-context.mjs';
import {learningSession,roleSession,sameRoleHistory,sideSession,sideHistory} from '../src/engine/session-context.mjs';
import {startLearningEngine} from '../src/engine/serve.mjs';

const turn=(id,question,answer)=>({id,question,answer});
const qa=(id,q,md,fields={})=>({id,q,blocks:[{t:'text',md}],...fields});

test('official DSH JSONL restores the original conversation and the exact fork cut',async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'yiwen-dsh-context-'));
  let store=await openDshContext(root);
  t.after(async()=>{
    await store.close();
    await fs.rm(root,{recursive:true,force:true});
  });
  const first=turn('first','共享问题','共享回答');
  const later=turn('later','父会话后续','父会话回答');
  const branch=turn('branch','分支问题','分支回答');
  const parent=await store.reconcile('parent',[first,later]);
  const seed=store.fork(parent,first);
  assert.ok(seed);
  const child=await store.reconcile('child',[branch],seed);
  assert.deepEqual(projectedTurns(child).map(item=>item.question),[first.question,branch.question]);
  assert.deepEqual(projectedTurns(child,{own:true}).map(item=>item.question),[branch.question]);
  assert.deepEqual(projectedTurns(parent).map(item=>item.question),[first.question,later.question]);
  await store.close();

  const files=(await fs.readdir(root,{recursive:true})).filter(file=>file.endsWith('.jsonl'));
  assert.equal(files.length,2);
  const logs=await Promise.all(files.map(file=>fs.readFile(path.join(root,file),'utf8')));
  assert.ok(logs.every(log=>log.includes('assistant/message') && log.includes('turn/end')));
  store=await openDshContext(root);
  const restored=await store.reconcile('parent',[first,later]);
  const restoredChild=await store.reconcile('child',[branch],store.fork(restored,first));
  assert.equal(restoredChild.id,child.id);
  assert.deepEqual(projectedTurns(restoredChild),projectedTurns(child));

  const edited=turn('first','改过的问题','改过的回答');
  const afterEdit=await store.reconcile('parent',[edited]);
  assert.deepEqual(projectedTurns(afterEdit),[{question:edited.question,answer:edited.answer}]);
  await store.close();
  store=await openDshContext(root);
  assert.deepEqual(projectedTurns(await store.reconcile('parent',[edited])),projectedTurns(afterEdit));
});

test('learning, role and side conversations inherit only their relevant DSH history',async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'yiwen-dsh-scopes-'));
  const store=await openDshContext(path.join(root,'saved'));
  const scratch=await openDshContext(path.join(root,'scratch'));
  t.after(async()=>{
    await Promise.all([store.close(),scratch.close()]);
    await fs.rm(root,{recursive:true,force:true});
  });
  const records=[
    qa('source','主线开端','共同材料'),
    qa('later','主线后来','不应继承'),
    qa('branch','分支开端','分支材料',{thread:'branch',anchor:{qa:'source'}}),
    qa('after','分支后来','不应继承',{thread:'branch'}),
    qa('nested','子分支','子分支材料',{thread:'nested',retell:{qa:'branch'}}),
    qa('partial','未完成的问题','生成片段',{thread:'nested',generating:true}),
  ];
  const nested=await learningSession(store,'learning',records,{thread:'nested'});
  assert.deepEqual(projectedTurns(nested).map(item=>item.question),['主线开端','分支开端','子分支']);

  const discussion={
    id:'discussion',question:'原题',
    statements:[{id:'science',claim:'科学开场'},{id:'practice',claim:'实践开场'}],
    followups:[
      {id:'f1',role:'science',question:'科学追问',text:'科学回复'},
      {id:'f2',role:'practice',question:'实践追问',text:'实践回复'},
    ],
  };
  const science=await roleSession(store,discussion,'science');
  assert.match(sameRoleHistory(science.session),/科学回复/);
  assert.doesNotMatch(sameRoleHistory(science.session),/实践回复/);
  const side=await sideSession(scratch,store,discussion,{
    id:'side',role:'science',turns:[{question:'侧边问题',blocks:[{t:'text',md:'侧边回复'}]}],
  });
  assert.deepEqual(sideHistory(side),[{question:'侧边问题',answer:'侧边回复'}]);
  assert.deepEqual(projectedTurns(side).map(item=>item.question),['原题','侧边问题']);
});

test('after engine restart the model receives the saved fork context and ignores renderer history',async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'yiwen-dsh-engine-'));
  const requests=[];
  const start=()=>startLearningEngine({
    root,port:0,
    provider:{config:()=>({baseUrl:'https://fake.test/v1',model:'test',apiKey:'synthetic'})},
    fetcher:async(_url,options)=>{
      requests.push(JSON.parse(options.body).messages.at(-1).content);
      return Response.json({choices:[{message:{content:JSON.stringify({t:'text',md:'测试回答'})}}]});
    },
  });
  let engine=await start();
  t.after(async()=>{
    await engine.close();
    await fs.rm(root,{recursive:true,force:true});
  });
  const post=(route,body)=>fetch(engine.origin+route,{
    method:'POST',headers:{Origin:engine.origin,'Content-Type':'application/json'},body:JSON.stringify(body),
  });
  const opened=await post('/api/new',{q:'主线初始问题',guided:true,background:true});
  assert.ok(opened.ok);
  const {slug,taskId}=await opened.json();
  const result=async response=>{
    assert.ok(response.ok);
    const last=JSON.parse((await response.text()).trim().split('\n').at(-1));
    assert.ok(last.done,JSON.stringify(last));
    return last;
  };
  const first=await result(await fetch(engine.origin+'/api/tasks/'+taskId+'/stream'));
  const send=(question,fields={})=>post('/'+slug+'/api/ask',{
    question,qa:{q:question,...fields},turns:[{content:'页面传来的过时历史'}],
  });
  await result(await post('/'+slug+'/api/ask',{question:'分支产生后的主线问题'}));
  assert.ok(requests.some(item=>item.includes('【他现在问】\n分支产生后的主线问题')));
  await result(await send('选中内容的侧问',{thread:'branch',anchor:{qa:first.qaId,text:'测试回答'}}));
  await engine.close();
  engine=await start();
  await result(await send('重启后沿着分支继续',{thread:'branch'}));
  const prompt=requests.findLast(item=>item.includes('【他现在问】\n重启后沿着分支继续'));
  assert.ok(prompt);
  assert.match(prompt,/【会话历史】[\s\S]*主线初始问题[\s\S]*选中内容的侧问/);
  assert.doesNotMatch(prompt,/分支产生后的主线问题|页面传来的过时历史/);
});

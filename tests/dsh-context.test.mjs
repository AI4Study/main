import test from 'node:test';
import assert from 'node:assert/strict';

import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {historyText,modelHistory,openDshContext,projectedTurns} from '../src/core/dsh-context.mjs';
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

test('DSH condenses long history, keeps recent turns, and forks a shadowed original answer',async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'yiwen-dsh-compact-'));
  let store=await openDshContext(root);
  t.after(async()=>{
    await store.close();
    await fs.rm(root,{recursive:true,force:true});
  });
  const archive=Array.from({length:8},(_,index)=>turn('turn-'+index,'问题 '+index,
    ('学习细节 '+index+'：'+Array.from({length:100},(_,number)=>'第'+number+'步是比较前后条件，再核对例子。').join(''))));
  const config={baseUrl:'https://fake.test/v1',model:'test',apiKey:'synthetic',protocol:'chat'};
  const requests=[];
  const options={config,tokenBudget:600,fetcher:async(_url,settings)=>{
    const request=JSON.parse(settings.body);
    requests.push(request.messages);
    return Response.json({
      choices:[{message:{content:'最初已确认要保留的结论。'}}],
      usage:{prompt_tokens:360,completion_tokens:12},
    });
  }};
  const condensed=await store.reconcile('compact',archive,null,options);
  assert.equal(requests.length,1);
  assert.ok(requests[0].some(message=>message.role==='assistant'));
  assert.ok(condensed.snapshotEvents().some(event=>event.type==='compaction/summary'));
  const visible=projectedTurns(condensed);
  assert.match(historyText(visible),/最初已确认要保留的结论/);
  assert.deepEqual(visible.filter(item=>item.question).map(item=>item.question),['问题 5','问题 6','问题 7']);

  const fork=store.fork(condensed,archive[0]);
  assert.ok(fork);
  const child=await store.reconcile('compact-child',[],fork);
  assert.deepEqual(projectedTurns(child).map(item=>item.question),['问题 0']);
  await store.close();

  store=await openDshContext(root);
  const next=turn('new','压缩后的下一题','新答案');
  const restored=await store.reconcile('compact',[...archive,next]);
  assert.equal(projectedTurns(restored).at(-1).question,next.question);
  assert.match(historyText(projectedTurns(restored)),/最初已确认要保留的结论/);
  assert.equal(restored.snapshotEvents().filter(event=>event.type==='compaction/summary').length,1);

  const edited=archive.slice(1);
  const cleaned=await store.reconcile('compact',edited);
  assert.equal(projectedTurns(cleaned)[0].question,'问题 1');
  assert.doesNotMatch(historyText(projectedTurns(cleaned)),/最初已确认要保留的结论/);

  const failed=await store.reconcile('unavailable-summary',archive,null,{
    ...options,fetcher:async()=>new Response('',{status:429}),
  });
  assert.deepEqual(projectedTurns(failed).map(item=>item.question),archive.map(item=>item.question));
});

test('after engine restart the model receives the saved fork context and ignores renderer history',async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'yiwen-dsh-engine-'));
  const requests=[];
  const start=()=>startLearningEngine({
    root,port:0,
    provider:{config:()=>({baseUrl:'https://fake.test/v1',model:'test',apiKey:'synthetic'})},
    fetcher:async(_url,options)=>{
      requests.push(JSON.parse(options.body).messages);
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
  assert.ok(requests.some(items=>items.at(-1).content.includes('【他现在问】\n分支产生后的主线问题')));
  await result(await send('选中内容的侧问',{thread:'branch',anchor:{qa:first.qaId,text:'测试回答'}}));
  await engine.close();
  engine=await start();
  await result(await send('重启后沿着分支继续',{thread:'branch'}));
  const messages=requests.findLast(items=>items.at(-1).content.includes('【他现在问】\n重启后沿着分支继续'));
  assert.ok(messages);
  assert.deepEqual(messages.map(item=>item.role),['system','user','assistant','user','assistant','user']);
  assert.equal(messages[1].content,'主线初始问题');
  assert.equal(messages[3].content,'选中内容的侧问');
  assert.doesNotMatch(messages.map(item=>item.content).join('\n'),/分支产生后的主线问题|页面传来的过时历史/);
});

test('100 turns survive successive compactions, restarts and a nested fork from early history',async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'yiwen-long-conversation-'));
  let store=await openDshContext(root);
  t.after(async()=>{await store.close();await fs.rm(root,{recursive:true,force:true});});
  const records=Array.from({length:100},(_,i)=>qa('q'+i,'问题 '+i,'回答 '+i+'。'+'核对定义、例子和适用条件。'.repeat(60)));
  const summaries=[];
  const options={config:{baseUrl:'https://fake.test/v1',model:'test',apiKey:'synthetic'},tokenBudget:1200,
    fetcher:async(_url,settings)=>{
      summaries.push(JSON.parse(settings.body).messages);
      return Response.json({choices:[{message:{content:'阶段摘要 '+summaries.length}}],usage:{prompt_tokens:360,completion_tokens:12}});
    }};
  for(let count=20;count<=100;count+=20){
    const session=await learningSession(store,'topic',records.slice(0,count),{},options);
    const turns=projectedTurns(session);
    assert.equal(turns.at(-1).question,'问题 '+(count-1));
    assert.equal(turns.filter(turn=>turn.summary).length,1);
    assert.ok(turns[0].summary.includes('阶段摘要 '+summaries.length));
    await store.close();
    store=await openDshContext(root);
  }
  assert.equal(summaries.length,5);
  assert.ok(JSON.stringify(summaries.at(-1)).includes('阶段摘要 4'));
  const branch=qa('side','单独追问','只在分支出现',{thread:'side',anchor:{qa:'q2'}});
  const nested=await learningSession(store,'topic',[...records,branch],{thread:'nested',anchor:{qa:'side'}});
  assert.deepEqual(projectedTurns(nested).map(item=>item.question),['问题 0','问题 1','问题 2','单独追问']);
  const main=await learningSession(store,'topic',[...records,branch]);
  assert.equal(projectedTurns(main).at(-1).question,'问题 99');
  assert.doesNotMatch(historyText(projectedTurns(main)),/只在分支出现/);
});

test('a 120-turn sales exercise retains corrected costs when the outgoing history fills before the token limit',async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'yiwen-sales-'));
  let store=await openDshContext(root);
  t.after(async()=>{await store.close();await fs.rm(root,{recursive:true,force:true});});
  const rows=[
    turn('intro','校园义卖怎样判断盈亏？','按每个营业日的净收入扣除进货和摊位成本。'),
    turn('contract','每天摊位费120元，每本售价12元，进价4元。','摊位费是固定支出，进货支出取决于实际销量。'),
    turn('correction','供货商更正进价为每本6元，其他条件不变。','接下来按新进价核对独立的日账单。'),
  ];
  const summaries=[];
  const options={config:{baseUrl:'https://fake.test/v1',model:'test',apiKey:'synthetic'},
    fetcher:async(_url,settings)=>{
      // Only carry facts that actually reached the summarizer.
      const input=JSON.parse(settings.body).messages.map(m=>m.content).join('\n');
      const content=input.match(/摊位费\d+元|每本售价\d+元|更正进价为每本\d+元/g)?.join('，')||'缺少条款';
      summaries.push(content);
      return Response.json({choices:[{message:{content}}],usage:{prompt_tokens:1600,completion_tokens:20}});
    }};
  for(let day=1;day<=117;day++){
    if(day===40||day===80){
      await store.close();
      store=await openDshContext(root);
    }
    const session=await store.reconcile('sales',rows,null,options);
    const history=modelHistory(session).flatMap(m=>m.content.map(b=>b.text)).join('\n');
    const rent=Number(history.match(/摊位费(\d+)元/)?.[1]);
    const price=Number(history.match(/每本售价(\d+)元/)?.[1]);
    const cost=Number(history.match(/更正进价为每本(\d+)元/)?.[1]);
    const sold=5+day*7%36,returned=day*3%5,net=sold-returned;
    const profit=net*(price-cost)-rent;
    assert.equal(profit,net*6-120,'missing or stale contract at turn '+(day+3));
    rows.push(turn('day-'+day,
      '第'+day+'天卖出'+sold+'本，其中'+returned+'本已退款并退回供应商。请核对净销量、收入、成本和盈亏，说明为什么不能直接把收款当成利润。',
      '当天净销量是'+net+'本，净收入为'+(net*price)+'元，已售部分的进货成本为'+(net*cost)+'元。扣除当天的固定支出后，利润为'+profit+'元。'
      +'退货时，收款和进货支出应当同时冲减。若只减少收入，利润就会被低估。摊位费按天收取，不随销量变化，即便当天全部订单都退款也需要支付。'
      +'复核时可以把当天利润加上两类支出，确认结果与实际收到的销售款一致。'));
  }
  assert.ok(summaries.length>0&&summaries.length<4);
  const parent=await store.reconcile('sales',rows);
  const branch=await store.reconcile('original-contract',[],store.fork(parent,rows[1]));
  const branchText=historyText(projectedTurns(branch));
  assert.match(branchText,/进价4元/);
  assert.doesNotMatch(branchText,/更正进价|退款/);
});

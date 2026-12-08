import test from 'node:test';
import {isPlanPrompt,planReply} from './plan-helper.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {readFileSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {startLearningEngine} from '../src/engine/serve.mjs';
import {TaskStore} from '../src/core/tasks.mjs';
import {ProviderVault} from '../src/core/credentials.mjs';
import {complete} from '../src/core/provider.mjs';

const cfg={baseUrl:'https://fake.test/v1',model:'fake',apiKey:'synthetic-task-key'};
const gate=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};};
const answer=text=>new Response(JSON.stringify({choices:[{message:{content:text}}]}),{headers:{'Content-Type':'application/json'}});
const statement=JSON.stringify({claim:'先保存这一条发言',premises:['条件'],evidence:['未独立核验'],scope:'范围',uncertainty:'边界'});
const map=JSON.stringify({agreement:true,consensus:[{point:'共识',ids:['humanities','science','practice']}],premise:[],evidence:[],terms:[],open:[]});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn){const deadline=Date.now()+15000;while(Date.now()<deadline){const v=await fn();if(v)return v;await sleep(10);}throw Error('condition did not settle within 15s');}
function delayedText(first,last,wait,signal){
  const enc=new TextEncoder();let closed=false;
  const body=new ReadableStream({start(c){
    const send=text=>c.enqueue(enc.encode('data: '+JSON.stringify({choices:[{delta:{content:text}}]})+'\n\n'));
    send(first);
    signal.addEventListener('abort',()=>{if(!closed){closed=true;c.error(new DOMException('aborted','AbortError'));}},{once:true});
    wait.then(()=>{if(closed)return;send(last);c.enqueue(enc.encode('data: [DONE]\n\n'));closed=true;c.close();});
  },cancel(){closed=true;}});
  return new Response(body,{headers:{'Content-Type':'text/event-stream'}});
}
test('tracked task failures clean up without an unhandled rejection',async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'yiwen-tracked-failure-'));
  t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const store=new TaskStore(root),task=store.create('test',{}, {temporary:true});
  let reject;
  const run={done:new Promise((_,r)=>reject=r),kill(){}};
  const unhandled=[];
  const onUnhandled=reason=>{if(reason.message==='synthetic tracked failure')unhandled.push(reason);};
  process.on('unhandledRejection',onUnhandled);
  t.after(()=>process.removeListener('unhandledRejection',onUnhandled));
  store.start(task,async(_task,ctx)=>{ctx.track(run);await assert.rejects(run.done,/synthetic tracked failure/);});
  reject(Error('synthetic tracked failure'));
  await until(()=>store.snapshot(task).status==='completed');
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(unhandled,[]);
});
test('background generations survive disconnect, merge concurrent saves and recover unfinished stages',async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'yiwen-tasks-'));
  await fs.mkdir(path.join(root,'sample','data','qa'),{recursive:true});
  await fs.writeFile(path.join(root,'sample','topic.json'),JSON.stringify({schema:2,slug:'sample',title:'隔离测试'}));
  let fetcher=async()=>answer(statement);
  let engine=await startLearningEngine({root,port:0,provider:{config:()=>cfg},fetcher:async(u,o)=>{const p=JSON.parse(o.body).messages[1].content;if(isPlanPrompt(p))return answer(planReply());return fetcher(u,o);}});
  t.after(async()=>{await engine?.close();await fs.rm(root,{recursive:true,force:true});});
  const post=(url,body={})=>fetch(engine.origin+url,{method:'POST',headers:{Origin:engine.origin,'Content-Type':'application/json'},body:JSON.stringify(body)});
  const get=url=>fetch(engine.origin+url).then(r=>r.json());
  // Match the service's synchronous record reads. On Windows, a promises-based
  // polling read holds the file open across event-loop turns and can prevent
  // that same process's synchronous atomic rename from ever making progress.
  const readDiscussion=id=>JSON.parse(readFileSync(path.join(root,'discussions',id+'.json'),'utf8'));
  async function identify(res){const reader=res.body.getReader(),{value}=await reader.read();const rows=new TextDecoder().decode(value).trim().split('\n').map(JSON.parse);return {reader,...rows.find(x=>x.taskId)};}
  await t.test('main answer is saved by the server after the page disconnects, using one stable QA id',async()=>{
    const g=gate();fetcher=async(_u,o)=>delayedText('{"t":"text","md":"RAM 通常易失。"}\n','{"t":"text","md":"ROM 通常非易失。"}',g.promise,o.signal);
    const x=await identify(await post('/sample/api/ask',{turns:[{content:'RAM 和 ROM'}],qa:{id:'stable-main',q:'RAM 和 ROM'}}));
    await x.reader.cancel();g.resolve();
    const done=await until(async()=>{const j=await get('/api/tasks/'+x.taskId);return j.status==='completed'&&j;});
    const q=JSON.parse(await fs.readFile(path.join(root,'sample/data/qa/stable-main.json'),'utf8'));
    assert.equal(q.blocks.length,2);assert.equal(q.id,'stable-main');assert.equal(q.generating,false);
    assert.ok(done.timings.firstReadableMs>=0);assert.ok(done.timings.totalMs>=done.timings.firstReadableMs);
    const publicText=JSON.stringify(await get('/api/tasks'));assert.ok(!publicText.includes(cfg.apiKey));assert.ok(!publicText.includes('"input"'));
  });
  let discussionId;
  await t.test('roles run sequentially and each statement is durable before the next role finishes',async()=>{
    const g=gate();let roles=0;
    fetcher=async(_u,o)=>{const p=JSON.parse(o.body).messages[1].content;
      if(p.includes('你只扮演')){roles++;if(!p.includes('你只扮演「物理」'))await g.promise;return answer(statement);}
      return answer(map);
    };
    const x=await identify(await post('/api/discuss',{question:'从物理学和数学逐个讨论',mode:'levels'}));discussionId=x.id;
    try{await until(async()=>{const d=await readDiscussion(x.id);
      assert.notEqual(d.status,'failed',JSON.stringify({roles,status:d.status,note:d.note,stages:d.stages}));
      assert.ok(roles<=2,JSON.stringify({roles,statements:d.statements,stages:d.stages}));
      return roles===2&&d.statements.length===1;
    });}catch(error){console.error('Sequential fixture state:',JSON.stringify({roles,discussion:await readDiscussion(x.id),task:await get('/api/tasks/'+x.taskId)}));throw error;}
    finally{await x.reader.cancel();g.resolve();}
    await until(async()=>(await get('/api/tasks/'+x.taskId)).status==='completed');
    assert.equal((await readDiscussion(x.id)).statements.length,2);
  });
  await t.test('two out-of-order followups preserve both answers and concurrent summary/accepted changes',async()=>{
    const a=gate(),b=gate();let started=0;
    fetcher=async(_u,o)=>{const p=JSON.parse(o.body).messages[1].content;started++;if(p.includes('追问甲')){await a.promise;return answer('回答甲');}await b.promise;return answer('回答乙');};
    const ra=post('/api/followup',{id:discussionId,role:'discipline-mathematics',question:'追问甲'}),rb=post('/api/followup',{id:discussionId,role:'discipline-mathematics',question:'追问乙'});
    await until(()=>started===2);
    const d=await readDiscussion(discussionId);d.summary='新摘要';d.accepted={qa:'accepted-marker'};
    await fs.writeFile(path.join(root,'discussions',discussionId+'.json'),JSON.stringify(d));
    b.resolve();assert.equal((await (await rb).json()).text,'回答乙');a.resolve();assert.equal((await (await ra).json()).text,'回答甲');
    const saved=await readDiscussion(discussionId);assert.deepEqual(saved.followups.map(f=>f.question).sort(),['追问乙','追问甲'].sort());assert.equal(saved.summary,'新摘要');assert.equal(saved.accepted.qa,'accepted-marker');
  });
  await t.test('changed question allocates a fresh discussion before generation and rejects followups during that run',async()=>{
    const g=gate();fetcher=async(_u,o)=>{const p=JSON.parse(o.body).messages[1].content;await g.promise;return answer(p.includes('你只扮演')?statement:map);};
    const x=await identify(await post('/api/discuss',{question:'另一道题',mode:'cross',id:discussionId}));
    assert.notEqual(x.id,discussionId);const d=await readDiscussion(x.id);assert.deepEqual(d.followups,[]);assert.equal(d.summary,undefined);assert.equal(d.accepted,undefined);
    assert.equal((await post('/api/followup',{id:x.id,role:'discipline-mathematics',question:'不能串到上一场'})).status,409);
    g.resolve();await x.reader.cancel();await until(async()=>(await get('/api/tasks/'+x.taskId)).status==='completed');
    assert.equal((await readDiscussion(discussionId)).followups.length,2);
  });
  await t.test('HTTP 401 is visible, never retried, never completed or archived as successful',async()=>{
    let calls=0;fetcher=async()=>{calls++;return new Response('{}',{status:401});};
    const rows=(await (await post('/api/discuss',{question:'失效密钥',mode:'cross'})).text()).trim().split('\n').map(JSON.parse);
    assert.equal(calls,1);assert.ok(!rows.some(r=>r.done));const error=rows.find(r=>r.httpStatus===401);assert.match(error.message,/密钥无效/);
    const saved=await readDiscussion(rows[0].id);assert.equal(saved.status,'failed');assert.equal(saved.statements.length,0);
  });
  await t.test('retry only generates a missing role and moderator; completed roles remain saved',async()=>{
    fetcher=async(_u,o)=>{const p=JSON.parse(o.body).messages[1].content;return answer(p.includes('你只扮演「数学')?'invalid':statement);};
    const rows=(await (await post('/api/discuss',{question:'物理学和数学的阶段恢复',mode:'levels'})).text()).trim().split('\n').map(JSON.parse),x=rows[0];
    assert.equal((await readDiscussion(x.id)).statements.length,1);let calls=0;
    fetcher=async(_u,o)=>{const p=JSON.parse(o.body).messages[1].content;if(p.includes('你只扮演')||p.includes('下面是同一题的几份'))calls++;assert.ok(!p.includes('你只扮演「物理'));return answer(p.includes('你只扮演')?statement:map);};
    assert.equal((await post('/api/tasks/'+x.taskId+'/resume')).status,202);
    await until(async()=>(await get('/api/tasks/'+x.taskId)).status==='completed');assert.equal(calls,2);assert.equal((await readDiscussion(x.id)).statements.length,2);
  });
  await t.test('explicit app shutdown preserves partial main content and exposes a retry after restart',async()=>{
    const g=gate();fetcher=async(_u,o)=>delayedText('{"t":"text","md":"退出前的内容"}\n','{"t":"text","md":"后续"}',g.promise,o.signal);
    const x=await identify(await post('/sample/api/ask',{turns:[{content:'退出测试'}],qa:{id:'shutdown-qa',q:'退出测试'}}));
    await until(()=>fs.access(path.join(root,'sample/data/qa/shutdown-qa.json')).then(()=>true,()=>false));
    await x.reader.cancel();await engine.close();engine=null;
    const store=new TaskStore(root),task=store.snapshot(x.taskId);assert.equal(task.status,'interrupted');
    assert.match(task.text,/退出前的内容/);const q=JSON.parse(await fs.readFile(path.join(root,'sample/data/qa/shutdown-qa.json'),'utf8'));assert.equal(q.interrupted,true);
    g.resolve();
  });
});
test('Kimi auto uses low, explicit max is retained, and legacy timeout migrates once',async t=>{
  for(const effort of ['', 'max'])await complete({...cfg,baseUrl:'https://api.moonshot.cn/v1',model:'kimi-k3.1-pro',reasoningEffort:effort},{system:'s',user:'u'},async(_u,o)=>{assert.equal(JSON.parse(o.body).reasoning_effort,effort||'low');return answer('OK');});
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'yiwen-timeout-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const vault=new ProviderVault(root,{encrypt:s=>s,decrypt:s=>s});await fs.writeFile(vault.file,JSON.stringify({...cfg,timeoutSeconds:180,encryptedKey:'synthetic'}));
  assert.equal(vault.public().timeoutSeconds,600);vault.save({timeoutSeconds:180});assert.equal(vault.public().timeoutSeconds,180);
});

import test from 'node:test';
import {isPlanPrompt,planReply,planResponse} from './plan-helper.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import vm from 'node:vm';
import {complete} from '../src/core/provider.mjs';
import {quickHistory,quickPrompt} from '../src/core/quick-session.mjs';
import {startLearningEngine} from '../src/engine/serve.mjs';
import {PromptStore} from '../src/core/prompt-store.mjs';
import {desktopHTTP,desktopHome} from '../src/desktop/http.mjs';
const blocks=[{t:'text',md:'快速解释的独特内容'},{t:'view',kind:'draw',alt:'一个例子',svg:'<svg viewBox="0 0 100 100"><text>例子</text><script>bad()</script></svg>'}];
const cfg={baseUrl:'https://api.moonshot.cn/v1',model:'kimi-k3.1-pro',apiKey:'synthetic-test-key',protocol:'chat',reasoningEffort:'max'};

test('fast Kimi requests lower effort only on the supported official endpoint; progress does not disclose reasoning',async()=>{
  for(const [config,fast,want] of [[cfg,true,'low'],[cfg,false,'max'],[{...cfg,baseUrl:'https://proxy.test/v1'},true,'max'],[{...cfg,model:'other'},true,'max']]){
    const statuses=[],deltas=[];
    const result=await complete(config,{system:'s',user:'u',fast,onStatus:x=>statuses.push(x),onDelta:x=>deltas.push(x)},async(_url,options)=>{
      assert.equal(JSON.parse(options.body).reasoning_effort,want);
      return new Response('data: {"choices":[{"delta":{"reasoning_content":"private-reasoning"}}]}\n\ndata: {"choices":[{"delta":{"content":"正文"}}]}\n\ndata: [DONE]\n\n',{headers:{'Content-Type':'text/event-stream'}});
    });
    assert.equal(result,'正文');assert.deepEqual(deltas,['正文']);assert.match(statuses.join(','),/正在思考并组织语言/);assert.ok(!statuses.join(',').includes('private-reasoning'));
  }
});

test('quick history is bounded and the live preview decodes partial Chinese text without rendering SVG or executable markup',async()=>{
  const history=quickHistory(Array.from({length:20},(_,i)=>({question:'问题'+i,blocks:[{t:'text',md:'解释'.repeat(5000)}]})));
  assert.equal(history.length,6);assert.equal(history[0].question,'问题0');assert.ok(history.every(t=>t.answer.length<=3000));
  assert.ok(quickPrompt(history).includes('问题19'));
  const window={};vm.runInNewContext(await fs.readFile(new URL('../src/desktop/stream.js',import.meta.url),'utf8'),{window});
  assert.equal(window.VibeStream.preview('{"t":"text","md":"已经收到的中文'),'已经收到的中文');
  assert.equal(window.VibeStream.preview('{"t":"text","md":"第一行\\n第二行"}\n{"t":"view","svg":"<script>bad</script>"}'),'第一行\n第二行');
});

test('quick conversation streams before completion, follows history, and carries all turns with explicit tree retention',async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'vibe-quick-')),prompts=new PromptStore(root),requests=[];
  await fs.mkdir(path.join(root,'sample','data','qa'),{recursive:true});
  await fs.writeFile(path.join(root,'sample','topic.json'),JSON.stringify({schema:2,slug:'sample',title:'目标项目'}));
  await fs.writeFile(path.join(root,'sample','data','qa','source.json'),JSON.stringify({id:'source',q:'主问题',blocks:[{t:'text',md:'source-context-marker'}]}));
  let release;const gate=new Promise(resolve=>{release=resolve;});
  let gated=true;
  const engine=await startLearningEngine({root,port:0,provider:{config:()=>cfg,public:()=>({keySet:true})},readPrompt:id=>prompts.read(id),homePage:desktopHome,onRequest:desktopHTTP(prompts,root),fetcher:async(_url,options)=>{
    if(isPlanPrompt(JSON.parse(options.body).messages.at(-1).content))return planResponse();
    requests.push(JSON.parse(options.body));
    const first='data: '+JSON.stringify({choices:[{delta:{content:JSON.stringify(blocks[0])+'\n'}}]})+'\n\n';
    return new Response(new ReadableStream({async start(c){c.enqueue(new TextEncoder().encode(first));if(gated)await gate;c.enqueue(new TextEncoder().encode('data: '+JSON.stringify({choices:[{delta:{content:JSON.stringify(blocks[1])+'\n'}}]})+'\n\ndata: [DONE]\n\n'));c.close();}}),{headers:{'Content-Type':'text/event-stream'}});
  }});
  t.after(async()=>{release();await engine.close();await fs.rm(root,{recursive:true,force:true});});
  const post=(url,body)=>fetch(engine.origin+url,{method:'POST',headers:{Origin:engine.origin,'Content-Type':'application/json'},body:JSON.stringify(body)});
  const get=async url=>(await fetch(engine.origin+url)).json();
  const res=await post('/api/quicklearn',{question:'第一问',stream:true,slug:'sample'});
  const reader=res.body.getReader(),decoder=new TextDecoder();let text='';
  while(!text.includes('delta'))text+=decoder.decode((await reader.read()).value);
  assert.match(text,/delta/);assert.ok(!text.includes('done'));release();gated=false;
  while(true){const r=await reader.read();if(r.done)break;text+=decoder.decode(r.value);}
  const done=text.trim().split('\n').map(JSON.parse).find(r=>r.done);assert.equal(done.blocks.length,2);
  assert.equal((await get('/sample/api/col?col=qa')).docs.length,1,'independent quick must not change the project');
  const turns=[{question:'第一问',blocks:done.blocks}];
  await (await post('/api/quicklearn',{question:'追问例子',history:turns,slug:'sample',includeContext:true})).json();
  const prompt=requests.at(-1).messages[1].content;assert.match(prompt,/第一问/);assert.match(prompt,/快速解释的独特内容/);assert.match(prompt,/source-context-marker/);
  assert.ok(!requests[0].messages[1].content.includes('source-context-marker'),'source context requires explicit opt in');
  turns.push({question:'追问例子',blocks:[{t:'text',md:'第二轮独特内容'}]});
  const count=requests.length;
  const carried=await (await post('/api/quicklearn/carry',{transferId:'carry-kept',slug:'sample',mode:'branch',turns})).json();
  assert.ok(carried.thread);let tree=(await get('/api/tree?slug=sample')).pages;assert.equal(tree.find(p=>p.id===carried.thread).count,2);assert.equal(tree.find(p=>p.id===carried.thread).retention,'kept');
  const again=await (await post('/api/quicklearn/carry',{transferId:'carry-kept',slug:'sample',mode:'branch',turns})).json();assert.equal(again.reused,true);
  turns.push({question:'第三轮',blocks:[{t:'text',md:'第三轮解释'}]});
  await post('/api/quicklearn/carry',{transferId:'carry-kept',slug:'sample',mode:'branch',turns});
  tree=(await get('/api/tree?slug=sample')).pages;assert.equal(tree.find(p=>p.id===carried.thread).count,3,'re-saving only appends new turns');
  const temporary=await (await post('/api/quicklearn/carry',{transferId:'carry-temp',slug:'sample',mode:'temporary',turns:[{question:'临时问',blocks:[{t:'text',md:'temporary-secret-marker'}]}]})).json();
  tree=(await get('/api/tree?slug=sample')).pages;assert.equal(tree.find(p=>p.id===temporary.thread).retention,'temporary');
  const html=await (await fetch(engine.origin+'/api/export?slug=sample&format=html')).text();assert.match(html,/第二轮独特内容/);assert.ok(!html.includes('temporary-secret-marker'));assert.ok(!html.includes('<script>bad'));
  const main=await (await post('/api/quicklearn/carry',{transferId:'carry-main',slug:'sample',mode:'main',turns:[{question:'并入主线',blocks:[{t:'text',md:'主线回答'}]}]})).json();assert.equal(main.thread,'');
  assert.equal(requests.length,count,'carrying never calls the model');
  assert.equal((await post('/api/quicklearn/carry',{transferId:'bad',slug:'../escape',mode:'main',turns})).status,400);
  const rendered=await (await post('/api/desktop/render',{turns})).json();assert.match(rendered.html,/第一问/);assert.match(rendered.html,/第三轮/);
});

test('locked system credentials return an actionable streaming error instead of an empty successful response',async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'vibe-key-error-'));
  const engine=await startLearningEngine({root,port:0,provider:{config:()=>{throw Error('private keychain error');}}});
  t.after(async()=>{await engine.close();await fs.rm(root,{recursive:true,force:true});});
  const res=await fetch(engine.origin+'/api/quicklearn',{method:'POST',headers:{Origin:engine.origin,'Content-Type':'application/json'},body:JSON.stringify({question:'测试',stream:true})});
  const text=await res.text();const result=text.trim().split('\n').map(JSON.parse).find(r=>r.error);
  assert.equal(result.error,'credentials_unavailable');assert.match(result.message,/重新连接/);assert.ok(!text.includes('private keychain error'));
});

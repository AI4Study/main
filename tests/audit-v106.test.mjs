import test from 'node:test';
import {isPlanPrompt,planReply} from './plan-helper.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import {openDshContext,projectedTurns} from '../src/core/dsh-context.mjs';
import {startLearningEngine} from '../src/engine/serve.mjs';
const config={baseUrl:'https://fixture.test/v1',model:'fixture',apiKey:'synthetic'};
const reply=content=>Response.json({choices:[{message:{content}}]});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn){for(let i=0;i<300;i++){const result=await fn();if(result)return result;await sleep(10);}throw Error('condition did not settle');}
async function temporary(t){const root=await fs.mkdtemp(path.join(os.tmpdir(),'yiwen-audit-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));return root;}
test('damaged derived session log does not block reconstruction from original saved answers',async t=>{
 const root=await temporary(t),rows=[{id:'q1',question:'原始问题',answer:'原始答案'}];
 let store=await openDshContext(root);await store.reconcile('main',rows);await store.close();
 const logs=(await fs.readdir(root,{recursive:true})).filter(f=>f.endsWith('.jsonl'));assert.equal(logs.length,1);
 await fs.writeFile(path.join(root,logs[0]),'damaged derived log\n');
 store=await openDshContext(root);t.after(()=>store.close());
 assert.deepEqual(projectedTurns(await store.reconcile('main',rows)),rows.map(({question,answer})=>({question,answer})));
 assert.equal(await fs.readFile(path.join(root,logs[0]),'utf8'),'damaged derived log\n','keep damaged cache available for diagnosis');
 await t.test('a damaged child cache restores inherited answers and its own turns',async()=>{
  const childRows=[{id:'child',question:'子分支问题',answer:'子分支回答'}];
  let parent=await store.reconcile('main',rows);
  await store.reconcile('child',childRows,store.fork(parent,rows[0]));await store.close();
  for(const file of (await fs.readdir(root,{recursive:true})).filter(f=>f.endsWith('.jsonl'))){
   if((await fs.readFile(path.join(root,file),'utf8')).includes('子分支问题'))await fs.writeFile(path.join(root,file),'damaged child log\n');
  }
  store=await openDshContext(root);parent=await store.reconcile('main',rows);
  const child=await store.reconcile('child',childRows,store.fork(parent,rows[0]));
  assert.deepEqual(projectedTurns(child),[...rows,...childRows].map(({question,answer})=>({question,answer})));
 });
});
test('learning keeps sent file snapshots and images at the exact branch cut, and preserves retention during streaming',async t=>{
 const root=await temporary(t),write=async(file,value)=>{const p=path.join(root,file);await fs.mkdir(path.dirname(p),{recursive:true});await fs.writeFile(p,JSON.stringify(value));};
 await write('sample/topic.json',{slug:'sample',title:'审计隔离项目',guided:true});
 const file='12345678-1234-4234-8234-123456789abc';
 const sources=[{scope:'sample',id:file,name:'示意图.jpg',units:[{index:1,key:'F-'+file+'-1',label:'原材料',text:'SENT-FILE-FACT：桥臂电阻为 120Ω。'}],previews:[{key:'F-'+file+'-I1',name:'image.jpg',label:'原图'}],images:['原图']}];
 await write('sample/source/'+file+'/record.json',{id:file,scope:'sample',name:'示意图.jpg',ext:'jpg',status:'ready',parsed:{units:[{index:2,label:'第 2 段',text:'CURRENT-SELECTION：只发送本段。'}],images:[{name:'image.jpg',label:'原图'}]}});
 await fs.mkdir(path.join(root,'sample/source',file,'preview'),{recursive:true});await fs.writeFile(path.join(root,'sample/source',file,'preview/image.jpg'),Buffer.from([255,216,255,217]));
 await write('sample/data/qa/source.json',{id:'source',q:'说明这张电桥图',at:'2026-01-01',blocks:[{t:'text',md:'电桥可以用于电阻测量。'}],sources});
 await write('sample/data/qa/future.json',{id:'future',q:'主线后来的材料',at:'2026-01-02',blocks:[{t:'text',md:'新的主题'}],sources:[{type:'material',id:'future',name:'未来材料',units:[{key:'M-future-1',text:'FUTURE-SOURCE-MUST-NOT-LEAK'}]}]});
 const calls=[];let streaming=false,release;
 const engine=await startLearningEngine({root,port:0,provider:{config:()=>config},fetcher:async(_url,o)=>{
  const body=JSON.parse(o.body);calls.push(body);
  if(isPlanPrompt(body.messages.at(-1).content))return reply(planReply());
  if(!streaming||body.messages.at(-1).content?.startsWith?.('【学习地图后台整理】'))return reply('{"t":"text","md":"固定回答"}');
  const encoder=new TextEncoder();return new Response(new ReadableStream({start(c){c.enqueue(encoder.encode('data: '+JSON.stringify({choices:[{delta:{content:'{"t":"text","md":"先保存的内容"}\n'}}]})+'\n\n'));release=()=>{c.enqueue(encoder.encode('data: [DONE]\n\n'));c.close();};}}),{headers:{'Content-Type':'text/event-stream'}});
 }});t.after(()=>engine.close());
 const post=(url,body,method='POST')=>fetch(engine.origin+url,{method,headers:{Origin:engine.origin,'Content-Type':'application/json'},body:JSON.stringify(body)});
 await t.test('a branch followup receives only the original transmitted attachment, including its image',async()=>{
  const response=await post('/sample/api/ask',{question:'这张图的电阻是多少？',qa:{id:'branch',thread:'branch',anchor:{qa:'source',text:'电桥'},retention:'temporary'}});
  assert.match(await response.text(),/"done":true/);
  const wire=calls.findLast(b=>JSON.stringify(b).includes('这张图的电阻是多少'));
  assert.match(JSON.stringify(wire),/SENT-FILE-FACT/);assert.doesNotMatch(JSON.stringify(wire),/FUTURE-SOURCE-MUST-NOT-LEAK/);
  assert.ok(wire.messages.at(-1).content.some(part=>part.type==='image_url'));
  const qa=JSON.parse(await fs.readFile(path.join(root,'sample/data/qa/branch.json')));assert.ok(qa.sources.some(s=>s.id===file));
 });
 await t.test('keeping the first branch answer while it streams survives later chunks and completion',async()=>{
  streaming=true;const response=await post('/sample/api/ask',{question:'继续分支',qa:{id:'retention',thread:'retention',anchor:{qa:'source'},retention:'temporary'}});
  const target=path.join(root,'sample/data/qa/retention.json');let qa=await until(()=>fs.readFile(target,'utf8').then(JSON.parse).catch(()=>null));
  qa.retention='kept';assert.equal((await post('/sample/api/doc?path=qa/retention',qa,'PUT')).status,200);release();await response.text();
  assert.equal(JSON.parse(await fs.readFile(target)).retention,'kept');
 });
 await t.test('explicit current file selection overrides historical pages and vision',async()=>{
  streaming=false;
  const response=await post('/sample/api/ask',{question:'只看当前选择',qa:{id:'selected',thread:'branch'},files:[{scope:'sample',id:file,units:[2],vision:false}]});
  assert.match(await response.text(),/"done":true/);
  const wire=calls.findLast(b=>JSON.stringify(b).includes('只看当前选择'));
  assert.match(JSON.stringify(wire),/CURRENT-SELECTION/);assert.doesNotMatch(JSON.stringify(wire),/SENT-FILE-FACT|image_url/);
 });
 await t.test('a removed original image keeps its sent text snapshot and explains its absence',async()=>{
  await fs.rm(path.join(root,'sample/source',file),{recursive:true});
  const response=await post('/sample/api/ask',{question:'原图还能看到吗？',qa:{id:'missing',thread:'removed',anchor:{qa:'source'}}});
  assert.match(await response.text(),/"done":true/);
  const wire=calls.findLast(b=>JSON.stringify(b).includes('原图还能看到吗'));
  assert.match(JSON.stringify(wire),/SENT-FILE-FACT/);assert.match(JSON.stringify(wire),/原图已不可读取/);assert.doesNotMatch(JSON.stringify(wire),/image_url/);
 });
});
test('waiting indicator reports elapsed time and received status without inventing model work',async()=>{
 let now=100000;const context={window:{},document:{hidden:false,querySelectorAll:()=>[]},Date:class extends Date{static now(){return now;}},setInterval(){}};
 vm.runInNewContext(await fs.readFile(new URL('../src/engine/thinking.js',import.meta.url),'utf8'),context);
 const element={dataset:{},textContent:'',hasAttribute(k){return k==='data-thinking'&&'thinking' in this.dataset;}};
 context.window.ThinkingStatus.start(element,now);now+=65000;context.window.ThinkingStatus.start(element,100000);
 assert.match(element.textContent,/65/);assert.doesNotMatch(element.textContent,/检索|核对|复核|形成.*图/);
 context.window.ThinkingStatus.start(element,100000,'服务已响应，等待正文');assert.match(element.textContent,/服务已响应/);
});

test('learning waits report the real stage and elapsed time instead of inventing progress',async()=>{
 const script=await fs.readFile(new URL('../src/engine/thinking.js',import.meta.url),'utf8');
 let now=1000,tick;const el={dataset:{},textContent:'',hasAttribute(key){return key==='data-thinking'&&!!this.dataset.thinking;}};const window={};
 vm.runInNewContext(script,{window,Date:{now:()=>now},setInterval:fn=>{tick=fn;},document:{hidden:false,querySelectorAll:()=>[el]}});
 window.ThinkingStatus.start(el,1000,'服务已响应，等待正文','learning');
 now=61000;tick();assert.match(el.textContent,/服务已响应，等待正文/);assert.match(el.textContent,/60 秒/);assert.doesNotMatch(el.textContent,/检索相关材料|生成可视化/);
 const html=window.ThinkingStatus.reasoningHTML({text:'<img src=x onerror=alert(1)>',kind:'reasoning'});assert.match(html,/思考概要/);assert.doesNotMatch(html,/<img/);
 assert.match(window.ThinkingStatus.reasoningHTML({text:'简短摘要',kind:'summary'}),/接口返回的思考摘要/);
 window.ThinkingStatus.stop(el);assert.equal(el.dataset.thinkingMode,undefined);
});

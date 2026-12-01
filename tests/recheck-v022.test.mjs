import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {ProviderVault} from '../src/core/credentials.mjs';
import {complete} from '../src/core/provider.mjs';
import {startLearningEngine} from '../src/engine/serve.mjs';
import {PromptStore} from '../src/core/prompt-store.mjs';
import {desktopHTTP,desktopHome} from '../src/desktop/http.mjs';
const config={baseUrl:'https://fake.test/v1',model:'recheck-model',apiKey:'synthetic-v022-key',protocol:'chat'};
const fakeVault={description:'test',encrypt:s=>Buffer.from(s).toString('base64'),decrypt:s=>Buffer.from(s,'base64').toString()};
async function temp(t){const dir=await fs.mkdtemp(path.join(os.tmpdir(),'vibe-v022-'));t.after(()=>fs.rm(dir,{recursive:true,force:true}));return dir;}
test('connection status persists, blank resave preserves it, any config change invalidates it',async t=>{
 const vault=new ProviderVault(await temp(t),fakeVault);vault.save(config);
 assert.equal(vault.public().connection.status,'untested');
 vault.recordConnection({ok:true,message:'verified'},vault.revision());
 vault.save({apiKey:''});assert.equal(vault.public().connection.status,'connected');
 const pending=vault.revision();vault.save({model:'new-model'});
 assert.equal(vault.recordConnection({ok:true,message:'old response'},pending),false);
 assert.equal(vault.public().connection.status,'untested');
 vault.recordConnection({ok:false,message:'HTTP 401'},vault.revision());
 assert.equal(vault.public().connection.status,'failed');
 vault.save({clearKey:true});assert.equal(vault.public().connection.status,'untested');
 assert.equal(vault.public().keySet,false);
});
test('invalid URL cannot fall back silently to a saved URL, and rejected saves are atomic',async t=>{
 const vault=new ProviderVault(await temp(t),fakeVault);vault.save(config);
 await assert.rejects(async()=>vault.save({baseUrl:'',model:'wrong'}),/URL/);
 assert.equal(vault.config().model,config.model);
 assert.throws(()=>vault.save({baseUrl:'javascript:alert(1)'}),/格式/);
 assert.throws(()=>vault.save({baseUrl:'https://example.test/?key=secret'}),/格式/);
});
test('Responses effort is nested, Chat effort is flat, default effort is omitted',async()=>{
 for(const protocol of ['chat','responses'])for(const effort of ['','low','medium','high','max']){
  await complete({...config,protocol,reasoningEffort:effort},{system:'s',user:'u'},async(_u,options)=>{
   const body=JSON.parse(options.body);
   assert.equal(body.reasoning_effort,protocol==='chat'&&effort?effort:undefined);
   assert.deepEqual(body.reasoning,protocol==='responses'&&effort?{effort}:undefined);
   return new Response(JSON.stringify(protocol==='responses'?{output:[{content:[{text:'OK'}]}]}:{choices:[{message:{content:'OK'}}]}));
  });
 }
});
test('Electron-style AbortError still reports configured timeout',async t=>{
 t.mock.method(AbortSignal,'timeout',()=>AbortSignal.abort(new DOMException('timeout','TimeoutError')));
 await assert.rejects(complete({...config,timeoutSeconds:300},{system:'s',user:'u'},async()=>{throw new DOMException('aborted','AbortError');}),/300 秒/);
});
test('live local engine reports actual success/failure and hydrates legacy origins for the UI',async t=>{
 const root=await temp(t),data=path.join(root,'data');
 await fs.mkdir(path.join(data,'sample','data','qa'),{recursive:true});
 await fs.mkdir(path.join(data,'discussions'),{recursive:true});
 await fs.writeFile(path.join(data,'sample','topic.json'),JSON.stringify({schema:2,slug:'sample',title:'复核主题'}));
 await fs.writeFile(path.join(data,'sample','data','qa','q1.json'),JSON.stringify({id:'q1',q:'原问题',blocks:[]}));
 await fs.writeFile(path.join(data,'sample','data','qa','legacy.json'),JSON.stringify({id:'legacy',thread:'legacy-page',q:'旧分支',retention:'kept',origin:{discussionId:'d1'},blocks:[]}));
 await fs.writeFile(path.join(data,'discussions','d1.json'),JSON.stringify({id:'d1',origin:{slug:'sample',qa:'q1',thread:'',figure:0,step:2}}));
 const provider=new ProviderVault(root,fakeVault);provider.save(config);const prompts=new PromptStore(root);
 let status=200,reflect=false,seen;
 const engine=await startLearningEngine({root:data,port:0,provider,readPrompt:id=>prompts.read(id),homePage:desktopHome,onRequest:desktopHTTP(prompts,data),fetcher:async(url,options)=>{
  seen={url,body:JSON.parse(options.body)};
  if(status!==200)return new Response('do not echo '+config.apiKey,{status});
  return new Response(JSON.stringify({choices:[{message:{content:reflect?config.apiKey:'OK'}}]}));
 }});
 t.after(()=>engine.close());const post=(url,body)=>fetch(engine.origin+url,{method:'POST',headers:{Origin:engine.origin,'Content-Type':'application/json'},body:JSON.stringify(body)});
 const first=await (await post('/api/provider/test',{})).json();assert.equal(first.ok,true);assert.equal(first.settings.connection.status,'connected');
 reflect=true;const reflected=await (await post('/api/provider/test',{})).text();assert.ok(!reflected.includes(config.apiKey));
 const changed=await (await post('/api/provider',{baseUrl:'https://new.test/v1',model:'new-model',apiKey:''})).json();assert.equal(changed.connection.status,'untested');
 status=401;const failed=await (await post('/api/provider/test',{})).json();assert.equal(failed.ok,false);assert.match(failed.message,/401/);assert.equal(failed.settings.connection.status,'failed');assert.ok(!JSON.stringify(failed).includes(config.apiKey));
 assert.equal(seen.url,'https://new.test/v1/chat/completions');assert.equal(seen.body.model,'new-model');
 const list=await (await fetch(engine.origin+'/sample/api/col?col=qa')).json();
 const legacy=list.docs.find(d=>d.id==='legacy').data;assert.equal(legacy.origin.sourceQa,'q1');assert.equal(legacy.origin.figure,0);assert.equal(legacy.origin.step,2);
 assert.equal(JSON.parse(await fs.readFile(path.join(data,'sample','data','qa','legacy.json'),'utf8')).origin.sourceQa,undefined);
});

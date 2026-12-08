import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {ProviderVault} from '../src/core/credentials.mjs';
import {startLearningEngine} from '../src/engine/serve.mjs';
import {exportSnapshot} from '../src/engine/export.mjs';
test('async vault preserves legacy ciphertext and never calls synchronous OS methods',async t=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'yiwen-async-vault-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
 const vault=new ProviderVault(root,{encrypt(){throw Error('sync encrypt');},decrypt(){throw Error('sync decrypt');},encryptAsync:async value=>'cipher:'+value,decryptAsync:async value=>value.slice(7)});
 await vault.saveAsync({baseUrl:'https://fake.test/v1',model:'fake',apiKey:'synthetic-test-key'});assert.equal((await vault.configAsync()).apiKey,'synthetic-test-key');assert.ok(!(await fs.readFile(vault.file,'utf8')).includes('"apiKey"'));
 await vault.saveAsync({apiKey:''});assert.equal((await vault.configAsync()).apiKey,'synthetic-test-key');await vault.saveAsync({clearKey:true});assert.equal((await vault.configAsync()).apiKey,'');
});
test('concurrent requests share one system unlock and key changes or failures invalidate the memory cache',async t=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'yiwen-key-cache-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));let calls=0,fail=false;
 const vault=new ProviderVault(root,{encryptAsync:async key=>'cipher:'+key,decryptAsync:async encrypted=>{calls++;await new Promise(r=>setTimeout(r,5));if(fail)throw Error('locked');return encrypted.slice(7);}});
 await vault.saveAsync({baseUrl:'https://fixture.invalid',model:'fixture',apiKey:'first'});
 const configs=await Promise.all(Array.from({length:5},()=>vault.configAsync()));assert.equal(calls,1);assert.ok(configs.every(c=>c.apiKey==='first'));
 await vault.saveAsync({model:'changed'});assert.equal((await vault.configAsync()).apiKey,'first');assert.equal(calls,1);
 await vault.saveAsync({apiKey:'second'});assert.equal((await vault.configAsync()).apiKey,'second');assert.equal(calls,2);
 await vault.saveAsync({clearKey:true});assert.equal((await vault.configAsync()).apiKey,'');
 await vault.saveAsync({apiKey:'third'});fail=true;await assert.rejects(vault.configAsync(),/locked/);fail=false;assert.equal((await vault.configAsync()).apiKey,'third');assert.equal(calls,4);
 const disk=await fs.readFile(vault.file,'utf8');assert.doesNotMatch(disk,/"apiKey"|"promise"/);
});
test('pending OS credential read leaves history and public settings responsive, errors remain actionable',async t=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'yiwen-async-engine-'));let reject;const pending=new Promise((_r,j)=>reject=j);
 const engine=await startLearningEngine({root,port:0,provider:{public:()=>({model:'fake',keySet:true}),configAsync:()=>pending,config(){throw Error('sync must not run');}}});
 t.after(async()=>{await engine.close();await fs.rm(root,{recursive:true,force:true});});
 const response=fetch(engine.origin+'/api/quicklearn',{method:'POST',headers:{Origin:engine.origin,'Content-Type':'application/json'},body:JSON.stringify({question:'测试',stream:true})});
 const publicSettings=await fetch(engine.origin+'/api/provider',{signal:AbortSignal.timeout(2000)});assert.equal(publicSettings.status,200);assert.equal((await publicSettings.json()).model,'fake');
 assert.equal((await fetch(engine.origin+'/api/chat-history',{signal:AbortSignal.timeout(2000)})).status,200);
 reject(Error('private OS detail'));const text=await (await response).text();assert.match(text,/credentials_unavailable/);assert.match(text,/重新连接/);assert.ok(!text.includes('private OS detail'));
});
test('discussion exports preserve whether roles saw earlier statements',async t=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'yiwen-export-interaction-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));const dir=path.join(root,'sample');await fs.mkdir(path.join(root,'discussions'),{recursive:true});await fs.mkdir(dir);await fs.writeFile(path.join(dir,'topic.json'),JSON.stringify({slug:'sample',title:'test'}));
 await fs.writeFile(path.join(root,'discussions/d1.json'),JSON.stringify({id:'d1',mode:'levels',interaction:'dialogue',question:'test',origin:{slug:'sample',qa:'q1'},statements:[]}));
 const snapshot=exportSnapshot(dir,root,[{id:''}],[{id:'q1',q:'test',blocks:[]}]);assert.equal(snapshot.discussions[0].interaction,'dialogue');
});

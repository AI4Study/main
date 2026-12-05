import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {startLearningEngine} from '../src/engine/serve.mjs';
import {MODES} from '../src/engine/perspectives.mjs';
const answer=text=>new Response(JSON.stringify({choices:[{message:{content:text}}]}),{headers:{'Content-Type':'application/json'}});
test('all modes speak serially; only dialogue roles see earlier claims and the moderator knows dependencies',async t=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'yiwen-interaction-'));let mode,active=0,maximum=0,roleIndex=0;const seen=[];
 const engine=await startLearningEngine({root,port:0,provider:{config:()=>({baseUrl:'https://fake.test/v1',model:'fake',apiKey:'synthetic'})},fetcher:async(_u,o)=>{
  const p=JSON.parse(o.body).messages.at(-1).content;seen.push(p);
  if(!p.includes('你只扮演')){assert.match(p,mode==='cross'?/互相不可见/:/后者看过前者/);return answer('{}');}
  active++;maximum=Math.max(maximum,active);const n=roleIndex++;
  for(let i=0;i<3;i++)assert.equal(p.includes('UNIQUE-CLAIM-'+i),mode!=='cross'&&i<n,'mode '+mode+' role '+n+' previous '+i);
  if(n){const names=await fs.readdir(path.join(root,'discussions'));const d=JSON.parse(await fs.readFile(path.join(root,'discussions',names.at(-1)),'utf8'));assert.ok(d.statements.length>=n,'previous role persisted before next call');}
  await new Promise(r=>setTimeout(r,5));active--;
  return answer(JSON.stringify({claim:'UNIQUE-CLAIM-'+n,premises:[],evidence:[],scope:'test',uncertainty:'test'}));
 }});t.after(async()=>{await engine.close();await fs.rm(root,{recursive:true,force:true});});
 for(mode of ['cross','levels','branches']){roleIndex=0;const r=await fetch(engine.origin+'/api/discuss',{method:'POST',headers:{Origin:engine.origin,'Content-Type':'application/json'},body:JSON.stringify({question:'测试 '+mode,mode})});const rows=(await r.text()).trim().split('\n').map(JSON.parse);assert.ok(rows.at(-1).done,JSON.stringify(rows.at(-1)));const d=await (await fetch(engine.origin+'/api/discussions/'+rows[0].id)).json();assert.equal(d.interaction,MODES[mode].interaction);assert.deepEqual(d.statements.map(s=>s.id),MODES[mode].roles.map(r=>r.id));}
 assert.equal(maximum,1);assert.equal(seen.length,12);
});

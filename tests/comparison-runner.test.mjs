import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {compareModes} from '../src/desktop/compare-modes.mjs';
test('comparison records all six conditions without persisting credentials',async t=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'yiwen-comparison-runner-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));let calls=0;
 const result=await compareModes({root,config:{baseUrl:'https://fake.test/v1',model:'fake',apiKey:'SYNTHETIC-DO-NOT-EXPORT'},fetcher:async(_u,o)=>{
  calls++;const p=JSON.parse(o.body).messages.at(-1).content;
  const text=p.includes('你只扮演')?JSON.stringify({claim:'测试发言',premises:[],evidence:[],scope:'测试',uncertainty:'测试'}):'{}';return new Response(JSON.stringify({choices:[{message:{content:text}}]}),{headers:{'Content-Type':'application/json'}});
 }});
 assert.deepEqual(result,{runs:6,calls:24});assert.equal(calls,24);const text=await fs.readFile(path.join(root,'comparison.json'),'utf8');assert.ok(!text.includes('SYNTHETIC-DO-NOT-EXPORT'));const records=JSON.parse(text).runs;assert.ok(records.every(r=>r.status==='completed'&&r.calls.length===4));assert.equal(new Set(records.map(r=>r.mode+':'+r.interaction)).size,6);
 for(const record of records)for(let i=0;i<3;i++)assert.equal(record.calls[i].prompt.includes('【此前发言'),record.interaction==='dialogue'&&i>0);
 for(const record of records){
  const expected={cross:{humanities:'【文科共同方法】',science:'【数学学科文档】'},levels:{principle:'【物理学科文档】',mechanism:'【物理学科文档】',making:'【物理学科文档】'},branches:{polity:'【政治学分科方法】',economy:'【经济学分科方法】',society:'【社会学分科方法】'}}[record.mode];
  for(const call of record.calls.slice(0,3)){
   const marker=expected[call.role];
   assert.equal(call.prompt.includes('【本次加载的分科文档】'),!!marker,record.mode+' '+call.role);
   if(marker)assert.ok(call.prompt.includes(marker),record.mode+' '+call.role+' missing '+marker);
  }
 }
});

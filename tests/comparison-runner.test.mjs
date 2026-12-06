import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {compareModes} from '../src/desktop/compare-modes.mjs';
test('comparison records the cross answer and both discussion conditions without persisting credentials',async t=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'yiwen-comparison-runner-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));let calls=0;
 const result=await compareModes({root,config:{baseUrl:'https://fake.test/v1',model:'fake',apiKey:'SYNTHETIC-DO-NOT-EXPORT'},fetcher:async(_u,o)=>{
  calls++;const p=JSON.parse(o.body).messages.at(-1).content;
  const text=p.includes('你只扮演')?JSON.stringify({claim:'测试发言',premises:[],evidence:[],scope:'测试',uncertainty:'测试'}):'{}';return new Response(JSON.stringify({choices:[{message:{content:text}}]}),{headers:{'Content-Type':'application/json'}});
 }});
 assert.deepEqual(result,{runs:5,calls:15});assert.equal(calls,15);const text=await fs.readFile(path.join(root,'comparison.json'),'utf8');assert.ok(!text.includes('SYNTHETIC-DO-NOT-EXPORT'));const records=JSON.parse(text).runs;assert.ok(records.every(r=>r.status==='completed'&&r.calls.length==={cross:3,levels:2,branches:4}[r.mode]));assert.equal(new Set(records.map(r=>r.mode+':'+r.interaction)).size,5);
 const cross=records.find(record=>record.mode==='cross');
 assert.deepEqual(new Set(cross.statements.map(statement=>statement.id)),new Set(['science','humanities']));
 assert.ok(cross.map.recap);for(const call of cross.calls)assert.match(call.prompt,/文理交叉探讨指导原则/);
 for(const record of records)for(let i=0;i<record.calls.length-1;i++)assert.equal(record.calls[i].prompt.includes('【此前群聊消息】'),record.interaction==='dialogue'&&i>0);
 for(const record of records.filter(record=>record.mode!=='cross')){
  const expected={levels:{'discipline-physics':'【物理学科文档】'},branches:{'discipline-politics':'【政治学分科方法】','discipline-economics':'【经济学分科方法】','discipline-sociology':'【社会学分科方法】'}}[record.mode];
  for(const call of record.calls.slice(0,-1)){
   const marker=expected[call.role];
   assert.equal(call.prompt.includes('【本次加载的分科文档】'),!!marker,record.mode+' '+call.role);
   if(marker)assert.ok(call.prompt.includes(marker),record.mode+' '+call.role+' missing '+marker);
  }
 }
});

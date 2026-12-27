import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createAnswerStream,encodeAnswer} from '../src/core/answer-stream.mjs';
import {scanModelObjects} from '../src/core/model-output.mjs';
import {startLearningEngine} from '../src/engine/serve.mjs';

const markdown=[
  '## 输入和输出','',
  '| 名称 | 维数 |','|---|---|','| 行空间 | $r$ |','',
  '$$',String.raw`A=\begin{pmatrix}2&0\\0&0\end{pmatrix}`,'$$',
  '@@{"t":"view","kind":"rankOne","matrix":[[2,0],[0,0]],"r":2.3,"n":0.9}',
  '只改变第二个分量，$Ax$ 不变。',
  '@@{"t":"guide","options":[{"label":"为什么垂直？","prompt":"从内积解释"}]}'
].join('\n');

test('Markdown streams from the first word and keeps formulas across arbitrary chunks',()=>{
  const expected=scanModelObjects(encodeAnswer(markdown));
  assert.deepEqual(expected.map(x=>x.t),['text','view','text','guide']);
  assert.ok(expected[0].md.includes(String.raw`\begin{pmatrix}2&0\\0&0\end{pmatrix}`));
  assert.match(createAnswerStream().push('矩阵'),/矩阵/);
  for(let step=1;step<=25;step++){
    const stream=createAnswerStream();
    let out='';
    for(let i=0;i<markdown.length;i+=step)out+=stream.push(markdown.slice(i,i+step));
    assert.deepEqual(scanModelObjects(out+stream.push('',true)),expected);
  }
});

test('code fences protect literal controls and broken drawings cannot swallow later prose',()=>{
  const code='~~~json\n@@{"t":"view","kind":"demo","preset":"wave"}\n~~~\n';
  const out=scanModelObjects(encodeAnswer(code+'@@{"t":"visual",\n后面的正文'));
  assert.deepEqual(out,[{t:'text',md:code+'后面的正文'}]);
  const legacy='{"t":"text","md":"保留旧回答"}\n{"t":"guide","options":[]}';
  assert.equal(encodeAnswer(legacy),legacy);
});

test('the old extension protocol still accepts long Markdown answers and inline visuals from models',async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'native-chat-'));
  await fs.mkdir(path.join(root,'sample'));
  await fs.writeFile(path.join(root,'sample/topic.json'),JSON.stringify({slug:'sample',title:'数学',guided:true}));
  const calls=[];
  const engine=await startLearningEngine({
    root,port:0,provider:{config:()=>({baseUrl:'https://api.moonshot.cn/v1',model:'kimi-k3.1-pro',apiKey:'synthetic'})},
    fetcher:async(_,opts)=>{
      const body=JSON.parse(opts.body);
      const prompt=body.messages.at(-1).content;
      let content='{}';
      if(prompt.includes('【他现在问】')){
        calls.push(body);
        content=calls.length===1?markdown:'完整推导。'.repeat(4100)+'最后的条件。';
      }
      return Response.json({choices:[{message:{content}}]});
    },
  });
  t.after(async()=>{await engine.close();await fs.rm(root,{recursive:true,force:true,maxRetries:5,retryDelay:50});});
  async function ask(id,question){
    const res=await fetch(engine.origin+'/sample/api/ask',{method:'POST',headers:{Origin:engine.origin,'Content-Type':'application/json'},body:JSON.stringify({question,qa:{id}})});
    const last=(await res.text()).trim().split('\n').map(JSON.parse).at(-1);
    assert.ok(last.done,last.message);
    return last;
  }
  const first=await ask('first','解释矩阵的行空间与零空间');
  assert.deepEqual(first.blocks.map(b=>b.kind||b.t),['text','html','text']);
  assert.equal(first.guideOptions[0].prompt,'从内积解释');
  assert.equal(calls[0].reasoning_effort,undefined);
  const prompt=calls[0].messages.at(-1).content;
  assert.match(prompt,/只输出 JSON 行/);
  assert.match(prompt,/"t":"guide","bridge":[\s\S]*"description"/);
  assert.doesNotMatch(prompt,/正文直接写 Markdown|模型知识·未独立核验/);
  const second=await ask('second','展开刚才的推理');
  assert.match(second.blocks[0].md,/最后的条件。$/);
  assert.deepEqual(second.guideOptions,[]);
  assert.equal(calls.length,2);
  const history=calls[1].messages.filter(m=>m.role==='assistant').map(m=>m.content).join('');
  assert.match(history,/第二个分量/);
  assert.doesNotMatch(history,/@@\{|<script>/);
});

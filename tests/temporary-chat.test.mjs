import test from 'node:test';
import {isPlanPrompt,planReply,planResponse} from './plan-helper.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { desktopHome, desktopHTTP } from '../src/desktop/http.mjs';
import { PromptStore } from '../src/core/prompt-store.mjs';
import { startLearningEngine } from '../src/engine/serve.mjs';

test('temporary learning, discussion, side answers and uploads stay outside saved records', async t=>{
  const root = await fs.mkdtemp(path.join(os.tmpdir(),'yiwen-test-private-'));
  const prompts = new PromptStore(root);
  const requests=[];
  const answer={t:'text',md:'私密答复正文。'};
  const provider = {
    config:()=>({baseUrl:'https://example.test/v1',model:'test',apiKey:'fake-only',protocol:'chat'}),
    public:()=>({model:'test',keySet:true}),
  };
  const start=()=>startLearningEngine({
    root,port:0,provider,homePage:desktopHome,onRequest:desktopHTTP(prompts,root),
    fetcher:async (_url,options)=>{
      const prompt=JSON.parse(options.body).messages.at(-1).content;
      if(isPlanPrompt(prompt))return planResponse();
      requests.push(prompt);
      const output=prompt.includes('你只扮演')
        ? {claim:'侧栏引用的原文',premises:['条件'],evidence:['证据'],scope:'范围'}
        : prompt.includes('你是整理者')
          ? {agreement:true,consensus:[{point:'一致',ids:['humanities','science','practice']}]}
          : answer;
      return Response.json({choices:[{message:{content:JSON.stringify(output)}}]});
    },
  });
  let engine=await start();
  t.after(async()=>{await engine.close();await fs.rm(root,{recursive:true,force:true});});
  const get=(route,options)=>fetch(engine.origin+route,options);
  const read=async route=>(await get(route)).json();
  const post=(route,body)=>get(route,{
    method:'POST',headers:{Origin:engine.origin,'Content-Type':'application/json'},body:JSON.stringify(body),
  });
  const stream=async id=>{
    const body=await (await get('/api/tasks/'+id+'/stream')).text();
    const result=JSON.parse(body.trim().split('\n').at(-1));
    assert.equal(result.done,true,body);
    return result;
  };

  const ui=await (await get('/')).text();
  assert.match(ui,/id="temporary-toggle"/);
  assert.doesNotMatch(ui,/quick-open|prompts-open|打开数据目录/);
  assert.equal((await get('/quick/',{redirect:'manual'})).headers.get('location'),'/');
  assert.equal((await get('/prompts/',{redirect:'manual'})).headers.get('location'),'/?settings=1');

  const scope='tempfiles-'+randomUUID().replaceAll('-','');
  const attachment=await (await post('/api/files?scope='+scope,{
    name:'private.txt',base64:Buffer.from('独立的临时附件内部标记').toString('base64'),
  })).json();
  await stream(attachment.taskId);
  assert.equal((await read('/api/files')).files.length,0);
  const refs=[{scope,id:attachment.id}];
  assert.equal((await post('/api/new',{q:'普通对话拒绝临时附件',guided:true,files:refs})).status,400);

  const saved=await (await post('/api/new',{q:'普通记录',guided:true,background:true})).json();
  await stream(saved.taskId);
  const learning=await (await post('/api/new',{
    q:'临时学习入口',guided:true,temporary:true,background:true,files:refs,
  })).json();
  assert.match(learning.slug,/^tempchat-[0-9a-f]{32}$/);
  const learned=await stream(learning.taskId);
  assert.match(requests.find(p=>p.includes('临时学习入口')),/临时附件内部标记/);
  const topic=await read('/'+learning.slug+'/api/topic');
  assert.equal(topic.topic.temporary,true);
  assert.match(await (await get('/'+learning.slug+'/')).text(),/learning-side-answer/);

  const draft=await (await post('/api/discussion-draft',{
    origin:{slug:learning.slug,qa:learned.qaId,quote:'私密答复正文'},question:'从临时学习页分出去',
  })).json();
  assert.equal((await read('/api/discussion-draft?id='+draft.id)).temporary,true);
  const discussion=await (await post('/api/discuss',{
    question:'从临时学习页分出去',mode:'cross',origin:{slug:learning.slug,qa:learned.qaId},background:true,
  })).json();
  await stream(discussion.taskId);
  assert.equal((await read('/api/discussions/'+discussion.id)).temporary,true);
  assert.equal((await read('/api/discussions')).total,0);
  assert.equal((await post('/api/discuss/integrate',{id:discussion.id,kind:'branch',slug:saved.slug})).status,400);
  const branch=await (await post('/api/discuss/integrate',{id:discussion.id,kind:'branch',newProject:true})).json();
  assert.match(branch.slug,/^tempchat-[0-9a-f]{32}$/);
  assert.equal((await read('/'+branch.slug+'/api/topic')).topic.temporary,true);

  const side=await (await post('/api/quicklearn',{
    discussionId:discussion.id,sessionId:'side-test',role:'science',selection:'侧栏引用的原文',question:'这一句为什么成立？',
  })).json();
  assert.match(side.blocks[0].md,/私密答复/);
  assert.match(requests.findLast(p=>p.includes('这一句为什么成立？')),/【选中原文】\n侧栏引用的原文/);
  assert.ok((await read('/api/discuss/quick-sessions?id='+discussion.id)).sessions.length);

  const history=await read('/api/chat-history');
  assert.deepEqual(history.records.map(record=>record.url),['/'+saved.slug+'/']);
  assert.deepEqual((await read('/api/tasks')).tasks.map(task=>task.id),[saved.taskId]);
  assert.deepEqual(await fs.readdir(path.join(root,'_tasks')),[saved.taskId+'.json']);
  assert.ok(!(await fs.readdir(root)).some(name=>name.startsWith('tempchat-')||name==='_discussion-quick'));

  await engine.close();
  engine=await start();
  assert.equal((await get('/'+learning.slug+'/')).status,404);
  assert.equal((await get('/discuss/'+discussion.id+'/')).status,404);
  assert.equal((await get('/api/files/'+attachment.id+'?scope='+scope)).status,400);
  assert.equal((await get('/'+saved.slug+'/')).status,200);
});

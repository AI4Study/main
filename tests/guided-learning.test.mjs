import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {startLearningEngine} from '../src/engine/serve.mjs';

const text = md => ({t:'text',md});
const diagram = {
  t:'visual',kind:'compare',title:'两种条件',alt:'比较两个条件',
  steps:[{label:'第一种',md:'第一帧规则'},{label:'第二种',md:'第二帧规则'}],
};
const response = (...objects) => Response.json({choices:[{message:{content:objects.map(object => JSON.stringify(object)).join('\n')}}]});

test('guided learning choices, pictured follow-ups and independent drawing survive through the learning engine',async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(),'vibe-guided-'));
  const questions = [];
  let drawing;
  let drawCount = 0;
  const engine = await startLearningEngine({
    root,port:0,provider:{config:()=>({baseUrl:'https://fake.test/v1',model:'test',apiKey:'synthetic'})},
    fetcher:async (_url,options) => {
      const prompt = JSON.parse(options.body).messages[1].content;
      if (prompt.startsWith('为已经回答的学习问题补一张小图')) {
        drawCount++;
        return new Promise((resolve,reject) => {
          drawing = () => resolve(response({
            t:'view',kind:'steps',title:'定制图',alt:'空间的两层',
            svg:'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 90"><rect width="150" height="36"/><text y="60" data-step="2">第二层</text></svg>',
            steps:diagram.steps.map(({md}) => ({md})),
          }));
          options.signal.addEventListener('abort',() => reject(options.signal.reason),{once:true});
        });
      }
      questions.push(prompt);
      const question = prompt.split('【他现在问】').at(-1);
      if (question.includes('空间结构')) return response(text('先看这两层。'),{t:'visual',kind:'custom',title:'剖面',brief:'两层相邻的截面'});
      if (question.includes('两个条件')) return response(text('先用一张简图。'),diagram);
      if (question.includes('想从已懂的部分开始')) return response(text('先看你说的方向。'),{t:'guide',goal:'实践应用',options:[]});
      return response(text('首轮先给一个有用的事实。'), {
        t:'guide',options:[{label:'问原理',prompt:'请从原理开始讲'},{label:'做练习',prompt:'给我一道入门练习'},{label:'其他',prompt:'无效选项'}],
      });
    },
  });
  t.after(async()=>{await engine.close();await fs.rm(root,{recursive:true,force:true,maxRetries:5,retryDelay:50});});
  const request = (route,payload,method=payload===undefined?'GET':'POST') => fetch(engine.origin+route,{
    method,headers:{Origin:engine.origin,'Content-Type':'application/json'},...(payload!==undefined?{body:JSON.stringify(payload)}:{}),
  });
  const json=async(route,payload,method)=>{
    const r=await request(route,payload,method),data=await r.json();
    assert.ok(r.ok,JSON.stringify(data));
    return data;
  };
  const {slug} = await json('/api/new',{q:'学习的起点',guided:true});
  const route = '/' + slug + '/api/';
  const ask = async (id,q,extra={}) => {
    const r=await request(route+'ask',{turns:[{content:'【他现在问】\n'+q}],qa:{id,q},...extra});
    assert.ok(r.ok);
    const messages=(await r.text()).trim().split('\n').map(JSON.parse);
    const answer=messages.at(-1);
    assert.ok(answer.done,JSON.stringify(messages));
    return answer;
  };
  const record = async id => (await json(route+'doc?path=qa/'+id)).data;
  const awaitDrawing = async id => {
    const stream=await request('/api/tasks/'+id+'/stream');
    return (await stream.text()).trim().split('\n').map(JSON.parse).at(-1);
  };

  await t.test('text-only opening stores contextual options, then accepts a freely written direction',async () => {
    const first = await ask('start','学习的起点',{guideAction:'start'});
    assert.deepEqual(first.blocks,[text('首轮先给一个有用的事实。')]);
    assert.deepEqual(first.guideOptions.map(item=>item.label),['问原理','做练习']);
    assert.deepEqual((await record('start')).guideOptions,first.guideOptions);
    assert.equal(drawCount,0);
    await ask('preset',first.guideOptions[1].prompt);
    assert.match(questions.at(-1),/给我一道入门练习/);
    const changed = await ask('other','我想从已懂的部分开始，做实际应用',{guideAction:'goal'});
    assert.equal(changed.guideGoal,'实践应用');
    await ask('another','先给一个例子');
    assert.match(questions.at(-1),/当前目标：实践应用/);
  });

  await t.test('a small visual uses existing step playback and the selected frame is resolved by the service',async () => {
    const withFigure = await ask('inline','对比两个条件');
    const [block] = withFigure.blocks.filter(block => block.t === 'view');
    assert.equal(block.kind,'steps');
    assert.match(block.svg,/data-step="2-2"/);
    assert.equal(drawCount,0);
    const follow = await ask('frame','为什么这一帧是这样',{guideFigure:{qa:'inline',block:1,step:2,title:'任意客户端图名'}});
    assert.deepEqual(follow.guideFigure,{qa:'inline',block:1,step:2});
    assert.match(questions.at(-1),/【学习者正在看的图】两种条件[\s\S]*当前第 2 步：第二帧规则/);
    assert.doesNotMatch(questions.at(-1),/任意客户端图名/);
    const offline = await (await request(route+'answer-html?id=inline')).text();
    assert.match(offline,/第二帧规则/);
    assert.match(offline,/data-move/);
  });

  await t.test('a background drawing does not hold the tutor, cancels, retries and stays attached during a stale save',async () => {
    const original = await ask('custom','帮我看空间结构');
    const id = original.guideDiagram.taskId;
    assert.deepEqual(original.blocks,[text('先看这两层。')]);
    const duplicate = await json(route+'guide-diagram',{id:'custom'});
    assert.equal(duplicate.taskId,id);
    assert.equal(drawCount,1);
    const another = await ask('new-question','图先画着，我想问别的问题');
    assert.equal(another.blocks[0].t,'text');
    assert.equal((await json('/api/tasks/'+id)).status,'running');
    await json('/api/tasks/'+id+'/cancel',{});
    assert.equal((await record('custom')).guideDiagram.status,'cancelled');
    const stale = await record('custom');
    const restarted = await json(route+'guide-diagram',{id:'custom'});
    assert.notEqual(restarted.taskId,id);
    assert.equal(drawCount,2);
    drawing();
    assert.equal((await awaitDrawing(restarted.taskId)).done,true);
    await json(route+'doc?path=qa/custom',stale,'PUT');
    const saved = await record('custom');
    assert.equal(saved.guideDiagram.status,'completed');
    const pictures = saved.blocks.filter(block => block.t === 'view');
    assert.equal(pictures.length,1);
    assert.equal(pictures[0].title,'定制图');
    assert.match(pictures[0].svg,/data-step="2"/);
    assert.match((await (await request(route+'answer-html?id=custom')).text()),/第二帧规则/);
    assert.ok(Number.isFinite((await json('/api/tasks/'+restarted.taskId)).timings.firstDiagramMs));
  });
});

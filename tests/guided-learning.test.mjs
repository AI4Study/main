import test from 'node:test';
import assert from 'node:assert/strict';
import {isPlanPrompt,planReply,planResponse} from './plan-helper.mjs';

import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {startLearningEngine} from '../src/engine/serve.mjs';
import {guideOptions} from '../src/engine/learning-workflow.mjs';

test('guide bridge and fuller labels survive parsing', () => {
  const meta = guideOptions([{t:'guide', bridge:'  承接最后一句。  ', options:[
    {label:'看'.repeat(60), prompt:'请展开这个条件'},
    {label:'其他方向', prompt:'不要'},
  ]}]);
  assert.equal(meta.bridge, '承接最后一句。');
  assert.equal(meta.options.length, 1);
  assert.equal(meta.options[0].label, '看'.repeat(48));
});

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
      if (isPlanPrompt(prompt)) return planResponse();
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
        t:'guide',bridge:'到这里可以接着核对它靠的是哪一个条件。',
        options:[{label:'从定理的假设看它为什么成立',prompt:'请从原理开始讲'},{label:'做一道能用上这个结论的入门练习',prompt:'给我一道入门练习'},{label:'其他',prompt:'无效选项'}],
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
    assert.deepEqual(first.guideOptions.map(item=>item.label),['从定理的假设看它为什么成立','做一道能用上这个结论的入门练习']);
    assert.equal(first.guideBridge,'到这里可以接着核对它靠的是哪一个条件。');
    assert.deepEqual((await record('start')).guideOptions,first.guideOptions);
    assert.equal((await record('start')).guideBridge,first.guideBridge);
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

test('guided chat saves inline charts and photo queries while interactive export runs only on demand',async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'yiwen-inline-visual-'));
  const slug='sample';
  const dir=path.join(root,slug,'data','qa');
  await fs.mkdir(dir,{recursive:true});
  await fs.writeFile(path.join(root,slug,'topic.json'),JSON.stringify({slug,title:'实验演示',guided:true}));
  const calls={images:0,exports:0};
  const picture={t:'view',kind:'photo',title:'实验器具',alt:'观察五个悬挂摆球',query:'Newton cradle apparatus'};
  const chart={t:'view',kind:'chart',title:'速度与动能',xLabel:'速度',yLabel:'示意动能',parameter:'质量',
    scenarios:[{label:'1 kg',points:[[0,0],[1,0.5]]},{label:'2 kg',points:[[0,0],[1,1]]}]};
  const asset='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9ZUpsAAAAASUVORK5CYII=';
  const engine=await startLearningEngine({
    root,port:0,provider:{config:()=>({baseUrl:'https://fake.test/v1',model:'mock',apiKey:'synthetic'})},
    lessonImageFetcher:async url=>{
      const {hostname,searchParams}=new URL(url);
      if(hostname==='upload.wikimedia.org')return new Response(Buffer.from(asset,'base64'),{headers:{'content-type':'image/png'}});
      calls.images++;
      assert.equal(searchParams.get('gsrsearch'),'Newton cradle apparatus');
      return Response.json({query:{pages:[{title:'File:Cradle.png',imageinfo:[{
        thumburl:'https://upload.wikimedia.org/wikipedia/commons/thumb/9/90/Cradle.png/640px-Cradle.png',
        descriptionurl:'https://commons.wikimedia.org/wiki/File:Cradle.png',
        extmetadata:{Artist:{value:'<b>测试作者</b>'},LicenseShortName:{value:'CC BY-SA 4.0'}},
      }]}]}});
    },
    fetcher:async(_url,options)=>{
      const prompt=JSON.parse(options.body).messages.at(-1).content;
      if(isPlanPrompt(prompt))return planResponse();
      if(prompt.startsWith('【VibeLearning 导出互动网页】')){
        calls.exports++;
        assert.doesNotMatch(prompt,/未选中的回答正文/);
        return response({t:'view',kind:'steps',title:'动量传递演示',alt:'撞击前后',
          steps:[{md:'摆球开始下落'},{md:'最远端摆球抬起'}],
          svg:'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 80"><circle cx="25" cy="42" r="12" data-visual-step="2"/><circle cx="90" cy="25" r="12" data-step="2"/></svg>'});
      }
      const question=prompt.split('【他现在问】').at(-1);
      if(question.includes('请看实物'))return response(text('看悬挂结构。'),picture,text('再看中间的摆球。'));
      if(question.includes('画动能曲线'))return response(text('质量变化时曲线会改变。'),chart);
      return response(text('未选中的回答正文'));
    },
  });
  t.after(async()=>{await engine.close();await fs.rm(root,{recursive:true,force:true,maxRetries:5,retryDelay:50});});
  const post=(route,body)=>fetch(engine.origin+route,{method:'POST',
    headers:{Origin:engine.origin,'Content-Type':'application/json'},body:JSON.stringify(body)});
  const ask=async(id,question)=>{
    const result=await post('/sample/api/ask',{question,qa:{id,q:question}});
    const events=(await result.text()).trim().split('\n').map(JSON.parse);
    assert.ok(events.at(-1).done,JSON.stringify(events.at(-1)));
    return events.at(-1).blocks;
  };
  const savedPhoto=await ask('photo','请看实物');
  assert.deepEqual(savedPhoto.map(block=>block.kind||block.t),['text','photo','text']);
  assert.equal(savedPhoto[1].query,picture.query);
  assert.deepEqual((await ask('chart','画动能曲线'))[1].scenarios,chart.scenarios);
  await ask('other','另一个问题');
  assert.deepEqual(calls,{images:0,exports:0});

  const [first,second]=await Promise.all([post('/api/lesson-image',{q:picture.query}),post('/api/lesson-image',{q:picture.query})]);
  assert.equal((await first.json()).image.credit,'测试作者');
  assert.equal((await second.json()).image.dataURL,'data:image/png;base64,'+asset);
  assert.equal(calls.images,1);
  const select=async ids=>{
    const result=await post('/sample/api/answer-html',{ids,interactive:true});
    assert.equal(result.status,200);
    const html=await result.text();
    assert.match(html,/connect-src 'none'/);
    return JSON.parse(/<script id="doc-data" type="application\/json">([\s\S]*?)<\/script>/.exec(html)[1]);
  };
  const exported=await select(['photo']);
  assert.equal(exported.groups[0].items[0].blocks[1].image.license,'CC BY-SA 4.0');
  assert.match(exported.groups[1].items[0].blocks[0].svg,/data-visual-step/);
  assert.equal(calls.exports,1);
  const interactive=await select(['photo','chart']);
  assert.equal(interactive.groups.length,1);
  assert.equal(interactive.groups[0].items[1].blocks[1].scenarios[1].label,'2 kg');
  assert.deepEqual(calls,{images:1,exports:1});
  const saved=JSON.parse(await fs.readFile(path.join(dir,'photo.json'),'utf8'));
  assert.equal(saved.blocks.length,3);
  assert.equal(saved.blocks[1].image,undefined);
});

test('extension repairs missing SVG defs, replaces one reply safely and applies the chosen teaching order',async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'yiwen-learning-reply-'));
  const dir=path.join(root,'sample','data','qa');
  await fs.mkdir(dir,{recursive:true});
  await fs.writeFile(path.join(root,'sample','topic.json'),JSON.stringify({slug:'sample',title:'线性代数',guided:true,order:'concrete'}));
  const badSVG="<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 80 80'><defs><marker id='arrow'><path d='M0 0l8 4-8 4z'/></marker><line x1='5' y1='5' x2='55' y2='55' stroke='black' marker-end='url(#arrow)'/></svg>";
  const broken={t:'view',kind:'draw',title:'原始图解',alt:'方向',svg:badSVG};
  const brokenBeyondRepair={...broken,svg:"<svg><path d='M1 2'>"};
  const write=(id,order,blocks,extra={})=>fs.writeFile(path.join(dir,id+'.json'),JSON.stringify({
    id,q:'问题-'+id,at:'2026-01-0'+order,guideGoal:'特征值',guideAction:'respond',blocks,...extra,
  }));
  await write('prev',1,[text('当时已知的条件。')]);
  await write('target',2,[text('旧回复保留'),broken,text('原来后续段落')],{taskId:'old-task'});
  await write('future',3,[text('后面的对话不应被用于重答')]);
  await write('redraw',4,[text('第一段'),brokenBeyondRepair,text('下一段')]);
  const requests=[];
  let fail=true;
  const repaired={t:'view',kind:'draw',title:'补画的图',alt:'方向',
    svg:"<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 80 80'><line x1='0' y1='0' x2='80' y2='80' stroke='black'/></svg>"};
  const engine=await startLearningEngine({root,port:0,
    provider:{config:()=>({baseUrl:'https://fake.test/v1',apiKey:'synthetic',model:'mock'})},
    fetcher:async (_url,options)=>{
      const input=JSON.parse(options.body).messages;
      const prompt=input.at(-1).content;
      if(prompt.startsWith('为已经回答的学习问题补一张小图'))return response(repaired);
      if(isPlanPrompt(prompt))return planResponse();
      requests.push(input);
      if(fail)return Response.json({error:{message:'测试失败'}},{status:400});
      return response({t:'foundation',solution:'供教学组织的完整结果'},text('先给一般判据。'),text('再代入这个具体例子。'));
    },
  });
  t.after(async()=>{await engine.close();await fs.rm(root,{recursive:true,force:true,maxRetries:5,retryDelay:50});});
  const post=(route,body,method='POST')=>fetch(engine.origin+route,{method,headers:{Origin:engine.origin,'Content-Type':'application/json'},body:JSON.stringify(body)});
  const get=route=>fetch(engine.origin+route);
  const doc=async id=>(await(await get('/sample/api/doc?path=qa/'+id)).json()).data;
  const saved=async id=>JSON.parse(await fs.readFile(path.join(dir,id+'.json'),'utf8'));
  const events=async result=>(await result.text()).trim().split('\n').map(JSON.parse);
  assert.match((await doc('target')).blocks[1].svg,/<\/marker><\/defs><line/);
  assert.equal((await saved('target')).blocks[1].svg,badSVG);
  const offline=await(await get('/sample/api/answer-html?id=target')).text();
  assert.match(offline,/\\u003c\/defs>\\u003cline/);

  const draw=await post('/sample/api/guide-diagram',{id:'redraw',block:1});
  assert.equal(draw.status,202);
  const {taskId}=await draw.json();
  assert.ok((await events(await get('/api/tasks/'+taskId+'/stream'))).at(-1).done);
  assert.deepEqual((await doc('redraw')).blocks.map(block=>block.title||block.md),['第一段','补画的图','下一段']);
  const stale={...await saved('redraw'),blocks:[text('第一段'),brokenBeyondRepair,text('下一段')]};
  assert.equal((await post('/sample/api/doc?path=qa/redraw',stale,'PUT')).status,200);
  assert.deepEqual((await doc('redraw')).blocks.map(block=>block.title||block.md),['第一段','补画的图','下一段']);

  const regen=()=>post('/sample/api/ask',{regenerateId:'target',order:'abstract',qa:{q:'伪造的问题'}});
  assert.ok((await events(await regen())).at(-1).error);
  assert.equal((await saved('target')).blocks[0].md,'旧回复保留');
  fail=false;
  const result=(await events(await regen())).at(-1);
  assert.equal(result.done,true);
  assert.equal(result.qaId,'target');
  assert.deepEqual(result.blocks.map(block=>block.md),['先给一般判据。','再代入这个具体例子。']);
  assert.deepEqual((await saved('target')).blocks,result.blocks);
  assert.equal((await saved('target')).at,'2026-01-02');
  assert.equal((await saved('future')).blocks[0].md,'后面的对话不应被用于重答');
  const input=requests.at(-1);
  assert.match(JSON.stringify(input),/当时已知的条件/);
  assert.doesNotMatch(JSON.stringify(input),/旧回复保留|后面的对话不应被用于重答|伪造的问题/);
  assert.match(input.at(-1).content,/先独立解答当前问题[\s\S]*?【讲解顺序】由一般到特殊/);
  assert.equal((await post('/api/topic',{slug:'sample',order:'overview'},'PUT')).status,200);
  assert.equal((await(await get('/sample/api/topic')).json()).topic.order,'overview');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import {startLearningEngine} from '../src/engine/serve.mjs';
import {drawingInstruction, inlineVisualInstruction, visualInstruction} from '../src/engine/learning-workflow.mjs';
import {streamVisualPreview} from '../src/core/visual-stream.mjs';
import {learningVisualBlock, matchesVisualKind, requestedVisualKind} from '../src/core/interactive-blocks.mjs';
import {spaceSvg, plotExpression} from '../src/core/lesson-visuals.mjs';

const text = md => ({t: 'text', md});
const response = (...objects) => Response.json({choices: [{message: {content: objects.map(object => JSON.stringify(object)).join('\n')}}]});
const drawingPrefix = drawingInstruction({}).split('\n')[0];

function modelStream() {
  const {readable, writable} = new TransformStream();
  const writer = writable.getWriter();
  const encoder = new TextEncoder();
  const send = content => writer.write(encoder.encode('data: ' + JSON.stringify({choices: [{delta: {content}}]}) + '\n\n'));
  const end = async () => { await writer.write(encoder.encode('data: [DONE]\n\n')); await writer.close(); };
  return {send, end, response: new Response(readable, {headers: {'content-type': 'text/event-stream'}})};
}

test('streaming previews expose only completed shapes, then switch to interactive once controls close', () => {
  const controls = [{id: 'a', label: '有效分量', min: -2, max: 2, value: 0.9}];
  const axes = {type: 'axes', x: 150, y: 160, w: 230};
  const arrow = {type: 'arrow', x: 150, y: 160, x2: 260, y2: 90, color: 'blue', dx: 40, bind: {x2: '150+60*a'}};
  const head = '{"t":"view","kind":"scene","title":"映射","alt":"观察向量","controls":' + JSON.stringify(controls) + ',"items":[';
  const one = `${head}${JSON.stringify(axes)}`;
  const partial = streamVisualPreview(one, 'interactive');
  assert.equal(partial.kind, 'scene');
  assert.equal(partial.items.length, 1);
  assert.equal(partial.controls, undefined, 'controls stay inactive while items stream');
  assert.equal(partial.items[0].dx, undefined, 'motion waits until the shape list closes');
  const drawn = learningVisualBlock(partial);
  assert.equal(drawn.kind, 'draw');
  assert.match(drawn.svg, /<path d="M/);
  const two = streamVisualPreview(`${one},${JSON.stringify(arrow)}`, 'interactive');
  assert.equal(two.items.length, 2);
  const staticDrawing = streamVisualPreview(`${one},${JSON.stringify(arrow)}`, 'drawing');
  assert.equal(staticDrawing.items[1].dx, undefined, 'a drawing request never animates mid-stream');
  const closed = streamVisualPreview(`${one},${JSON.stringify(arrow)}]}`, 'interactive');
  assert.deepEqual(closed.controls, controls);
  const interactive = learningVisualBlock(closed);
  assert.equal(interactive.kind, 'html');
  assert.match(interactive.html, /data-parameter="a"/);
  assert.equal(matchesVisualKind(interactive, 'interactive'), true);
});

test('plot, draw and html previews wait for their own complete pieces', () => {
  const plot = '{"t":"view","kind":"plot","title":"波形","x":[-5,5],"curves":[{"expr":"sin(a*x)","label":"波"},{"expr":"cos(a*x)","label":"余弦"}],"controls":[{"id":"a","label":"频率","min":0.5,"max":3,"value":1}]}';
  const firstCurve = plot.slice(0, plot.indexOf('{"expr":"cos'));
  const plotPreview = streamVisualPreview(firstCurve, 'interactive');
  assert.equal(plotPreview.kind, 'plot');
  assert.equal(plotPreview.curves.length, 1);
  assert.equal(plotPreview.controls, undefined);
  assert.equal(learningVisualBlock(plotPreview).kind, 'html');
  const completePlot = streamVisualPreview(plot.slice(0, -1), 'interactive');
  assert.equal(completePlot.controls.length, 1);

  const svg = '<svg viewBox="0 0 100 60"><circle cx="30" cy="30" r="12"/></svg>';
  const drawHead = `{"t":"view","kind":"draw","title":"圆","svg":${JSON.stringify(svg)}`;
  assert.equal(streamVisualPreview(drawHead, 'drawing').kind, 'draw');
  assert.equal(streamVisualPreview(drawHead.replace('</svg>', '</sv'), 'drawing'), null);

  const html = '<div style="max-width:200px"><button id="go">开始</button></div><script>document.querySelector("#go").onclick=()=>{};</script></div>';
  const htmlHead = `{"t":"view","kind":"html","title":"演示","html":${JSON.stringify(html)}`;
  assert.equal(streamVisualPreview(htmlHead, 'interactive'), null);
  assert.equal(streamVisualPreview(htmlHead+'}', 'interactive').kind, 'html');
  assert.equal(streamVisualPreview('{"t":"view","kind":"html","title":"演示","html":"<div><button>', 'interactive'), null);

  assert.equal(streamVisualPreview('{"t":"text","md":"说明"}', 'interactive'), null);
  assert.equal(streamVisualPreview('not json at all {', 'interactive'), null);
});

test('three-dimensional scenes project to a static SVG first and then rotate in the sandbox', () => {
  const scene = {
    t: 'view', kind: 'space', title: '单位立方体', alt: '观察向量与底面',
    items: [
      {type: 'axes'},
      {type: 'vector', to: [1, 0, 0], color: 'blue', label: 'v'},
      {type: 'polygon', points: [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]], fill: 'blue', fillOpacity: 0.16, label: '底面'},
      {type: 'segment', from: [0, 0, 0], to: [0, 0, 1], color: 'purple', dashed: true},
      {type: 'point', p: [1, 1, 0], color: 'orange'},
    ],
  };
  const preview = streamVisualPreview(JSON.stringify(scene).slice(0, -1), 'interactive');
  assert.equal(preview.kind, 'draw');
  assert.match(preview.svg, /<polygon points=/);
  assert.match(preview.svg, /stroke-dasharray/);

  const block = learningVisualBlock(scene);
  assert.equal(block.kind, 'html');
  assert.equal(block.spatial, true);
  assert.equal(matchesVisualKind(block, 'interactive'), true);
  assert.equal(matchesVisualKind(block, 'drawing'), true);
  assert.match(block.html, /<polygon points=/);
  assert.match(block.html, /fill-opacity="0.16"/);
  assert.notEqual(spaceSvg({...scene, yaw: 10}), spaceSvg({...scene, yaw: 70}), 'yaw changes the projection');

  const script = block.html.match(/<script>([\s\S]*?)<\/script>/)[1];
  const listeners = {};
  let initial = '';
  const stage = {
    get innerHTML() { return initial; },
    set innerHTML(value) { initial = value; },
    setPointerCapture() {},
    addEventListener(name, listener) { listeners[name] = listener; },
  };
  vm.runInNewContext(script, {document: {querySelector: () => stage}});
  assert.equal(typeof listeners.pointerdown, 'function');
  assert.equal(typeof listeners.pointermove, 'function');
  listeners.pointerdown({clientX: 10, clientY: 10, pointerId: 1, preventDefault() {}});
  listeners.pointermove({clientX: 120, clientY: 60});
  assert.match(initial, /^<svg /);
  assert.match(initial, /<polygon points=/);
  assert.notEqual(initial, spaceSvg({...scene}), 'dragging re-projects the scene');
  listeners.pointerup();
  const rotated = initial;
  listeners.pointermove({clientX: 200, clientY: 90});
  assert.equal(initial, rotated, 'released pointer stops rotating');
});

test('scene controls accept four parameters and keep the teaching palette', () => {
  assert.ok(plotExpression('2*c+d'));
  assert.equal(plotExpression('2*z'), null);
  const block = learningVisualBlock({
    t: 'view', kind: 'scene', title: '参数联动',
    controls: [{id: 'c', label: '斜率', min: -2, max: 2, value: 1}, {id: 'd', label: '截距', min: -2, max: 2, value: 0}],
    items: [{type: 'axes', x: 320, y: 170, w: 400}, {type: 'circle', x: 300, y: 170, r: 8, bind: {x: '320+60*c', y: '170-40*d'}}],
  });
  assert.equal(block.kind, 'html');
  assert.match(block.html, /data-parameter="c"/);
  assert.match(block.html, /data-parameter="d"/);
  assert.match(block.html, /#2f6fd0/);
  const plain = learningVisualBlock({t: 'view', kind: 'scene', items: [{type: 'circle', x: 40, y: 40, r: 10}]});
  assert.equal(plain.kind, 'draw');
  assert.match(plain.svg, /stroke="#2f6fd0"/);
  assert.match(visualInstruction, /"kind":"space"/);
  assert.match(visualInstruction, /a、b、c、d/);
  assert.match(visualInstruction, /orange/);
  assert.match(drawingInstruction({}, '', 'interactive'), /可拖拽旋转的 space/);
  assert.match(inlineVisualInstruction, /正常提问也主动配图.*在相关段落之后另起一行/);
  assert.match(inlineVisualInstruction, /"t":"visual"/);
  assert.equal(requestedVisualKind('帮我看空间结构'), '');
  assert.equal(requestedVisualKind('画一个函数图像'), 'drawing');
});

test('a streamed scene accumulates shapes while prose continues and ends as an interactive figure', {timeout: 8000}, async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'yiwen-stream-visual-'));
  await fs.mkdir(path.join(root, 'sample'));
  await fs.writeFile(path.join(root, 'sample', 'topic.json'), JSON.stringify({slug: 'sample', title: '矩阵映射', guided: true}));
  const prose = modelStream(), art = modelStream();
  const requested = Promise.withResolvers();
  const engine = await startLearningEngine({
    root, port: 0,
    provider: {config: () => ({baseUrl: 'https://fake.test/v1', model: 'test', apiKey: 'synthetic'})},
    fetcher: async (_, options) => {
      const prompt = JSON.parse(options.body).messages.at(-1).content;
      if (prompt.startsWith(drawingPrefix)) { requested.resolve(prompt); return art.response; }
      return prompt.includes('【他现在问】') ? prose.response : response({});
    },
  });
  t.after(async () => { await engine.close(); await fs.rm(root, {recursive: true, force: true, maxRetries: 5, retryDelay: 50}); });
  const rpc = await fetch(engine.origin + '/sample/api/ask', {
    method: 'POST', headers: {Origin: engine.origin, 'Content-Type': 'application/json'},
    body: JSON.stringify({question: '讲解矩阵如何把零空间压成零', qa: {id: 'stream'}}),
  });
  assert.ok(rpc.ok);
  const reader = rpc.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffered = '';
  async function until(predicate) {
    for (;;) {
      const boundary = buffered.indexOf('\n');
      if (boundary >= 0) {
        const line = buffered.slice(0, boundary); buffered = buffered.slice(boundary + 1);
        if (!line) continue;
        const event = JSON.parse(line);
        assert.ok(!event.error, JSON.stringify(event));
        if (predicate(event)) return event;
        continue;
      }
      const {done, value} = await reader.read();
      assert.equal(done, false, 'event stream ended before expected result');
      buffered += value;
    }
  }
  const marker = {t: 'visual', kind: 'interactive', brief: '矩阵映射：两个坐标系联动，滑块调节有效分量'};
  await prose.send(JSON.stringify(text('零空间的分量不会传到输出。')) + '\n' + JSON.stringify(marker) + '\n');
  assert.match(await requested.promise, /零空间的分量不会传到输出/);
  await prose.send(JSON.stringify(text('拖动滑块，输出向量只随有效分量变化。')) + '\n');
  await until(event => event.delta?.includes('输出向量只随有效分量变化'));
  const head = {t: 'view', kind: 'scene', title: '矩阵映射', alt: '观察输入与输出', controls: [{id: 'a', label: '有效分量', min: -2, max: 2, value: 0.9}], items: [
    {type: 'axes', x: 155, y: 170, w: 240},
    {type: 'arrow', x: 155, y: 170, x2: 230, y2: 110, color: 'blue', bind: {x2: '155+60*a'}},
    {type: 'text', x: 120, y: 300, text: '输入 = ', bind: {value: 'a'}},
  ]};
  await art.send('{"t":"view","kind":"scene","title":"矩阵映射","alt":"观察输入与输出","controls":' + JSON.stringify(head.controls) + ',"items":[' + JSON.stringify(head.items[0]));
  const first = await until(event => event.replaceText?.includes('矩阵映射'));
  assert.match(first.replaceText, /输出向量只随有效分量变化/);
  assert.equal((first.replaceText.match(/"type":"/g) || []).length, 1, 'only the completed axes shape is drawn');
  await new Promise(resolve => setTimeout(resolve, 80));
  await art.send(',' + JSON.stringify(head.items[1]));
  const second = await until(event => event.replaceText?.includes('"type":"arrow"'));
  assert.equal((second.replaceText.match(/"type":"/g) || []).length, 2, 'the next completed shape joins the drawing');
  await new Promise(resolve => setTimeout(resolve, 80));
  await art.send(',' + JSON.stringify(head.items[2]) + ']}');
  await art.end();
  await prose.end();
  const final = await until(event => event.done);
  assert.deepEqual(final.blocks.map(block => block.title || block.md), ['零空间的分量不会传到输出。', '矩阵映射', '拖动滑块，输出向量只随有效分量变化。']);
  assert.equal(final.blocks[1].kind, 'html');
  assert.match(final.blocks[1].html, /data-parameter="a"/);
  assert.match(final.blocks[1].html, /addEventListener/);
});

test('the learning page shows actual visual content without a waiting panel', async () => {
  const template = await fs.readFile(new URL('../src/engine/template.html', import.meta.url), 'utf8');
  assert.doesNotMatch(template, /v-pending|正在绘图|停止绘图|diagram-pending|取消画图/);
  assert.match(template, /streamVisualPreview/);
  assert.match(template,/data-visual-preview/);
  assert.match(template,/data-retry-visual/);
  assert.doesNotMatch(template, /配图与演示|data-guide-draw-add|learning-visual-menu/);
});

test('an ordinary chat question can automatically interleave geometry and a linked matrix demo', async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'yiwen-auto-visual-'));
  const question='讲讲矩阵的四大基本子空间';
  assert.equal(requestedVisualKind(question),'');
  await fs.mkdir(path.join(root,'sample'));
  await fs.writeFile(path.join(root,'sample','topic.json'),JSON.stringify({slug:'sample',title:'基本子空间',guided:true}));
  const modelCalls=[];
  const projection={
    t:'view',kind:'space',title:'行空间与零空间的正交关系',
    items:[
      {type:'polygon',points:[[-1,-1,0],[1,-1,0],[1,1,0],[-1,1,0]],fill:'orange'},
      {type:'vector',to:[0,0,1],color:'blue',label:'行空间'},
    ],
  };
  const mapping={
    t:'view',kind:'scene',title:'输入空间与输出空间',
    controls:[{id:'a',label:'有效输入 x₁',min:-3,max:3,value:2.3},{id:'b',label:'零空间分量 x₂',min:-3,max:3,value:.9}],
    items:[
      {type:'axes',x:150,y:150,w:240},{type:'axes',x:470,y:150,w:240},
      {type:'circle',x:150,y:150,bind:{x:'150+30*a',y:'150-30*b'}},
      {type:'circle',x:470,y:150,bind:{x:'470+15*(2*a)'}},
      {type:'text',x:150,y:285,text:'x = ',bind:{value:['a','b']}},
      {type:'text',x:470,y:285,text:'Ax = ',bind:{value:['2*a','0']}},
    ],
  };
  const engine=await startLearningEngine({
    root,port:0,provider:{config:()=>({baseUrl:'https://fake.test/v1',model:'test',apiKey:'synthetic'})},
    fetcher:async(_,options)=>{
      const prompt=JSON.parse(options.body).messages.at(-1).content;
      if(prompt.startsWith(drawingPrefix)){
        modelCalls.push(prompt);
        return response(prompt.includes('绘图重点：画垂直于平面')?projection:mapping);
      }
      if(prompt.includes('【他现在问】\n'+question))return response(
        text('行空间是零空间的正交补。'),
        {t:'visual',kind:'drawing',brief:'画垂直于平面的方向'},
        text('换用 A = diag(2, 0) 看输入与输出。'),
        {t:'visual',kind:'interactive',brief:'并排展示输入和输出。滑块分别改变 x₁ 与 x₂。'},
        text('只移动第二个滑块时，输出保持不变。'),
      );
      return response(text('一个标量是单个数。'));
    },
  });
  t.after(async()=>{await engine.close();await fs.rm(root,{recursive:true,force:true,maxRetries:5,retryDelay:50});});
  async function ask(question,id){
    const reply=await fetch(engine.origin+'/sample/api/ask',{
      method:'POST',headers:{Origin:engine.origin,'Content-Type':'application/json'},
      body:JSON.stringify({question,qa:{id}}),
    });
    assert.ok(reply.ok);
    const result=(await reply.text()).trim().split('\n').map(JSON.parse).at(-1);
    assert.ok(result.done,JSON.stringify(result));
    for(const block of result.blocks.filter(block=>block.t==='visual-slot')){
      const task=await fetch(engine.origin+'/api/tasks/'+block.inlineTask+'/stream');
      assert.ok((await task.text()).trim().split('\n').map(JSON.parse).at(-1).done);
    }
    return (await (await fetch(engine.origin+'/sample/api/doc?path=qa/'+id)).json()).data.blocks;
  }
  const blocks=await ask(question,'autovisual');
  assert.deepEqual(blocks.map(block=>block.title||block.md),[
    '行空间是零空间的正交补。','行空间与零空间的正交关系',
    '换用 A = diag(2, 0) 看输入与输出。','输入空间与输出空间','只移动第二个滑块时，输出保持不变。',
  ]);
  const script=blocks[3].html.match(/<script>([\s\S]*?)<\/script>/)[1];
  const inputs=[['a','2.3'],['b','0.9']].map(([parameter,value])=>({
    dataset:{parameter},value,previousElementSibling:{},addEventListener(_type,listener){this.change=listener;},
  }));
  const targets=new Map();
  vm.runInNewContext(script,{document:{
    querySelectorAll:()=>inputs,
    querySelector:selector=>{
      if(!targets.has(selector))targets.set(selector,{setAttribute(name,value){this[name]=value;}});
      return {firstElementChild:targets.get(selector)};
    },
  }});
  const node=id=>targets.get('[data-shape="'+id+'"]');
  assert.equal(node(4).textContent,'x = (2.3, 0.9)');
  assert.equal(node(5).textContent,'Ax = (4.6, 0)');
  inputs[1].value='-1.5';inputs[1].change();
  assert.equal(node(4).textContent,'x = (2.3, -1.5)');
  assert.equal(node(5).textContent,'Ax = (4.6, 0)');
  inputs[0].value='-1';inputs[0].change();
  assert.equal(node(5).textContent,'Ax = (-2, 0)');
  assert.deepEqual(await ask('标量是什么意思','plain'),[text('一个标量是单个数。')]);
  assert.equal(modelCalls.length,2);
});

test('Aliyun DeepSeek answers start with low reasoning unless the user chose a level', async () => {
  const {resolveReasoningEffort, usesAliyunDeepSeek, complete} = await import('../src/core/provider.mjs');
  const config = {baseUrl: 'https://token-plan.cn-beijing.maas.aliyuncs.com/compatible-mode/v1', model: 'deepseek-v4.1-flash-1214', apiKey: 'synthetic', protocol: 'chat'};
  assert.equal(usesAliyunDeepSeek(config), true);
  assert.equal(usesAliyunDeepSeek({...config, baseUrl: 'https://api.deepseek.com/v1'}), false);
  assert.equal(usesAliyunDeepSeek({...config, protocol: 'responses'}), false);
  assert.equal(resolveReasoningEffort(config), 'low');
  assert.equal(resolveReasoningEffort({...config, reasoningEffort: 'high'}), 'high', 'an explicit level is kept');
  assert.equal(resolveReasoningEffort(config, {auto: false}), undefined);
  assert.equal(resolveReasoningEffort({baseUrl: 'https://example.test/v1', model: 'deepseek-v4'}), undefined);
  assert.equal(resolveReasoningEffort({baseUrl: 'https://api.moonshot.cn/v1', model: 'kimi-k3.1-pro'}), 'low');
  assert.equal(resolveReasoningEffort({baseUrl: 'https://api.moonshot.cn/v1', model: 'kimi-k3.1-pro', reasoningEffort: 'max'}, {fast: true}), 'low');
  const bodies = [];
  const reply = () => Response.json({choices: [{message: {content: 'OK'}}]});
  await complete(config, {system: 's', user: 'u'}, async (_, options) => { bodies.push(JSON.parse(options.body)); return reply(); });
  assert.equal(bodies[0].reasoning_effort, 'low');
  await complete({...config, reasoningEffort: 'high'}, {system: 's', user: 'u'}, async (_, options) => { bodies.push(JSON.parse(options.body)); return reply(); });
  assert.equal(bodies[1].reasoning_effort, 'high');
  await complete(config, {system: 's', user: 'u', autoEffort: false}, async (_, options) => { bodies.push(JSON.parse(options.body)); return reply(); });
  assert.equal('reasoning_effort' in bodies[2], false);
});

test('ordinary answers leave reasoning effort to the model without a low-effort trial', {timeout: 8000}, async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'yiwen-effort-'));
  await fs.mkdir(path.join(root, 'sample'));
  await fs.writeFile(path.join(root, 'sample', 'topic.json'), JSON.stringify({slug: 'sample', title: '矩阵映射'}));
  const bodies = [];
  let questionCalls = 0;
  const engine = await startLearningEngine({
    root, port: 0,
    provider: {config: () => ({baseUrl: 'https://token-plan.cn-beijing.maas.aliyuncs.com/compatible-mode/v1', model: 'deepseek-v4.1-flash-fallback', apiKey: 'synthetic', protocol: 'chat'})},
    fetcher: async (_, options) => {
      const body = JSON.parse(options.body);
      const prompt = body.messages.at(-1).content;
      if (prompt.includes('【他现在问】')) {
        questionCalls++;
        bodies.push(body);
        if (body.reasoning_effort) return new Response('{"error":{"message":"unsupported reasoning_effort"}}', {status: 400, headers: {'content-type': 'application/json'}});
        return response(text('正文照常生成。'));
      }
      return response({});
    },
  });
  t.after(async () => { await engine.close(); await fs.rm(root, {recursive: true, force: true, maxRetries: 5, retryDelay: 50}); });
  const rpc = await fetch(engine.origin + '/sample/api/ask', {
    method: 'POST', headers: {Origin: engine.origin, 'Content-Type': 'application/json'},
    body: JSON.stringify({question: '什么是零空间', qa: {id: 'effort'}}),
  });
  assert.ok(rpc.ok);
  const events = [];
  const reader = rpc.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffered = '';
  for (;;) {
    const boundary = buffered.indexOf('\n');
    if (boundary >= 0) {
      const line = buffered.slice(0, boundary); buffered = buffered.slice(boundary + 1);
      if (line) events.push(JSON.parse(line));
      if (events.at(-1).done || events.at(-1).error) break;
      continue;
    }
    const {done, value} = await reader.read();
    assert.equal(done, false);
    buffered += value;
  }
  const final = events.at(-1);
  assert.ok(!final.error, JSON.stringify(final));
  assert.match(final.blocks[0].md, /正文照常生成/);
  assert.equal(questionCalls, 1);
  assert.equal('reasoning_effort' in bodies[0], false);
});

test('a late drawing stays inline after the answer completes, survives a stale save and updates in place', {timeout: 12000}, async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'yiwen-slow-visual-'));
  await fs.mkdir(path.join(root, 'sample'));
  await fs.writeFile(path.join(root, 'sample', 'topic.json'), JSON.stringify({slug: 'sample', title: '矩阵映射', guided: true}));
  const prose = modelStream(), art = modelStream();
  let drawingSignal = null;
  const engine = await startLearningEngine({
    root, port: 0,
    provider: {config: () => ({baseUrl: 'https://fake.test/v1', model: 'test', apiKey: 'synthetic'})},
    fetcher: async (_, options) => {
      const prompt = JSON.parse(options.body).messages.at(-1).content;
      if (prompt.startsWith(drawingPrefix)) { drawingSignal = options.signal; return art.response; }
      return prompt.includes('【他现在问】') ? prose.response : response({});
    },
  });
  t.after(async () => { await engine.close(); await fs.rm(root, {recursive: true, force: true, maxRetries: 5, retryDelay: 50}); });
  const rpc = await fetch(engine.origin + '/sample/api/ask', {
    method: 'POST', headers: {Origin: engine.origin, 'Content-Type': 'application/json'},
    body: JSON.stringify({question: '讲解矩阵如何把零空间压成零', qa: {id: 'slow'}}),
  });
  assert.ok(rpc.ok);
  const reader = rpc.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffered = '';
  async function until(predicate) {
    for (;;) {
      const boundary = buffered.indexOf('\n');
      if (boundary >= 0) {
        const line = buffered.slice(0, boundary); buffered = buffered.slice(boundary + 1);
        if (!line) continue;
        const event = JSON.parse(line);
        assert.ok(!event.error, JSON.stringify(event));
        if (predicate(event)) return event;
        continue;
      }
      const {done, value} = await reader.read();
      assert.equal(done, false, 'event stream ended before expected result');
      buffered += value;
    }
  }
  const marker = {t: 'visual', kind: 'interactive', brief: '矩阵映射：两个坐标系联动'};
  await prose.send(JSON.stringify(text('零空间的分量不会传到输出。')) + '\n' + JSON.stringify(marker) + '\n');
  await prose.send(JSON.stringify(text('拖动滑块观察输出。')) + '\n');
  // The drawing has only drawn its first shape when the prose ends.
  await art.send('{"t":"view","kind":"scene","title":"矩阵映射","alt":"观察输入与输出","items":[{"type":"axes","x":155,"y":170,"w":240}');
  await until(event => event.replaceText?.includes('"type":"axes"'));
  const ended = performance.now();
  await prose.end();
  const final = await until(event => event.done);
  const waited = performance.now() - ended;
  assert.ok(waited < 6000, 'the answer did not wait for the unfinished drawing: ' + Math.round(waited) + 'ms');
  assert.deepEqual(final.blocks.map(block => block.md || block.t), ['零空间的分量不会传到输出。', 'visual-slot', '拖动滑块观察输出。']);
  const slot=final.blocks[1];
  assert.equal(slot.status,'running');
  assert.equal(slot.preview.kind,'draw');
  assert.equal(drawingSignal?.aborted,false);
  const docURL=engine.origin+'/sample/api/doc?path=qa/slow';
  const stale=(await (await fetch(docURL)).json()).data;
  const statusURL=engine.origin+'/api/tasks/'+slot.inlineTask+'/stream';
  const stream=await fetch(statusURL);
  await art.send(',{"type":"circle","x":155,"y":170,"r":5,"bind":{"x":"155+40*a"}}],"controls":[{"id":"a","min":-2,"max":2,"value":0.9}]}');
  await art.end();
  const events=(await stream.text()).trim().split('\n').map(JSON.parse);
  assert.ok(events.at(-1).done,JSON.stringify(events.at(-1)));
  assert.equal((await fetch(docURL,{
    method:'PUT',headers:{Origin:engine.origin,'Content-Type':'application/json'},body:JSON.stringify(stale),
  })).status,200);
  const {data:updated}=await (await fetch(docURL)).json();
  assert.deepEqual(updated.blocks.map(block=>block.md||block.title),['零空间的分量不会传到输出。','矩阵映射','拖动滑块观察输出。']);
  assert.equal(updated.blocks[1].inlineTask,slot.inlineTask);
  assert.match(updated.blocks[1].html,/data-parameter="a"[^>]+step="any" value="0.9"/);
});

test('joined text and visual records retain prose in new answers and recover missing history', async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'joined-answer-'));
  const q='两个方向如何变化？';
  const first='先看矩阵。\n\n|输入|输出|\n|---|---|\n|x|Ax|';
  const last='第二个方向改变。';
  const raw=JSON.stringify(text(first)).slice(0,-1)+',"t":"visual","kind":"drawing","brief":"画出方向"}\n'+JSON.stringify(text(last));
  const qa={q,id:'older',taskId:'previous',blocks:[text(last)]};
  await fs.mkdir(path.join(root,'sample/data/qa'),{recursive:true});
  await fs.mkdir(path.join(root,'_tasks'));
  await fs.writeFile(path.join(root,'sample/topic.json'),JSON.stringify({slug:'sample',title:q,guided:true}));
  await fs.writeFile(path.join(root,'sample/data/qa/older.json'),JSON.stringify(qa));
  await fs.writeFile(path.join(root,'_tasks/previous.json'),JSON.stringify({id:'previous',kind:'ask',status:'done',meta:{qa,slug:'sample'},text:raw}));
  const engine=await startLearningEngine({
    root,port:0,provider:{config:()=>({baseUrl:'https://fake.test/v1',model:'test',apiKey:'synthetic'})},
    fetcher:async(_,options)=>{
      const prompt=JSON.parse(options.body).messages.at(-1).content;
      if(prompt.startsWith(drawingPrefix))return response({t:'view',kind:'space',title:'方向',items:[{type:'vector',to:[1,1,0],label:'x'}]});
      return Response.json({choices:[{message:{content:raw}}]});
    }
  });
  t.after(async()=>{await engine.close();await fs.rm(root,{recursive:true,force:true,maxRetries:5,retryDelay:50});});
  const read=async id=>(await (await fetch(engine.origin+'/sample/api/doc?path=qa/'+id)).json()).data.blocks;
  assert.deepEqual(await read('older'),[text(first),text(last)]);
  const reply=await fetch(engine.origin+'/sample/api/ask',{method:'POST',headers:{Origin:engine.origin,'Content-Type':'application/json'},body:JSON.stringify({question:q,qa:{id:'newer'}})});
  const result=(await reply.text()).trim().split('\n').map(JSON.parse).at(-1);
  assert.ok(result.done,JSON.stringify(result));
  assert.deepEqual(result.blocks.filter(b=>b.t==='text'),[text(first),text(last)]);
  if(result.blocks[1].inlineTask)await (await fetch(engine.origin+'/api/tasks/'+result.blocks[1].inlineTask+'/stream')).text();
  assert.deepEqual((await read('newer')).map(b=>b.t),['text','view','text']);
});

test('compact geometry and matrix instructions produce working local figures',()=>{
  const plane=learningVisualBlock({t:'view',kind:'normalPlane',normal:[1,2,3],subspaces:true});
  assert.match(plane.html,/行空间/);
  assert.match(plane.html,/零空间/);
  assert.match(plane.html,/<polygon/);
  const build=matrix=>learningVisualBlock({t:'view',kind:'rankOne',matrix,r:2.3,n:.9});
  assert.equal(build([[1,0],[0,1]]),null);
  assert.equal(build([[0,0],[0,0]]),null);
  assert.equal(learningVisualBlock({t:'view',kind:'normalPlane',normal:[0,0,0]}),null);
  const controls=['2.3','.9'].map(value=>({value,nextElementSibling:{},addEventListener(type,cb){this.input=cb;}}));
  const panes=[0,1].map(()=>({p:{},svg:{},querySelector(k){return this[k];}}));
  const draw=matrix=>vm.runInNewContext(build(matrix).html.match(/<script>([\s\S]*?)<\/script>/)[1],{document:{querySelectorAll:k=>k==='input'?controls:panes}});
  draw([[2,0],[0,0]]);
  assert.equal(panes[0].p.textContent,'x = (2.3, 0.9)');
  assert.equal(panes[1].p.textContent,'Ax = (4.6, 0)');
  controls[1].value='-1.2';controls[1].input();
  assert.equal(panes[0].p.textContent,'x = (2.3, -1.2)');
  assert.equal(panes[1].p.textContent,'Ax = (4.6, 0)');
  controls[0].value='1';draw([[3,4],[6,8]]);
  assert.equal(panes[1].p.textContent,'Ax = (5, 10)');
  assert.match(inlineVisualInstruction,/scene.*space.*chart/);
  assert.doesNotMatch(inlineVisualInstruction,/rankOne|normalPlane/);
});

test('two translated orthogonal pairs use separate panels and legacy scenes can be refreshed',async()=>{
  const {refreshSpatialBlock}=await import('../src/core/lesson-visuals.mjs');
  const items=[
    {type:'polygon',label:'行空间',points:[[0,0,0],[1,0,0],[0,1,0]]},
    {type:'segment',label:'零空间',to:[0,0,2]},
    {type:'polygon',label:'列空间',points:[[9,0,0],[9,1,0],[9,0,1]]},
    {type:'segment',label:'左零空间',from:[9,0,0],to:[10,0,0]},
  ];
  const old={t:'view',kind:'html',spatial:true,html:'<script>const config='+JSON.stringify({items})+';const spaceSvg=old;</script>'};
  const block=refreshSpatialBlock(old);
  assert.match(block.html,/输入空间 ℝ³/);
  assert.match(block.html,/输出空间 ℝ³/);
  assert.match(block.html,/左零空间 N\(Aᵀ\) · \(1, 0, 0\)/);
  assert.equal(refreshSpatialBlock(block),block);
  const svg=spaceSvg({items:[{type:'label',position:[1,2,0],text:'L'},{type:'label',position:[1,2,0],text:'R'}]});
  const coords=[...svg.matchAll(/<text [^>]*?x="([^"]+)" y="([^"]+)"/g)];
  assert.equal(coords.length,2);
  assert.notEqual(coords[0][2],coords[1][2]);
});

test('model-provided geometry uses its parameters and no question receives fixed examples',async()=>{
  const {learningVisualBlock,recoverInteractiveBlocks}=await import('../src/core/interactive-blocks.mjs');
  const body=[text('行空间和零空间正交。')];
  assert.deepEqual(recoverInteractiveBlocks(body,'介绍四大基本子空间'),body);
  const block=learningVisualBlock({t:'view',kind:'rankOne',matrix:[[1,2],[2,4]]});
  assert.equal(block.kind,'html');
  assert.match(block.html,/输入空间|输入/);
  const scene=learningVisualBlock({t:'view',kind:'scene',controls:[{id:'a',min:-3,max:3,value:2}],panels:[
    {title:'输入',items:[{type:'circle',x:80,y:90,bind:{x:'80+20*a'}}]},
    {title:'输出',items:[{type:'arrow',x:30,y:90,x2:130,y2:90,dx:70,bind:{x2:'130+20*a'}}]},
  ]});
  assert.equal(scene.paired,true);
  assert.match(scene.html,/scene-panels/);
  assert.match(scene.html,/data-parameter="a"/);
  assert.match(scene.html,/id="play"/);
});


test('replayed answers report actual visible body and figure without timing model completion again', async()=>{
  const html=await fs.readFile(new URL('../src/engine/template.html',import.meta.url),'utf8');
  const source=html.slice(html.indexOf('  const decodedPhotos='),html.indexOf('  function ready(thread='));
  const handlers={},events=[],frames=new Map(),timers=new Map();
  let now=200,ticket=0;
  const bounds={left:4,right:90,top:4,bottom:45,width:86,height:41};
  const svg={isConnected:true,checkVisibility:()=>true,getBoundingClientRect:()=>bounds,closest:()=>null};
  const body={...svg,textContent:'正文已画出'};
  const graphic={closest:()=>null,querySelector:selector=>selector==='svg,canvas,table'?svg:null};
  const root={querySelector:()=>null,querySelectorAll:selector=>selector==='.a-text'?[body]:[graphic]};
  const document={
    hidden:false,querySelector:()=>root,
    createTreeWalker:()=>{let first=true;return {nextNode(){if(!first)return false;first=false;this.currentNode={data:'正文',parentElement:{closest:()=>null}};return true;}};},
    createRange:()=>({selectNodeContents(){},getClientRects:()=>[bounds]}),
    addEventListener:(name,handler)=>{handlers[name]=handler;},
  };
  const context=vm.createContext({
    document,addEventListener:(name,handler)=>{handlers[name]=handler;},
    performance:{timeOrigin:1000,now:()=>now},CSS:{escape:value=>value},
    innerWidth:500,innerHeight:500,NodeFilter:{SHOW_TEXT:4},
    pendingElement:()=>null,qaById:()=>({id:'qa',taskId:'task',blocks:[{t:'view'}]}),arr:value=>value||[],
    setTimeout:fn=>{timers.set(++ticket,fn);return ticket;},clearTimeout:id=>timers.delete(id),
    requestAnimationFrame:fn=>{frames.set(++ticket,fn);return ticket;},cancelAnimationFrame:id=>frames.delete(id),
    fetch:async(_url,{body})=>events.push(JSON.parse(body)),
  });
  vm.runInContext(source+'\nobserveAnswerTiming({id:"qa",taskId:"task",requestId:"request",sentAt:1000,bodyCompletedAt:1100,streamState:"completed",observation:"replayed"});',context);
  assert.ok(!events.some(event=>Object.hasOwn(event,'firstVisibleBodyMs')));
  for(let frame=0;frame<2;frame++){
    now+=16;
    const current=[...frames.values()];frames.clear();
    current.forEach(run=>run());
  }
  const seen=events.at(-1);
  assert.equal(seen.firstVisibleBodyMs,232);
  assert.equal(seen.firstUsableVisualMs,232);
  assert.equal(seen.bodyObservation,'replayed');
  assert.equal(seen.visualObservation,'replayed');
  assert.equal(seen.visualState,'visible');
  assert.ok(!Object.hasOwn(seen,'bodyCompleteMs'));
  document.hidden=true;
  handlers.visibilitychange();
  assert.equal(timers.size,0);
});

test('streaming math holds a partial delimiter while completed equations and prices remain visible',async()=>{
  const context=vm.createContext({window:{}});
  vm.runInContext(await fs.readFile(new URL('../src/engine/math.js',import.meta.url),'utf8'),context);
  const prefix=context.window.StudyMath.streamPrefix;
  assert.equal(prefix('先看结论。\\n\\n$$\\nA='),'先看结论。\\n\\n');
  assert.equal(prefix('结论 $2+2$。'),'结论 $2+2$。');
  assert.equal(prefix('价格 $25。'),'价格 $25。');
  assert.equal(prefix('形式：\\(x^2'),'形式：');
});

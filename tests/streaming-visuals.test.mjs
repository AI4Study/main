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
  assert.equal(streamVisualPreview(htmlHead, 'interactive').kind, 'html');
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
  assert.match(inlineVisualInstruction, /文字是主体/);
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

test('the learning page places a placeholder where a figure request was made', async () => {
  const template = await fs.readFile(new URL('../src/engine/template.html', import.meta.url), 'utf8');
  assert.match(template, /view-fig v-pending/);
  assert.match(template, /正在绘图/);
  assert.match(template, /streamVisualPreview/);
  assert.match(template, /\.view-fig\.v-draw, \.view-fig\.v-chart, \.view-fig\.v-pending \{ background: #fff;/);
  assert.ok(template.includes('"t"\\s*:\\s*"(?:view|visual)"'), 'an inline drawing object also gets a placeholder while it streams');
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

test('an endpoint that rejects reasoning_effort is retried once without it and remembered', {timeout: 8000}, async t => {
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
  assert.equal(questionCalls, 2, 'one rejected attempt, one retry');
  assert.equal(bodies[0].reasoning_effort, 'low');
  assert.equal('reasoning_effort' in bodies[1], false);
});

test('a slow drawing is left out instead of holding the finished answer', {timeout: 12000}, async t => {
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
  assert.deepEqual(final.blocks.map(block => block.md || block.title), ['零空间的分量不会传到输出。', '拖动滑块观察输出。']);
  assert.equal(final.blocks.some(block => block.t === 'view'), false, 'an unfinished figure is not saved');
  assert.equal(drawingSignal?.aborted, true, 'the unfinished drawing was cancelled');
  await art.end().catch(() => {});
});

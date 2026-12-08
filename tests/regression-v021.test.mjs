import test from 'node:test';
import {isPlanPrompt,planReply,planResponse} from './plan-helper.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { complete } from '../src/core/provider.mjs';
import { ProviderVault } from '../src/core/credentials.mjs';
import { startLearningEngine } from '../src/engine/serve.mjs';
import { PromptStore } from '../src/core/prompt-store.mjs';
import { desktopHTTP, desktopHome } from '../src/desktop/http.mjs';

const baseConfig = { baseUrl: 'https://fake.test/v1', model: 'kimi-k3', apiKey: 'synthetic-regression-key', protocol: 'chat' };
const answerBlocks = [
  { t: 'text', md: 'SHARED-BODY-MARKER：正文必须保留。' },
  { t: 'view', kind: 'steps', title: 'FIGURE-TITLE-MARKER', alt: 'FIGURE-ALT-MARKER', steps: [{ md: '第一步说明' }, { md: '第二步说明' }], svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 200"><g data-step="1"><text x="20" y="50">第一步</text></g><g data-step="2"><text x="300" y="50" fill="var(--warn)">第二步</text></g></svg>' },
];

function readZipEntry(zip, wanted) {
  let offset = 0;
  while (offset + 30 <= zip.length && zip.readUInt32LE(offset) === 0x04034b50) {
    const method = zip.readUInt16LE(offset + 8);
    const size = zip.readUInt32LE(offset + 18);
    const nameLength = zip.readUInt16LE(offset + 26);
    const extraLength = zip.readUInt16LE(offset + 28);
    const name = zip.subarray(offset + 30, offset + 30 + nameLength).toString('utf8');
    const start = offset + 30 + nameLength + extraLength;
    const data = zip.subarray(start, start + size);
    if (name === wanted) return method === 8 ? zlib.inflateRawSync(data).toString('utf8') : data.toString('utf8');
    offset = start + size;
  }
  throw new Error('ZIP 中找不到 ' + wanted);
}

test('provider sends reasoning effort and honors configurable timeout', async t => {
  const timeout = t.mock.method(AbortSignal, 'timeout');
  const bodies = [];
  await complete({ ...baseConfig, reasoningEffort: 'low', timeoutSeconds: 240 }, { system: 's', user: 'u' }, async (_url, options) => {
    bodies.push(JSON.parse(options.body));
    return new Response(JSON.stringify({ choices: [{ message: { content: 'OK' } }] }));
  });
  await complete({ ...baseConfig, protocol: 'responses', reasoningEffort: 'max', timeoutSeconds: 240 }, { system: 's', user: 'u' }, async (_url, options) => {
    bodies.push(JSON.parse(options.body));
    return new Response(JSON.stringify({ output: [{ content: [{ text: 'OK' }] }] }));
  });
  assert.equal(bodies[0].reasoning_effort, 'low');
  assert.equal(bodies[1].reasoning.effort, 'max');
  assert.equal(bodies[1].reasoning_effort, undefined);
  assert.deepEqual(timeout.mock.calls.map(c => c.arguments[0]), [240000, 240000]);
});

test('provider vault persists advanced settings without exposing the API key', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'vibe-v021-vault-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const vault = new ProviderVault(root, { description: 'test', encrypt: x => Buffer.from(x).toString('base64'), decrypt: x => Buffer.from(x, 'base64').toString() });
  const pub = vault.save({ ...baseConfig, reasoningEffort: 'high', timeoutSeconds: '600' });
  assert.equal(pub.reasoningEffort, 'high');
  assert.equal(pub.timeoutSeconds, 600);
  assert.equal(pub.apiKey, undefined);
  assert.equal(vault.config().apiKey, baseConfig.apiKey);
  assert.equal(vault.config().reasoningEffort, 'high');
  assert.throws(() => vault.save({ reasoningEffort: 'extreme' }), /推理档位/);
  assert.throws(() => vault.save({ timeoutSeconds: 29 }), /30到900/);
  const stored = await fs.readFile(path.join(root, 'provider.json'), 'utf8');
  assert.ok(!stored.includes(baseConfig.apiKey));
});

test('v0.2.1 fixes pass through the real engine', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'vibe-v021-engine-'));
  const data = path.join(root, 'data');
  await fs.mkdir(path.join(data, 'sample', 'data', 'qa'), { recursive: true });
  await fs.writeFile(path.join(data, 'sample', 'topic.json'), JSON.stringify({ schema: 2, slug: 'sample', title: '回归主题', scope: '验证修复', createdAt: new Date().toISOString() }));
  await fs.writeFile(path.join(data, 'sample', 'data', 'qa', 'q1.json'), JSON.stringify({ id: 'q1', q: 'UNIQUE-QUESTION-TITLE', at: new Date().toISOString(), blocks: answerBlocks }));
  const requests = [];
  let summaryCalls = 0;
  const provider = {
    config: () => ({ ...baseConfig, reasoningEffort: 'low', timeoutSeconds: 240 }),
    public: () => ({ baseUrl: baseConfig.baseUrl, model: baseConfig.model, keySet: true, reasoningEffort: 'low', timeoutSeconds: 240 }),
    save: () => provider.public(),
  };
  const prompts = new PromptStore(root);
  const engine = await startLearningEngine({
    root: data, port: 0, token: 'v021-token', provider, readPrompt: id => prompts.read(id), homePage: desktopHome, onRequest: desktopHTTP(prompts, data),
    fetcher: async (_url, options) => {
      const body = JSON.parse(options.body);
      const prompt = body.messages?.[1]?.content || body.input || '';
      if (isPlanPrompt(prompt)) return new Response(JSON.stringify({choices:[{message:{content:planReply()}}]}),{headers:{'Content-Type':'application/json'}});
      requests.push({ prompt, body });
      let text;
      if (prompt.includes('你只扮演「')) text = JSON.stringify({ claim: '独立角色主张', premises: ['共同前提'], evidence: ['材料依据'], scope: '范围', uncertainty: '待核验' });
      else if (prompt.includes('写一份摘要')) text = '摘要版本' + (++summaryCalls);
      else if (prompt.includes('你是整理者')) text = JSON.stringify({ agreement: true, consensus: [{ point: 'MAP-ENTRY-CONTEXT', ids: ['humanities', 'science', 'practice'] }], premise: [], evidence: [], terms: [], open: [] });
      else if (prompt.includes('你继续扮演「')) text = '角色追问回答';
      else text = answerBlocks.map(b => JSON.stringify(b)).join('\n');
      return new Response(JSON.stringify({ choices: [{ message: { content: text } }] }), { headers: { 'content-type': 'application/json' } });
    },
  });
  t.after(async () => { await engine.close(); await fs.rm(root, { recursive: true, force: true }); });
  const get = url => fetch(engine.origin + url, { headers: { 'X-Vibe-Token': 'v021-token' } });
  const post = (url, body) => fetch(engine.origin + url, { method: 'POST', headers: { 'X-Vibe-Token': 'v021-token', Origin: engine.origin, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  let discussionId = '';

  await t.test('project materials and figure source survive discussion persistence', async () => {
    await post('/api/materials?slug=sample', { slug: 'sample', title: '共享材料', text: 'PROJECT-MATERIAL-MARKER' });
    const response = await post('/api/discuss', { question: '材料共享', mode: 'cross', material: '', origin: { slug: 'sample', qa: 'q1', thread: '', quote: '图中选文', figure: 2, step: 3 } });
    const rows = (await response.text()).trim().split('\n').map(JSON.parse);
    discussionId = rows.find(r => r.done)?.id;
    assert.ok(discussionId, JSON.stringify(rows));
    const d = JSON.parse(await fs.readFile(path.join(data, 'discussions', discussionId + '.json'), 'utf8'));
    assert.equal(d.origin.figure, 2);
    assert.equal(d.origin.step, 3);
    const roles = requests.filter(r => r.prompt.includes('你只扮演「'));
    assert.equal(roles.length, 2);
    assert.ok(roles.every(r => r.prompt.includes('PROJECT-MATERIAL-MARKER')));
    assert.ok(requests.every(r => r.body.reasoning_effort === 'low'));
  });

  await t.test('summary cache and explicit regeneration remain distinct', async () => {
    const first = await (await post('/api/discuss/summary', { id: discussionId })).json();
    const cached = await (await post('/api/discuss/summary', { id: discussionId })).json();
    const regenerated = await (await post('/api/discuss/summary', { id: discussionId, regenerate: true })).json();
    assert.equal(first.text, '摘要版本1');
    assert.equal(cached.text, '摘要版本1');
    assert.equal(regenerated.text, '摘要版本2');
    assert.equal(summaryCalls, 2);
  });

  await t.test('map follow-up carries bounded context and ordinary follow-up clears it', async () => {
    const context = 'MAP-ENTRY-CONTEXT ' + '长'.repeat(2500);
    const answer = await (await post('/api/followup', { id: discussionId, role: 'humanities', question: '为什么？', context })).json();
    assert.equal(answer.text, '角色追问回答');
    let d = JSON.parse(await fs.readFile(path.join(data, 'discussions', discussionId + '.json'), 'utf8'));
    assert.equal(d.followups.at(-1).context.length, 2000);
    assert.ok(requests.at(-1).prompt.includes('MAP-ENTRY-CONTEXT'));
    await post('/api/followup', { id: discussionId, role: 'humanities', question: '普通追问' });
    d = JSON.parse(await fs.readFile(path.join(data, 'discussions', discussionId + '.json'), 'utf8'));
    assert.equal(d.followups.at(-1).context, undefined);
    assert.ok(!requests.at(-1).prompt.includes('【学习者指向的地图条目】'));
  });

  await t.test('quick branch stays under its source before and after retention, including legacy data', async () => {
    const branch = await (await post('/api/branch/keep', { slug: 'sample', discussionId, role: 'humanities', quote: '图中选文', question: '讲懂这个分支', blocks: [{ t: 'text', md: 'BRANCH-BODY-MARKER' }] })).json();
    const file = path.join(data, 'sample', 'data', 'qa', branch.qa + '.json');
    const qa = JSON.parse(await fs.readFile(file, 'utf8'));
    assert.equal(qa.origin.sourceQa, 'q1');
    assert.equal(qa.origin.sourceThread, '');
    assert.equal(qa.origin.figure, 2);
    assert.equal(qa.origin.step, 3);
    let tree = (await (await get('/api/tree?slug=sample')).json()).pages;
    assert.equal(tree.find(p => p.id === branch.thread).parent, '');
    qa.retention = 'kept';
    const put = await fetch(engine.origin + '/sample/api/doc?path=qa/' + branch.qa, { method: 'PUT', headers: { 'X-Vibe-Token': 'v021-token', Origin: engine.origin, 'Content-Type': 'application/json' }, body: JSON.stringify(qa) });
    assert.equal(put.status, 200);
    tree = (await (await get('/api/tree?slug=sample')).json()).pages;
    assert.equal(tree.find(p => p.id === branch.thread).parent, '');
    await fs.writeFile(path.join(data, 'sample', 'data', 'qa', 'legacy.json'), JSON.stringify({ id: 'legacy', q: '旧分支', at: new Date().toISOString(), thread: 'legacy-thread', retention: 'kept', origin: { discussionId, quote: '旧数据' }, blocks: [{ t: 'text', md: '旧分支正文' }] }));
    tree = (await (await get('/api/tree?slug=sample')).json()).pages;
    assert.equal(tree.find(p => p.id === 'legacy-thread').parent, '');
  });

  await t.test('outline and narrative exports differ only by question scaffolding', async () => {
    const outlineResponse = await get('/api/export?slug=sample&format=html&structure=outline');
    const outline = await outlineResponse.text();
    const narrativeResponse = await get('/api/export?slug=sample&format=html&structure=narrative');
    const narrative = await narrativeResponse.text();
    assert.ok(outline.includes('UNIQUE-QUESTION-TITLE'));
    assert.ok(!narrative.includes('UNIQUE-QUESTION-TITLE'));
    for (const html of [outline, narrative]) {
      assert.ok(html.includes('SHARED-BODY-MARKER'));
      assert.ok(html.includes('FIGURE-TITLE-MARKER'));
      assert.ok(html.includes('data-step'));
    }
    assert.ok(decodeURIComponent(narrativeResponse.headers.get('content-disposition')).includes('连贯讲义'));
    const outlineZip = Buffer.from(await (await get('/api/export?slug=sample&format=md&structure=outline')).arrayBuffer());
    const narrativeZipResponse = await get('/api/export?slug=sample&format=md&structure=narrative');
    const narrativeZip = Buffer.from(await narrativeZipResponse.arrayBuffer());
    const outlineMd = readZipEntry(outlineZip, '讲义.md');
    const narrativeMd = readZipEntry(narrativeZip, '讲义.md');
    assert.ok(outlineMd.includes('### UNIQUE-QUESTION-TITLE'));
    assert.ok(!narrativeMd.includes('UNIQUE-QUESTION-TITLE'));
    for (const md of [outlineMd, narrativeMd]) {
      assert.ok(md.includes('SHARED-BODY-MARKER'));
      assert.ok(md.includes('figures/f1.svg'));
      assert.ok(md.includes('1. 第一步说明'));
    }
    assert.ok(decodeURIComponent(narrativeZipResponse.headers.get('content-disposition')).includes('连贯讲义'));
    assert.equal((await get('/api/export?slug=sample&format=html&structure=unknown')).status, 400);
  });
});

test('front-end wiring preserves quick context, restores figure steps and defines SVG colors', async () => {
  const read = name => fs.readFile(new URL('../src/' + name, import.meta.url), 'utf8');
  const [shared, shell, template, discuss, standalone] = await Promise.all([read('desktop/shared.js'), read('engine/shell.js'), read('engine/template.html'), read('engine/discuss.html'), read('engine/standalone.mjs')]);
  for (const [source, base, model, key] of [[shared, 'for="base"', 'for="model"', 'for="key"'], [shell, 'id="app-base"', 'id="app-model"', 'id="app-key"']]) {
    assert.ok(source.indexOf(base) < source.indexOf(model));
    assert.ok(source.indexOf(model) < source.indexOf(key));
    assert.ok(source.includes('reasoningEffort'));
    assert.ok(source.includes('timeoutSeconds'));
  }
  assert.match(discuss, /function hideQuick\([^)]*\) \{\s*window\.ChatHistory\.showSideAnswer\(\$\('quick'\),false\)/);
  assert.match(discuss, /function loadQuickSessions\([^\n]+\)[\s\S]+result\.sessions/);
  assert.ok(discuss.includes('id="quick-retry"'));
  assert.ok(discuss.includes('data-map-follow'));
  assert.ok(discuss.includes("'i=' + origin.figure"));
  assert.ok(template.includes("figure:info.figure,step:info.step"));
  assert.ok(template.includes("S.stepAt[qa + ':' + fig] = step - 1"));
  assert.ok(template.includes('originChildrenOn'));
  for (const source of [template, discuss, standalone]) for (const name of ['--warn:', '--marker:', '--ok:', '--r-causes:', '--r-contrast:']) assert.ok(source.includes(name), name);
});

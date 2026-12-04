import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { desktopHome, desktopHTTP } from '../src/desktop/http.mjs';
import { PromptStore } from '../src/core/prompt-store.mjs';
import { startLearningEngine } from '../src/engine/serve.mjs';
import { standaloneHTML } from '../src/engine/standalone.mjs';

test('chat math keeps currency and code literal and works with embedded offline fonts', async () => {
  const browser = vm.createContext({console,DOMPurify:{sanitize:html=>html}});
  browser.window = browser;
  for (const file of ['vendor/marked.min.js','vendor/katex/katex.min.js','math.js']) {
    vm.runInContext(await fs.readFile(new URL('../src/engine/'+file,import.meta.url),'utf8'),browser);
  }
  const markdown = [
    '# 公式',
    '',
    '先看 $x^2$ 和 \\(u+v\\)。',
    '',
    '$$\\frac{1}{2}$$',
    '',
    '\\[',
    'a^2+b^2=c^2',
    '\\]',
    '',
    '价格 $20 and $30。代码 ' + '\x60$f(x)$\x60' + '。',
    '\x60\x60\x60tex',
    '$保留$',
    '\x60\x60\x60',
  ].join('\n');
  const body = browser.StudyMath.markdown(markdown);
  assert.match(body,/<h2>公式<\/h2>/);
  assert.equal((body.match(/class="katex"/g)||[]).length,4);
  assert.equal((body.match(/class="katex-display"/g)||[]).length,2);
  assert.match(body,/\$20 and \$30。代码 <code>\$f\(x\)\$<\/code>/);
  assert.match(body,/<code class="language-tex">\$保留\$/);
  assert.match(browser.StudyMath.inline('$\\invalidcontrol$'),/math-source/);
  assert.doesNotMatch(browser.StudyMath.formula('\\href{https://example.test}{x}',false,''),/<a\b/);

  const offline = standaloneHTML({title:'公式',groups:[{items:[{q:'例子',blocks:[{t:'text',md:markdown}]}]}]});
  assert.match(offline,/font-src data:/);
  assert.match(offline,/data:font\/woff2;base64,/);
  assert.doesNotMatch(offline,/url\(fonts\//);
  assert.match(offline,/window\.StudyMath/);
});

test('mixed history opens saved records and tracks a first learning answer started before navigation', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(),'study-chat-history-'));
  const tasks = new PromptStore(root);
  const now = new Date().toISOString();
  const discussions = path.join(root,'discussions');
  await fs.mkdir(discussions);
  for (let index=0; index<55; index++) {
    await fs.writeFile(path.join(discussions,'saved-'+index+'.json'),JSON.stringify({
      id:'saved-'+index, question:'历史探讨 '+index, createdAt:now, mode:'cross',
    }));
  }
  const provider = {
    config:()=>({baseUrl:'https://example.test/v1',model:'test',apiKey:'fake-key',protocol:'chat'}),
    public:()=>({model:'test',keySet:true}),
  };
  let release;
  const paused = new Promise(resolve=>{release=resolve;});
  const engine = await startLearningEngine({
    root, port:0, provider, homePage:desktopHome, onRequest:desktopHTTP(tasks,root), readPrompt:id=>tasks.read(id),
    fetcher:async (_url,options) => {
      const prompt = JSON.parse(options.body).messages.at(-1).content;
      if (prompt.includes('断线模拟')) return new Response('{"error":{"message":"denied"}}',{status:401});
      await paused;
      return Response.json({choices:[{message:{content:JSON.stringify({t:'text',md:'第一步用一个例子解释。'})}}]});
    },
  });
  t.after(async () => {
    release();
    await engine.close();
    await fs.rm(root,{recursive:true,force:true});
  });
  const get = route => fetch(engine.origin+route);
  const post = (route,body) => fetch(engine.origin+route,{
    method:'POST', headers:{Origin:engine.origin,'Content-Type':'application/json'},body:JSON.stringify(body),
  });
  const read = async route => (await get(route)).json();
  assert.doesNotMatch(await (await get('/learn/')).text(),/data-workspace|factory-form|tasks\.js/);
  assert.equal((await read('/api/chat-history?limit=20&page=3')).records.length,15);
  const match = await read('/api/chat-history?q='+encodeURIComponent('历史探讨 54'));
  assert.deepEqual(match.records.map(record=>record.url),['/discuss/saved-54/']);

  const response = await post('/api/new',{q:'记录中的学习问题',guided:true,background:true});
  assert.equal(response.status,202);
  const {slug,taskId} = await response.json();
  const url = '/'+slug+'/';
  assert.ok((await read('/api/chat-history?status=1')).active.includes(url));
  const history = await read('/api/chat-history?q='+encodeURIComponent('记录中的学习问题'));
  assert.ok(history.records.some(record=>record.url===url && record.mode==='learning'));
  release();
  const stream = await (await get('/api/tasks/'+taskId+'/stream')).text();
  assert.equal(JSON.parse(stream.trim().split('\n').at(-1)).done,true);
  assert.ok(!(await read('/api/chat-history?status=1')).active.includes(url));

  const interrupted = await (await post('/api/new',{q:'断线模拟',guided:true,background:true})).json();
  await (await get('/api/tasks/'+interrupted.taskId+'/stream')).text();
  const qaDir = path.join(root,interrupted.slug,'data','qa');
  const [name] = await fs.readdir(qaDir);
  const qa = JSON.parse(await fs.readFile(path.join(qaDir,name),'utf8'));
  assert.equal(qa.taskId,interrupted.taskId);
  assert.equal(qa.interrupted,true);
  assert.deepEqual(qa.blocks,[]);
});

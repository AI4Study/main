import test from 'node:test';import assert from 'node:assert/strict';
import fs from 'node:fs/promises';import os from 'node:os';import path from 'node:path';import vm from 'node:vm';
import {interactiveBlock,recoverInteractiveBlocks} from '../src/core/interactive-blocks.mjs';
import {guidedInstruction,guideOptions} from '../src/engine/learning-workflow.mjs';
import {startLearningEngine} from '../src/engine/serve.mjs';
import {quickBlocks} from '../src/core/quick-session.mjs';
import {unzipSync,strFromU8} from 'fflate';
import {importProjectArchive} from '../src/core/project-archive.mjs';
import navigation from '../electron/navigation.cjs';

const demo='<!doctype html><html><body><button id="add">点我</button><output id="n">0</output><script>add.onclick=()=>n.textContent=Number(n.textContent)+1;</script></body></html>';
const page={t:'view',kind:'html',title:'注意力演示',alt:'点击词块观察示意权重',html:demo};
const relation={t:'visual',kind:'relation',title:'注意力关系图',alt:'点击概念查看联系',nodes:[{id:'q',label:'查询',detail:'当前要寻找什么信息。'},{id:'k',label:'键',detail:'用于和查询比较。'},{id:'v',label:'值',detail:'按权重汇总的信息。'}],links:[{from:'q',to:'k',label:'比较'},{from:'k',to:'v',label:'决定权重'}]};
test('interactive pages survive normalization and quick branch retention; source-only requests stay literal',()=>{
 assert.equal(interactiveBlock(page).html,demo);assert.equal(interactiveBlock({...page,html:'x'.repeat(120001)}),null);
 const blocks=[{t:'text',md:'观察词块。\n\n```html\n'+demo+'\n```\n\n点击后比较。'}];
 const recovered=recoverInteractiveBlocks(blocks,'来一个可以点击的html，展示功能');assert.equal(recovered[1].kind,'html');assert.equal(recovered[1].html,demo);assert.equal(recovered[2].md,'点击后比较。');
 assert.deepEqual(recoverInteractiveBlocks(blocks,'只展示源码，不要运行'),blocks);
 assert.equal(quickBlocks([page])[0].html,demo);
});
test('the preview is a separate sandbox document with no parent origin or network fetch permission',async()=>{
 const b=vm.createContext({window:{}});vm.runInContext(await fs.readFile(new URL('../src/engine/interactive-page.js',import.meta.url),'utf8'),b);
 const html=b.window.InteractivePage.render({...page,html:demo+'<meta http-equiv="refresh" content="0;url=https://bad.invalid">'});
 assert.match(html,/sandbox="allow-scripts"/);assert.doesNotMatch(html,/allow-same-origin|allow-top-navigation|allow-popups/);assert.match(html,/connect-src &amp;#39;none&amp;#39;/);assert.match(html,/srcdoc="&lt;!doctype/);assert.doesNotMatch(html,/http-equiv=&quot;refresh/);assert.doesNotMatch(html,/<script>/);
 let blocked=0;navigation.guardSubframeNavigation({isMainFrame:false,url:'https://fixture.invalid',preventDefault(){blocked++;}});assert.equal(blocked,1);
 navigation.guardSubframeNavigation({isMainFrame:true,url:'https://fixture.invalid',preventDefault(){blocked++;}});assert.equal(blocked,1,'main-window link handling is preserved');
});
test('guided requests keep concise answers while specifying the actual teaching action and interactive output',()=>{
 assert.match(guidedInstruction('hint','目标'),/只给一条能操作的提示.*暂不揭晓/);
 assert.match(guidedInstruction('respond','目标'),/具体理解或误区.*重试/);
 assert.match(guidedInstruction('next','目标'),/跳过不等于已经掌握/);
 assert.match(guidedInstruction('goal','目标'),/只更新当前学习分支/);
 assert.match(guidedInstruction('start','目标'),/"kind":"html"/);assert.match(guidedInstruction('start','目标'),/data-visual-step/);
 assert.match(guidedInstruction('start','目标'),/不为后面的选项故意把答案留一半/);
  assert.equal(guideOptions([{t:'guide',options:[{label:'先给一条提示让我尝试',prompt:'先给提示',action:'hint'}]}]).options[0].action,'hint');
});
test('interactive replies save, reopen, export and import without an extra model call; legacy HTML answers preview too',async t=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'yiwen-interactive-'));let calls=0;const prompts=[];
 await fs.mkdir(path.join(root,'lesson'),{recursive:true});await fs.writeFile(path.join(root,'lesson/topic.json'),JSON.stringify({slug:'lesson',guided:true,title:'注意力学习'}));
 const engine=await startLearningEngine({root,port:0,provider:{config:()=>({baseUrl:'https://fixture.invalid',model:'fixture',apiKey:'fake'})},fetcher:async(_url,options)=>{
  calls++;const input=JSON.parse(options.body).messages;prompts.push(input.at(-1).content);
  const graph=prompts.at(-1).includes('【他现在问】\n用思维图');
  const blocks=prompts.at(-1).startsWith('【学习地图后台整理】')?[]:[{t:'text',md:'先点击“小猫”，再比较与“它”的关系。'},graph?relation:page,{t:'guide',bridge:'权重变化后可以继续比较：',options:[{label:'把提问词换成小狗，比较注意力的变化',description:'沿用刚才的句子，观察不同提问词对同一组词的分配。',prompt:'换成小狗会怎样？'}]}];
  return Response.json({choices:[{message:{content:blocks.map(o=>JSON.stringify(o)).join('\n')}}]});
 }});t.after(async()=>{await engine.close();await fs.rm(root,{recursive:true,force:true});});
 const post=(url,body)=>fetch(engine.origin+url,{method:'POST',headers:{Origin:engine.origin,'Content-Type':'application/json'},body:JSON.stringify(body)});
 const r=await post('/lesson/api/ask',{question:'来一个可以点击的HTML演示注意力。',qa:{id:'demo'}}),events=(await r.text()).trim().split('\n').map(JSON.parse),end=events.at(-1);
 assert.equal(end.done,true,JSON.stringify(end));assert.equal(end.blocks[1].html,demo);assert.match(end.guideBridge,/权重/);
 let saved=JSON.parse(await fs.readFile(path.join(root,'lesson/data/qa/demo.json')));assert.equal(saved.blocks[1].html,demo);
 const before=calls,exported=await post('/lesson/api/answer-html',{ids:['demo'],interactive:true});assert.equal(exported.status,200);assert.equal(calls,before,'an existing demo must not cause a second generation');
 const html=await exported.text();assert.match(html,/InteractivePage/);assert.match(html,/frame-src 'self' about:/);assert.ok(html.includes('\\u003cbutton'));assert.doesNotMatch(html,/<script>add\.onclick/);
 await fs.writeFile(path.join(root,'lesson/data/qa/legacy.json'),JSON.stringify({id:'legacy',q:'来一个可以点击的html，展示功能',blocks:[{t:'text',md:'```html\n'+demo+'\n```'}]}));
 const old=await(await fetch(engine.origin+'/lesson/api/doc?path=qa/legacy')).json();assert.equal(old.data.blocks[0].kind,'html');
 // The saved source remains unchanged; export performs the same recovery.
 const oldPage=await(await fetch(engine.origin+'/lesson/api/answer-html?id=legacy')).text();assert.match(oldPage,/"kind":"html"/);
 const zip=await(await fetch(engine.origin+'/api/project/zip?slug=lesson')).arrayBuffer(),files=unzipSync(new Uint8Array(zip));assert.ok(Object.keys(files).some(k=>k.endsWith('index.html')));assert.ok(Object.values(files).some(v=>strFromU8(v).includes('"kind": "html"')));
 const archive=path.join(root,'test.zip'),importRoot=path.join(root,'imported');await fs.writeFile(archive,Buffer.from(zip));const imported=await importProjectArchive(archive,importRoot);
 const importedQA=JSON.parse(await fs.readFile(path.join(importRoot,imported.slug,'data/qa/demo.json')));assert.equal(importedQA.blocks[1].html,demo);
 const graphResponse=await post('/lesson/api/ask',{question:'用思维图展示查询、键、值的关系。',qa:{id:'graph'}}),graphEvents=(await graphResponse.text()).trim().split('\n').map(JSON.parse),graphBlock=graphEvents.at(-1).blocks.find(b=>b.t==='view');
 assert.equal(graphBlock.kind,'steps');assert.match(graphBlock.svg,/data-visual-step/);assert.match(graphBlock.svg,/查询/);assert.equal(graphBlock.steps.length,4);
 const graphPage=await(await fetch(engine.origin+'/lesson/api/answer-html?id=graph')).text();assert.match(graphPage,/注意力关系图/);assert.match(graphPage,/data-visual-step/);
 const markdown=await(await fetch(engine.origin+'/api/export?slug=lesson&format=md')).arrayBuffer(),mdFiles=unzipSync(new Uint8Array(markdown));assert.ok(Object.keys(mdFiles).some(k=>k.endsWith('.html')));assert.match(strFromU8(mdFiles['讲义.md']),/打开互动演示/);
 assert.ok(prompts.some(p=>p.includes('"kind":"html"')));void old;
});

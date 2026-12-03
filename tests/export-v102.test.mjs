import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs/promises';import path from 'node:path';import os from 'node:os';import vm from 'node:vm';import {unzipSync,strFromU8} from 'fflate';
import {startLearningEngine} from '../src/engine/serve.mjs';import {importProject} from '../src/core/project-import.mjs';import {standaloneHTML} from '../src/engine/standalone.mjs';
const svg=(label)=>'<svg viewBox="0 0 500 120"><text x="10" y="40">'+label+'</text></svg>';
const data=html=>JSON.parse(html.match(/<script id="doc-data" type="application\/json">([\s\S]*?)<\/script>/)[1]);
test('export preserves exploration paths and offline reading while excluding every temporary QA',async t=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'yiwen-export-')),dir=path.join(root,'sample');
 const write=async(p,v)=>{await fs.mkdir(path.dirname(path.join(root,p)),{recursive:true});await fs.writeFile(path.join(root,p),JSON.stringify(v));};
 await write('sample/topic.json',{schema:2,slug:'sample',title:'导出验收',scope:'测试目录、分叉与迁移'});
 const qa=(id,more)=>write('sample/data/qa/'+id+'.json',{id,q:id,at:'2026-12-03T00:00:00Z',blocks:[{t:'text',md:'BODY-'+id}],...more});
 await qa('main',{q:'MAIN-QUESTION',blocks:[{t:'text',md:'## 第一章\n\n主线原文内容。\n\n### 第一个概念'},{t:'view',kind:'steps',title:'旧版逐帧图',steps:[{md:'第一个阶段',svg:svg('FRAME-ONE')},{md:'第二个阶段',svg:svg('FRAME-TWO')}]},{t:'view',kind:'draw',title:'损坏的图',alt:'原本应有一张电路图',svg:'<svg><g>'}]});
 await qa('temp',{thread:'temp-page',retention:'temporary',anchor:{qa:'main',text:'TEMP-PRIVATE-QUOTE'},blocks:[{t:'text',md:'TEMP-PRIVATE-HEAD'}]});
 await qa('temp-follow',{thread:'temp-page',blocks:[{t:'text',md:'TEMP-PRIVATE-FOLLOWUP'}]});
 await qa('nested-temp',{thread:'nested-page',retention:'kept',anchor:{qa:'temp-follow',text:'TEMP-PRIVATE-NESTED'}});
 await qa('kept',{thread:'kept-page',retention:'kept',anchor:{qa:'main',text:'主线原文内容。'},blocks:[{t:'text',md:'## 第二章\n\n保留分支内容'}]});
 await qa('summary',{kind:'summary',origin:{discussionId:'saved-discussion',quote:'讨论依据的原文',sourceQa:'main',figure:1,step:2},blocks:[{t:'text',md:'SAVED-SUMMARY'}]});
 await write('discussions/saved-discussion.json',{id:'saved-discussion',question:'电路分歧讨论',origin:{slug:'sample',qa:'main',quote:'主线原文内容。'},statements:[{name:'理科视角',claim:'DISCUSSION-CLAIM',premises:['条件'],evidence:['证据']}],followups:[{question:'为什么',text:'DISCUSSION-FOLLOWUP'}],summary:'SAVED-SUMMARY',integrations:[{slug:'sample',qa:'summary',kind:'summary'},{slug:'another',qa:'private',project:'OTHER-PROJECT-PRIVATE'}]});
 await write('discussions/temporary-discussion.json',{id:'temporary-discussion',question:'TEMP-DISCUSSION-PRIVATE',origin:{slug:'sample',qa:'temp-follow',thread:'temp-page'},statements:[]});
 const engine=await startLearningEngine({root,port:0});t.after(async()=>{await engine.close();await fs.rm(root,{recursive:true,force:true});});
 const get=u=>fetch(engine.origin+u);let exported;
 await t.test('HTML and Markdown preserve source quote, step location and local discussion appendix',async()=>{
  for(const structure of ['outline','narrative']){
   const html=await(await get('/api/export?slug=sample&format=html&structure='+structure)).text();const d=data(html);const items=d.groups.flatMap(g=>g.items),source=items.find(i=>i.qaId==='main'),branch=items.find(i=>i.qaId==='kept'),summary=items.find(i=>i.qaId==='summary');
   assert.equal(branch.provenance.quote,'主线原文内容。');assert.equal(branch.provenance.source,source.id);assert.equal(summary.provenance.figure,2);assert.equal(summary.provenance.step,2);assert.ok(d.groups.some(g=>g.id===summary.provenance.discussion));assert.ok(html.includes('DISCUSSION-CLAIM'));assert.ok(html.includes('DISCUSSION-FOLLOWUP'));assert.ok(!html.includes('TEMP-PRIVATE'));assert.ok(!html.includes('OTHER-PROJECT-PRIVATE'));
   const z=unzipSync(new Uint8Array(await(await get('/api/export?slug=sample&format=md&structure='+structure)).arrayBuffer())),md=strFromU8(z['讲义.md']);assert.match(md,/原文选段：主线原文内容/);assert.match(md,/查看对应讨论记录/);assert.match(md,/图 2 · 第 2 步/);assert.match(md,/图解未能显示/);assert.equal(Object.keys(z).filter(n=>n.endsWith('.svg')).length,2);assert.match(strFromU8(z['figures/f2.svg']),/FRAME-TWO/);
  }
 });
 await t.test('project ZIP omits temporary thread followups, nested pages and their discussions without modifying originals',async()=>{
  exported=unzipSync(new Uint8Array(await(await get('/api/project/zip?slug=sample')).arrayBuffer()));const names=Object.keys(exported);assert.ok(names.includes('sample/index.html'));assert.ok(!names.some(n=>/temp|nested-temp/.test(n)));for(const b of Object.values(exported))assert.ok(!strFromU8(b).includes('TEMP-PRIVATE'));assert.ok(!names.includes('sample/discussions/temporary-discussion.json'));assert.ok(await fs.stat(path.join(dir,'data/qa/temp-follow.json')));
 });
 await t.test('ZIP index is self-contained and embedded scripts compile; figures keep both frames',async()=>{
  const html=strFromU8(exported['sample/index.html']);for(const m of html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)){if(!m[0].startsWith('<script id="doc-data"'))new vm.Script(m[1]);}
  assert.match(html,/FRAME-ONE/);assert.match(html,/FRAME-TWO/);assert.match(html,/connect-src 'none'/);assert.ok(!/<script[^>]+src=/.test(html));assert.ok(!/127\.0\.0\.1/.test(html));
 });
 await t.test('exported ZIP can still be imported and discussion references are repaired',async()=>{
  const unpacked=path.join(root,'unpacked');for(const [n,b]of Object.entries(exported)){const p=path.join(unpacked,n);await fs.mkdir(path.dirname(p),{recursive:true});await fs.writeFile(p,b);}
  const imported=await importProject(path.join(unpacked,'sample'),root);assert.ok(await fs.stat(path.join(root,imported.slug,'data/qa/kept.json')));assert.equal(await fs.stat(path.join(root,imported.slug,'data/qa/temp-follow.json')).then(()=>true,()=>false),false);const q=JSON.parse(await fs.readFile(path.join(root,imported.slug,'data/qa/summary.json')));assert.notEqual(q.origin.discussionId,'saved-discussion');
 });
});
test('single untitled item retains real chapter headings for the offline directory',()=>{
 const html=standaloneHTML({title:'单页',groups:[{title:'',items:[{q:'',blocks:[{t:'text',md:'## 第一章\n内容\n\n## 第二章\n内容'}]}]}]});assert.equal(data(html).groups.length,1);assert.match(html,/第一章/);assert.match(html,/第二章/);new vm.Script([...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].at(-1)[1]);
});
test('learning, discussion and legacy web templates inline the diagram guard without syntax errors',async()=>{
 const {renderTopic}=await import('../src/engine/render.mjs');const {renderTopic:legacy}=await import('../web/render.mjs');const root=await fs.mkdtemp(path.join(os.tmpdir(),'yiwen-template-'));
 try{await fs.writeFile(path.join(root,'topic.json'),JSON.stringify({slug:'sample',title:'测试'}));for(const html of [renderTopic(root),legacy(root)]){assert.ok(!html.includes('__DIAGRAM_SCRIPT__'));assert.ok(html.includes('window.Diagram='));for(const m of html.matchAll(/<script>([\s\S]*?)<\/script>/g))new vm.Script(m[1]);}}finally{await fs.rm(root,{recursive:true,force:true});}
});

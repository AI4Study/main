import test from 'node:test';
import assert from 'node:assert/strict';
import {isPlanPrompt,planReply,planResponse} from './plan-helper.mjs';

import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {unzipSync,strFromU8} from 'fflate';
import {discussionVoice} from '../src/core/discussion-source.mjs';
import {discussionDownload,discussionSnapshot} from '../src/engine/discussion-export.mjs';
import {startLearningEngine} from '../src/engine/serve.mjs';
import {importProject} from '../src/core/project-import.mjs';

const discussion={id:'d1',mode:'cross',question:'AI是什么',status:'completed',statements:[{id:'science',name:'理科视角',claim:'以任务表现为依据。',evidence:['测量任务边界。']}],map:{recap:'主持人总结独特线索：比较界定条件，再检查依据。'},rounds:[{id:'r1',question:'再谈边界',statements:[],map:{recap:'后续主持人总结：测量范围需要单独说明。'}}],provider:{apiKey:'NEVER-EXPORT-PROVIDER'}};
test('moderator and later-round selections resolve the actual source while exports omit unretained quick sessions',()=>{
 assert.match(discussionVoice(discussion,'moderator','后续主持人总结').claim,/测量范围/);assert.equal(discussionVoice(discussion,'missing'),null);
 const sessions=[{id:'kept',role:'moderator',text:'主持人总结独特线索',retention:'kept',turns:[{question:'继续解释',blocks:[{t:'text',md:'KEPT-SIDE-CONTENT'}]}]},{id:'temp',role:'science',retention:'temporary',turns:[{question:'临时',blocks:[{t:'text',md:'TEMP-SIDE-SECRET'}]}]}];
 const snapshot=discussionSnapshot(discussion,sessions);assert.equal(snapshot.pages.length,2);assert.ok(snapshot.qas.some(q=>q.anchor?.text==='主持人总结独特线索'));
 const html=discussionDownload(discussion,sessions,'html').data;assert.match(html,/KEPT-SIDE-CONTENT/);assert.match(html,/主持人总结独特线索/);assert.match(html,/后续主持人总结/);assert.doesNotMatch(html,/TEMP-SIDE-SECRET|NEVER-EXPORT-PROVIDER/);
 for(const format of ['zip','md']){const files=unzipSync(discussionDownload(discussion,sessions,format).data),text=Object.values(files).map(bytes=>strFromU8(bytes)).join('\n');assert.match(text,/KEPT-SIDE-CONTENT/);assert.doesNotMatch(text,/TEMP-SIDE-SECRET|NEVER-EXPORT-PROVIDER/);if(format==='zip'){assert.ok(files['index.html']);assert.ok(files['topic.json']);}}
});
test('moderator quick questions preserve source context and retention controls map/export membership without a model call',async t=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'yiwen-discussion-workspace-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));await fs.mkdir(path.join(root,'discussions'));await fs.writeFile(path.join(root,'discussions/d1.json'),JSON.stringify(discussion));let calls=0;
 const engine=await startLearningEngine({root,port:0,provider:{config:()=>({baseUrl:'https://fixture.invalid',model:'fixture',apiKey:'fixture'})},fetcher:async(_url,options)=>{
  const prompt=JSON.parse(options.body).messages.at(-1).content;
  if(isPlanPrompt(prompt))return planResponse();
  calls++;assert.match(prompt,/主持人总结独特线索/);assert.match(prompt,/比较界定条件/);
  return Response.json({choices:[{message:{content:JSON.stringify({t:'text',md:'MODERATOR-FOLLOW-TEXT'})}}]});
 }});t.after(()=>engine.close());
 const send=(url,body,method='POST')=>fetch(engine.origin+url,{method,headers:{Origin:engine.origin,'Content-Type':'application/json'},body:JSON.stringify(body)});
 const response=await send('/api/quicklearn',{discussionId:'d1',sessionId:'side1',role:'moderator',selection:'主持人总结独特线索',question:'这个界定条件是什么意思？'});assert.equal(response.status,200);assert.equal(calls,1);
 const url='/api/discuss/quick-sessions?id=d1';let sessions=await(await fetch(engine.origin+url)).json();assert.equal(sessions.sessions[0].retention,'temporary');
 const before=await(await fetch(engine.origin+'/api/discuss/export?id=d1&format=html')).text();assert.doesNotMatch(before,/MODERATOR-FOLLOW-TEXT/);
 assert.equal((await send(url,{sessionId:'side1',retention:'kept'},'PATCH')).status,200);
 const after=await(await fetch(engine.origin+'/api/discuss/export?id=d1&format=html')).text();assert.match(after,/MODERATOR-FOLLOW-TEXT/);assert.equal(calls,1);
 const expanded=await(await send('/api/quicklearn/carry',{discussionId:'d1',sessionId:'side1',mode:'branch'})).json();assert.ok(expanded.thread);assert.ok(expanded.slug);
 const topic=JSON.parse(await fs.readFile(path.join(root,expanded.slug,'topic.json')));assert.equal(topic.guided,true);
 const qa=JSON.parse(await fs.readFile(path.join(root,expanded.slug,'data/qa',expanded.qa+'.json')));assert.equal(qa.origin.role,'moderator');assert.match(qa.origin.quote,/主持人总结独特线索/);
 assert.equal((await send(url,{sessionId:'side1',retention:'bad'},'PATCH')).status,400);
 assert.equal((await fetch(engine.origin+'/api/discuss/export?id=missing&format=html')).status,404);
 assert.equal((await send('/api/quicklearn',{discussionId:'d1',sessionId:'bad',role:'missing',selection:'任意',question:'解释'})).status,400);
});

test('discussion ZIP imports as a guided learning project with retained source-linked branches',async t=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'yiwen-discussion-import-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));const source=path.join(root,'unpacked');await fs.mkdir(source);
 const sessions=[{id:'s1',role:'moderator',text:'主持人总结独特线索',retention:'kept',turns:[{question:'继续学',blocks:[{t:'text',md:'保留的结论'}]}]}];
 const files=unzipSync(discussionDownload(discussion,sessions,'zip').data);for(const [name,bytes] of Object.entries(files)){const file=path.join(source,name);await fs.mkdir(path.dirname(file),{recursive:true});await fs.writeFile(file,bytes);}
 const target=path.join(root,'imported'),result=await importProject(source,target),topic=JSON.parse(await fs.readFile(path.join(target,result.slug,'topic.json')));assert.equal(topic.guided,true);
 const records=await fs.readdir(path.join(target,result.slug,'data/qa'));const qas=await Promise.all(records.map(async name=>JSON.parse(await fs.readFile(path.join(target,result.slug,'data/qa',name)))));assert.ok(qas.some(q=>q.thread&&q.anchor?.text==='主持人总结独特线索'));assert.ok(files['index.html']);
});

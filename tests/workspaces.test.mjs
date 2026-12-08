import test from 'node:test';
import assert from 'node:assert/strict';
import {isPlanPrompt,planReply,planResponse} from './plan-helper.mjs';

import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {WorkspaceStore,workspaceFilesRoot} from '../src/core/workspaces.mjs';
import {FileStore} from '../src/core/files.mjs';
import {startLearningEngine} from '../src/engine/serve.mjs';
const answer=text=>new Response(JSON.stringify({choices:[{message:{content:text}}]}),{headers:{'Content-Type':'application/json'}});
const write=async(root,rel,obj)=>{const file=path.join(root,rel);await fs.mkdir(path.dirname(file),{recursive:true});await fs.writeFile(file,JSON.stringify(obj));};
async function fixture(t){const root=await fs.mkdtemp(path.join(os.tmpdir(),'yiwen-workspaces-'));t.after(async()=>{await t.engine?.close();await fs.rm(root,{force:true,recursive:true});});await write(root,'sample/topic.json',{schema:2,slug:'sample',title:'电路基础'});await write(root,'sample/data/qa/q1.json',{id:'q1',q:'电路问题',blocks:[{t:'text',md:'电路背景'}]});return root;}

test('project registry moves exclusively, persists and removes grouping without deleting learning or files',async t=>{
 const root=await fixture(t),store=new WorkspaceStore(root),a=store.create({title:'电路'}),b=store.create({title:'医学'}),ref={kind:'learning',id:'sample'};
 store.move(a.id,ref);assert.equal(store.list()[0].count,1);store.move(b.id,ref);assert.equal(store.get(a.id).members.length,0);assert.equal(new WorkspaceStore(root).membership(ref).id,b.id);
 const files=new FileStore(root),file=files.upload(b.id,'条件.txt',Buffer.from('项目资料保留').toString('base64'));
 store.update(b.id,{title:'医学方法',archived:true});assert.throws(()=>store.move(b.id,ref),/取消项目归档/);assert.equal(store.list({view:'archived'})[0].title,'医学方法');
 store.remove(b.id);assert.equal(store.membership(ref),null);assert.equal(files.get(b.id,file.id).name,'条件.txt');assert.equal(JSON.parse(await fs.readFile(path.join(root,'sample/topic.json'),'utf8')).title,'电路基础');
 store.restore(b.id);assert.equal(store.membership(ref).id,b.id);store.detach(b.id,ref);assert.equal(store.membership(ref),null);
 store.reorder([b.id,a.id]);assert.equal(store.list()[0].id,b.id);assert.throws(()=>workspaceFilesRoot(root,'../../escape'),/编号无效/);
 const temporary={kind:'learning',id:'tempchat-'+ 'a'.repeat(32)};assert.throws(()=>store.move(a.id,temporary),/临时对话/);
});

test('creating a group assigns an existing conversation in the same write',async t=>{
 const root=await fixture(t),store=new WorkspaceStore(root),ref={kind:'discussion',id:'existing-discussion'};
 await write(root,'discussions/existing-discussion.json',{id:ref.id,question:'原有对话',mode:'branches'});
 const original=store.create({title:'旧分组'});
 store.move(original.id,ref);
 const workspace=store.create({title:'  新分组  ',member:{...ref,title:'不要保存此字段'}});
 const reloaded=new WorkspaceStore(root);
 assert.equal(reloaded.membership(ref).title,'新分组');
 assert.deepEqual(reloaded.get(workspace.id).members,[ref]);
 assert.deepEqual(reloaded.get(original.id).members,[]);
 assert.equal(reloaded.resolve(ref).title,'原有对话');
 assert.throws(()=>store.create({title:'不存在',member:{kind:'discussion',id:'missing'}}),/已保存的普通对话/);
 assert.throws(()=>store.create({title:'空标识',member:null}),/已保存的普通对话/);
 assert.equal(reloaded.list().length,2);
});

test('damaged registry is not silently replaced and deleted chats do not appear as live members',async t=>{
 const root=await fixture(t),store=new WorkspaceStore(root),w=store.create({title:'测试'});store.move(w.id,{kind:'learning',id:'sample'});await fs.rename(path.join(root,'sample'),path.join(root,'deleted-sample'));assert.equal(store.list()[0].count,0);
 await fs.writeFile(store.file,'{"schema":99,"workspaces":[]}');assert.throws(()=>store.create({title:'不要覆盖'}),/无法读取/);assert.match(await fs.readFile(store.file,'utf8'),/99/);
});

test('workspace API pages old conversations, inherits discussion grouping and sends only selected project files',async t=>{
 const root=await fixture(t),store=new WorkspaceStore(root),w=store.create({title:'工科学习'});store.move(w.id,{kind:'learning',id:'sample'});
 for(let i=0;i<35;i++){const id='saved-'+i;await write(root,'discussions/'+id+'.json',{id,question:'测试旧讨论'+i,mode:'cross',createdAt:'2020-01-01',statements:[]});store.move(w.id,{kind:'discussion',id});}
 const files=new FileStore(root),source=files.upload(w.id,'课程.txt',Buffer.from('PROJECT-MATERIAL-MARKER').toString('base64'));await files.parse(w.id,source.id,{}).done;
 const requests=[],engine=await startLearningEngine({root,port:0,provider:{config:()=>({baseUrl:'https://fake.test/v1',apiKey:'synthetic',model:'fake'})},fetcher:async(_u,o)=>{const p=JSON.parse(o.body).messages.at(-1).content;if(isPlanPrompt(p))return answer(planReply());requests.push(p);return answer(p.includes('你只扮演')?JSON.stringify({claim:'主张',premises:[],evidence:[],scope:'条件',uncertainty:'未知'}):p.includes('你是整理者')?'{}':'{"t":"text","md":"回答"}');}});t.engine=engine;
 const call=async(url,body,method='POST')=>{const r=await fetch(engine.origin+url,body===undefined?{}:{method,headers:{Origin:engine.origin,'Content-Type':'application/json'},body:JSON.stringify(body)});return {status:r.status,...await r.json()};};
 const page=await call('/api/workspaces/'+w.id+'?page=2');assert.equal(page.total,36);assert.equal(page.records.length,6);assert.equal(page.pages,2);
 const learningPage=await call('/api/workspaces/'+w.id+'?mode=learning&page=2');assert.equal(learningPage.total,1);assert.equal(learningPage.pages,1);assert.equal(learningPage.page,1);assert.equal(learningPage.records[0].id,'sample');
 const discussionPage=await call('/api/workspaces/'+w.id+'?mode=discussion&page=2');assert.equal(discussionPage.total,35);assert.equal(discussionPage.records.length,5);
 assert.equal((await call('/api/chat-history?ungrouped=1')).records.length,0);
 const events=await (await fetch(engine.origin+'/api/discuss',{method:'POST',headers:{Origin:engine.origin,'Content-Type':'application/json'},body:JSON.stringify({question:'从学习分叉',mode:'cross',origin:{slug:'sample',qa:'q1',quote:'电路背景'}})})).text();const id=JSON.parse(events.trim().split('\n')[0]).id;assert.equal(store.membership({kind:'discussion',id}).id,w.id);assert.ok(requests.filter(p=>p.includes('你只扮演')).every(p=>!p.includes('PROJECT-MATERIAL-MARKER')));
 const created=await call('/api/new',{q:'参考所选资料',workspaceId:w.id,guided:true,background:true,files:[{scope:w.id,id:source.id}]});assert.equal(created.status,202);assert.equal(store.membership({kind:'learning',id:created.slug}).id,w.id);
 await (await fetch(engine.origin+'/api/tasks/'+created.taskId+'/stream')).text();assert.ok(requests.some(p=>p.includes('PROJECT-MATERIAL-MARKER')));assert.equal(files.get(created.slug,source.id).scope,created.slug);
 store.update(w.id,{archived:true});const denied=await call('/api/new',{q:'禁止新增',workspaceId:w.id,guided:true});assert.equal(denied.status,409);
 assert.equal((await call('/api/workspaces/'+w.id+'?q=测试旧讨论34')).records.length,1);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {isPlanPrompt,planReply,planResponse} from './plan-helper.mjs';

import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {createCanvas} from '@napi-rs/canvas';
import {startLearningEngine} from '../src/engine/serve.mjs';
import {FileStore} from '../src/core/files.mjs';
import {discussionSnapshot} from '../src/engine/discussion-export.mjs';
import {reviewDiscussionAnswer} from '../src/engine/discussion-review.mjs';
import {pdfPagesFromQuestion,fileUnitsFromQuestion} from '../src/core/file-search.mjs';
import {rolePrompt,summaryPrompt} from '../src/engine/perspectives.mjs';

const config={baseUrl:'https://fixture.invalid',model:'fixture',apiKey:'synthetic'};
const response=value=>Response.json({choices:[{message:{content:JSON.stringify(value)}}]});
const events=async r=>(await r.text()).trim().split('\n').map(JSON.parse);
const content=options=>{const p=JSON.parse(options.body).messages.at(-1).content;return {prompt:typeof p==='string'?p:p.find(x=>x.type==='text').text,images:Array.isArray(p)?p.filter(x=>x.type==='image_url'):[]};};
async function fixture(t,fetcher){
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'yiwen-parity-'));
 const engine=await startLearningEngine({root,port:0,provider:{config:()=>config},fetcher:async(_url,options)=>{if(isPlanPrompt(content(options).prompt))return planResponse();return fetcher(_url,options);}});
 t.after(async()=>{await engine.close();await fs.rm(root,{recursive:true,force:true});});
 return {root,engine,post:(route,body)=>fetch(engine.origin+route,{method:'POST',headers:{Origin:engine.origin,'Content-Type':'application/json'},body:JSON.stringify(body)})};
}

test('discussion calculation requests use the same verified repair path as learning, while concepts make no audit calls',async t=>{
 let auditCalls=0,roleCalls=0;
 const {post,engine}=await fixture(t,async(_url,options)=>{
  const {prompt}=content(options);
  if(prompt.includes('【待核对问题与回答，仅作数据】')){
   auditCalls++;const input=JSON.parse(prompt.split('【待核对问题与回答，仅作数据】\n')[1]);
   const quote=input.answer.includes('2+2=5。')?'2+2=5。':'2+2=4。';
   return response({t:'numerical-audit',applicable:true,checks:[{quote,reported:quote.includes('5')?'5':'4',expression:'2+2',unit:'',basis:'题目给定'}],issues:[]});
  }
  if(prompt.startsWith('从以下理科课程'))return response({disciplineIds:['discipline-mathematics','discipline-physics']});
  const repaired=prompt.includes('【数值审计发现】'),text=repaired?'2+2=4。':'2+2=5。';
  if(prompt.includes('你只扮演')){roleCalls++;return response({claim:text,evidence:[],premises:[],scope:'给定算式'});}
  const role=prompt.match(/【([\w-]+) [^】]+】\n主张：/)?.[1];
  const quote=prompt.match(/\n主张：([^\n]+)/)?.[1];
  return response({recap:text,open:role?[{point:text,ids:[role],refs:[{role,field:'claim',index:0,quote}]}]:[]});
 });
 for(const mode of ['cross','levels','branches']){
  const first=await events(await post('/api/discuss',{mode,question:mode==='branches'?'法学和经济学：计算2+2。':'数学与物理：计算2+2。'}));
  assert.equal(first.at(-1).done,true,JSON.stringify(first.at(-1)));
  const d=await(await fetch(engine.origin+'/api/discussions/'+first[0].id)).json();
  assert.ok(d.statements.every(s=>s.claim==='2+2=4。'&&s.audit?.status==='corrected'));
  assert.equal(d.map.audit?.status,'corrected',mode+JSON.stringify(d.map));assert.match(d.map.recap||d.map.open[0].point,/2\+2=4/);
  const follow=await events(await post('/api/discuss/follow',{id:d.id,question:'再计算2+2。'}));
  assert.ok(follow.at(-1).round.statements.every(s=>s.audit?.status==='corrected'));
  assert.equal(follow.at(-1).round.map.audit?.status,'corrected');
 }
 assert.ok(auditCalls>roleCalls);
 const before=auditCalls;
 await events(await post('/api/discuss',{mode:'cross',question:'只讲概念，不要求计算：什么是加法？'}));
 assert.equal(auditCalls,before);
});

test('group follow-ups retain original context and re-read selected image attachments',async t=>{
 let phase='first';const calls=[];
 const {post,root,engine}=await fixture(t,async(_url,options)=>{
  const c=content(options);calls.push({...c,phase});
  return response(c.prompt.includes('你只扮演')?{claim:'图里的量有单位。',evidence:[],premises:[],scope:'给定图'}:{recap:'只按给定图讨论。'});
 });
 const canvas=createCanvas(300,160);canvas.getContext('2d').fillText('Marker Q-731; 17 mmol/L',15,60);
 const store=new FileStore(root),file=store.upload('library','合成校准.png',canvas.toBuffer('image/png').toString('base64'));await store.parse('library',file.id,{}).done;
 const first=await events(await post('/api/discuss',{mode:'cross',question:'图里的量是什么意思？',material:'仅本场给定：图中点是合成数据，不是实测。',files:[{id:file.id,scope:'library',vision:true}]}));
 assert.equal(first.at(-1).done,true);
 phase='follow';const follow=await events(await post('/api/discuss/follow',{id:first[0].id,question:'再看原图，标记码是什么？'}));
 assert.equal(follow.at(-1).done,true);
 const roles=calls.filter(c=>c.phase==='follow'&&c.prompt.includes('你只扮演'));
 assert.ok(roles.length);assert.ok(roles.every(c=>c.images.length>0),'群体追问应携带原图');
 assert.ok(roles.every(c=>c.prompt.includes('合成数据，不是实测')),'群体追问应保留首轮补充背景');
 assert.ok((await(await fetch(engine.origin+'/api/discussions/'+first[0].id)).json()).rounds.length);
});

test('discussion exports include a group reply once and retain individual or legacy follow-ups',()=>{
 const snapshot=discussionSnapshot({id:'d1',question:'提问',statements:[],rounds:[{id:'r1',question:'本轮追问',statements:[{id:'science',name:'理科',claim:'唯一的群体回答'}]}],followups:[
  {id:'r1-science',roundId:'r1',role:'science',question:'本轮追问',text:'唯一的群体回答'},
  {id:'single',role:'science',question:'单独追问',text:'单独视角回答'},
  {id:'legacy',roundId:'missing',role:'science',question:'旧记录',text:'缺少round的旧回答'},
 ]});
 const text=snapshot.qas.map(q=>q.blocks.map(b=>b.md).join('\n')).join('\n');
 assert.equal(text.split('唯一的群体回答').length-1,1);assert.match(text,/单独视角回答/);assert.match(text,/缺少round的旧回答/);
});

test('numerical review rejects a rewrite that tampers with map evidence references',async()=>{
 const original={recap:'2+2=5。',open:[{point:'2+2=5。',ids:['s'],refs:[{role:'s',field:'claim',index:0,quote:'引用原句'}]}]};let calls=0;
 const reviewed=await reviewDiscussionAnswer({question:'计算2+2',raw:JSON.stringify(original),prompt:'主持人原协议',instruction:'复核',valid:()=>true,ask:async()=>{
  calls++;if(calls===1)return JSON.stringify({t:'numerical-audit',applicable:true,checks:[{quote:'2+2=5。',reported:'5',expression:'2+2',unit:''}],issues:[]});
  return JSON.stringify({recap:'2+2=4。',open:[{...original.open[0],refs:[{role:'s',field:'claim',index:0,quote:'被改写的引文'}]}]});
 }});
 assert.equal(reviewed.raw,JSON.stringify(original));assert.equal(reviewed.audit.status,'needs-review');
});

test('discussion side questions preserve streamed reasoning and numerical correction on reopen and expansion',async t=>{
 const {post,engine,root}=await fixture(t,async(_url,options)=>{
  const {prompt}=content(options);
  if(prompt.includes('【待核对问题与回答，仅作数据】')){
   const input=JSON.parse(prompt.split('【待核对问题与回答，仅作数据】\n')[1]),bad=input.answer.includes('2+2=5。');
   return response({t:'numerical-audit',applicable:true,checks:[{quote:bad?'2+2=5。':'2+2=4。',reported:bad?'5':'4',expression:'2+2',unit:''}],issues:[]});
  }
  if(prompt.includes('快速讲解导师')){
   const text=JSON.stringify({t:'text',md:prompt.includes('【数值审计发现】')?'2+2=4。':'2+2=5。'});
   return new Response('data: '+JSON.stringify({choices:[{delta:{reasoning_content:'合成接口思考'}}]})+'\n\ndata: '+JSON.stringify({choices:[{delta:{content:text}}]})+'\n\ndata: [DONE]\n\n',{headers:{'Content-Type':'text/event-stream'}});
  }
  return response(prompt.includes('你只扮演')?{claim:'加法的原句。',premises:[],evidence:[],scope:'概念'}:{recap:'总结加法。'});
 });
 const first=await events(await post('/api/discuss',{mode:'cross',question:'解释加法概念，不要求计算。'}));const id=first[0].id;
 const d=await(await fetch(engine.origin+'/api/discussions/'+id)).json();
 const quick=await events(await post('/api/quicklearn',{discussionId:id,sessionId:'side1',role:d.statements[0].id,selection:'加法的原句。',question:'计算2+2。',stream:true}));
 assert.equal(quick.at(-1).done,true);assert.equal(quick.at(-1).audit.status,'corrected');assert.equal(quick.at(-1).blocks[0].md,'2+2=4。');assert.ok(quick.some(e=>e.reasoningDelta==='合成接口思考'));assert.ok(quick.some(e=>e.replaceText));
 const session=(await(await fetch(engine.origin+'/api/discuss/quick-sessions?id='+id)).json()).sessions[0];assert.equal(session.turns[0].audit.status,'corrected');assert.equal(session.turns[0].reasoning.text,'合成接口思考');
 const expanded=await(await post('/api/quicklearn/carry',{discussionId:id,sessionId:'side1',mode:'branch'})).json();
 const qa=JSON.parse(await fs.readFile(path.join(root,expanded.slug,'data/qa',expanded.qa+'.json'),'utf8'));
 assert.equal(qa.audit.status,'corrected');assert.equal(qa.reasoning.text,'合成接口思考');
});

test('mixed PDF and PPT page requests keep format-specific numbers and recognize Chinese ordinals',()=>{
 for(const q of ['PDF第351页，PPT第一页','PDF第351页和PPT第1页','page 351 in PDF; slide 1 in PPT']){
  assert.deepEqual([...pdfPagesFromQuestion(q)],[351],q);assert.deepEqual([...fileUnitsFromQuestion(q,'pptx')],[1],q);
 }
 assert.deepEqual([...pdfPagesFromQuestion('PPT第12页，PDF第三百五十一页')],[351]);
 assert.deepEqual([...fileUnitsFromQuestion('PPT第八至十二页','pptx')],[8,9,10,11,12]);
 assert.deepEqual([...pdfPagesFromQuestion('这份PDF共356页，请概括全文')],[]);
 assert.deepEqual([...pdfPagesFromQuestion('看第3页')],[3]);
 assert.deepEqual([...fileUnitsFromQuestion('看第3页','pptx')],[3]);
});

test('dialogue and summary prompts retain corrected facts without recycling audit or reasoning metadata',()=>{
 const s={id:'math',name:'数学',claim:'2+2=4。',premises:[],evidence:['原题算式'],scope:'整数',audit:{status:'corrected',message:'AUDIT-INTERNAL-MARKER'},reasoning:{text:'REASONING-INTERNAL-MARKER'}};
 const prompt=rolePrompt('levels',{id:'physics',name:'物理'},'题目',[s],'dialogue');assert.match(prompt,/2\+2=4/);assert.doesNotMatch(prompt,/INTERNAL-MARKER/);
 const summary=summaryPrompt({mode:'levels',question:'求值',statements:[s],map:{recap:'2+2=4。',audit:s.audit},sources:[]});assert.match(summary,/2\+2=4/);assert.doesNotMatch(summary,/INTERNAL-MARKER/);
});

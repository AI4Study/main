import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import {createCanvas} from '@napi-rs/canvas';
import {startLearningEngine} from '../src/engine/serve.mjs';
import {drawingInstruction} from '../src/engine/learning-workflow.mjs';
import {learningVisualBlock,matchesVisualKind} from '../src/core/interactive-blocks.mjs';

const mainPrefix='【他现在问】';
const drawingPrefix=drawingInstruction({}).split('\n')[0];
const line=value=>JSON.stringify(value)+'\n';
const prose=md=>({t:'text',md});
function mockStream(){
  const encoder=new TextEncoder();
  let channel;
  const response=new Response(new ReadableStream({start(controller){channel=controller;}}),{headers:{'content-type':'text/event-stream'}});
  return {
    response,
    send(type,delta,extra){channel.enqueue(encoder.encode('data: '+JSON.stringify({type,delta,...extra})+'\n\n'));},
    finish(){channel.enqueue(encoder.encode('data: {"type":"response.completed"}\n\n'));channel.close();},
  };
}
async function project(t,select,config={}){
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'yiwen-extension-parallel-'));
  const dir=path.join(root,'sample');
  await fs.mkdir(dir);
  await fs.writeFile(path.join(dir,'topic.json'),JSON.stringify({slug:'sample',title:'学习测试',guided:true}));
  const engine=await startLearningEngine({
    root, port:0,
    provider:{config:()=>({baseUrl:'https://fake.test/v1',model:'test',protocol:'responses',apiKey:'synthetic',...config})},
    fetcher:async(_,options)=>{
      const payload=JSON.parse(options.body);
      const input=Array.isArray(payload.messages)?payload.messages.at(-1).content:typeof payload.input==='string'?payload.input:payload.input.at(-1).content;
      const prompt=typeof input==='string'?input:input.map(part=>part.text||'').join('\n');
      return select(prompt,payload)||Response.json({choices:[{message:{content:'{}'}}]});
    },
  });
  t.after(async()=>{await engine.close();await fs.rm(root,{recursive:true,force:true,maxRetries:5,retryDelay:50});});
  const ask=question=>fetch(engine.origin+'/sample/api/ask',{
    method:'POST',headers:{Origin:engine.origin,'Content-Type':'application/json'},
    body:JSON.stringify({question,qa:{id:'response'}}),
  });
  const saved=async()=>(await (await fetch(engine.origin+'/sample/api/doc?path=qa/response')).json()).data;
  return {ask,saved,origin:engine.origin};
}
async function* readEvents(response){
  assert.ok(response.ok);
  let buffered='';
  for await(const chunk of response.body.pipeThrough(new TextDecoderStream())){
    buffered+=chunk;
    let newline;
    while((newline=buffered.indexOf('\n'))>=0){
      const event=JSON.parse(buffered.slice(0,newline));
      buffered=buffered.slice(newline+1);
      assert.ok(!event.error,JSON.stringify(event));
      yield event;
    }
  }
}
async function until(events,predicate){
  for(let next=await events.next();!next.done;next=await events.next()){
    if(predicate(next.value))return next.value;
  }
  assert.fail('The expected stream event was not sent');
}

test('a complex extension diagram starts before prose and finishes independently', {timeout:12000}, async t=>{
  const answer=mockStream(),picture=mockStream(),requested=Promise.withResolvers();
  let mainCalls=0,pictureCalls=0;
  const {ask,saved,origin}=await project(t,prompt=>{
    if(prompt.startsWith(drawingPrefix)){pictureCalls++;requested.resolve({prompt,at:performance.now()});return picture.response;}
    if(prompt.includes(mainPrefix)){mainCalls++;return answer.response;}
  });
  const events=readEvents(await ask('薄透镜成像里的会聚和虚像有什么联系？'));
  const task=await until(events,event=>event.taskId);
  answer.send('response.reasoning_text.delta','private-synthetic-reasoning'.repeat(1200));
  answer.send('response.reasoning_summary_text.delta','先确定光源、透镜');
  assert.equal((await until(events,event=>event.thinkingSummaryDelta)).thinkingSummaryDelta,'先确定光源、透镜');
  answer.send('response.reasoning_summary_text.done',undefined,{text:'先确定光源、透镜和光屏的相对位置。',summary_index:0});
  assert.equal((await until(events,event=>event.thinkingSummaryDelta)).thinkingSummaryDelta,'和光屏的相对位置。');
  const longPublicPart='\n公开内容第二段。'.repeat(3500);
  answer.send('response.reasoning_summary_text.delta',longPublicPart,{summary_index:1});
  assert.equal((await until(events,event=>event.thinkingSummaryDelta)).thinkingSummaryDelta,longPublicPart);
  const marker={t:'visual',kind:'interactive',early:true,brief:'薄透镜焦距 f，物距可移动，按照 1/f=1/u+1/v 联动实像和虚像。'};
  const intentAt=performance.now();
  // Split the control record so a partial specification cannot start work.
  const serialized=line(marker);
  answer.send('response.output_text.delta',serialized.slice(0,19));
  answer.send('response.output_text.delta',serialized.slice(19));
  const draw=await Promise.race([requested.promise,new Promise((_,reject)=>setTimeout(()=>reject(Error('drawing waited for prose')),3000).unref())]);
  assert.match(draw.prompt,/1\/f=1\/u\+1\/v/);
  const proseAt=performance.now();
  const first='薄透镜让平行光经过焦点，虚像的位置由出射光反向延长得到。';
  const last='从物距与焦距的关系出发，再区分光屏上可见的实像和只能从透镜观察的虚像。';
  answer.send('response.output_text.delta',line(prose(first)));
  // An equivalent later marker must share the existing artwork.
  answer.send('response.output_text.delta',line({brief:marker.brief,kind:'interactive',t:'visual'}));
  answer.send('response.output_text.delta',line(prose(last)));
  answer.finish();
  await until(events,event=>event.bodyCompletedAt&&!event.done);
  const done=await until(events,event=>event.done);
  const textFinished=performance.now();
  assert.deepEqual(done.blocks.map(block=>block.md||block.t),[first,'visual-slot',last]);
  assert.equal(done.blocks[1].status,'running');
  assert.equal(done.thinkingSummary,'先确定光源、透镜和光屏的相对位置。'+longPublicPart);
  assert.equal(mainCalls,1);
  assert.equal(pictureCalls,1);
  const replay=await fetch(origin+'/api/tasks/'+task.taskId+'/stream');
  assert.ok(replay.ok);
  const replayText=await replay.text();
  assert.match(replayText,/thinkingSummaryDelta/);
  assert.doesNotMatch(replayText,/接口暂未提供公开摘要/);
  assert.doesNotMatch(replayText,/private-synthetic-reasoning/);

  const artwork={t:'view',kind:'scene',title:'薄透镜光路',
    controls:[{id:'a',label:'物距',min:2,max:4,value:3}],
    items:[{type:'line',x:320,y:55,x2:320,y2:285},{type:'line',x:70,y:120,x2:320,y2:120,bind:{x:'70+32*a'}},{type:'line',x:320,y:120,x2:550,y2:220}]};
  assert.equal(matchesVisualKind(learningVisualBlock(artwork),'interactive'),true);
  picture.send('response.output_text.delta',line(artwork));
  picture.finish();
  let record;
  for(let attempt=0;attempt<60;attempt++){
    record=await saved();
    if(record.blocks[1]?.kind==='html')break;
    await new Promise(resolve=>setTimeout(resolve,20));
  }
  const drawState=await (await fetch(origin+'/api/tasks/'+done.blocks[1].inlineTask)).json();
  assert.equal(record.blocks[1].kind,'html',JSON.stringify({slot:record.blocks[1],draw:{status:drawState.status,error:drawState.error,qa:drawState.result?.qaId,kind:drawState.visualBlock?.kind,slot:drawState.visualBlock?.status,parent:record.taskId,generating:record.generating}}));
  assert.match(record.blocks[1].html,/data-parameter="a"/);
  assert.match(record.blocks[1].html,/<line /);
  assert.doesNotMatch(JSON.stringify(record),/private-synthetic-reasoning/);
  t.diagnostic('Mock intent → drawing '+Math.round(draw.at-intentAt)+' ms; prose released → complete '+Math.round(textFinished-proseAt)+' ms. Drawing was still held when prose completed.');
});

test('a native parameter plot plays without drawing requests and retains the complete answer', {timeout:12000}, async t=>{
  const answer=mockStream();
  let drawing=0;
  const {ask}=await project(t,prompt=>{
    if(prompt.startsWith(drawingPrefix))drawing++;
    if(prompt.includes(mainPrefix))return answer.response;
  });
  const events=readEvents(await ask('演示 y=a*x² 的参数动画，解释图像如何随 a 改变'));
  await until(events,event=>event.taskId);
  const spec={kind:'plot',title:'抛物线',x:[-3,3],y:[0,20],curves:[{expr:'a*x^2'}],
    controls:[{id:'a',label:'曲率系数',min:0.5,max:2,value:1,step:0.01}],animate:'a'};
  answer.send('response.output_text.delta',line({t:'visual',kind:'animation',early:true,spec}));
  answer.send('response.output_text.delta',line(prose('令 y=a*x²，并在正参数区间里比较相同 x 对应的 y 值。')));
  answer.send('response.output_text.delta',line(prose('顶点与对称轴保持不变；固定 x≠0 时，函数值与 a 成正比。')));
  answer.send('response.output_text.delta',line({t:'guide',bridge:'用同样方法比较负参数。',options:[{label:'比较负参数时开口方向如何改变',description:'在同一个坐标系里，找出开口、顶点和对称轴分别有哪些改变。',prompt:'比较负参数时开口方向如何改变。'}]}));
  answer.finish();
  const complete=await until(events,event=>event.done);
  assert.equal(drawing,0);
  assert.deepEqual(complete.blocks.map(block=>block.t),['text','view','text']);
  assert.equal(complete.guideOptions.length,1);
  const block=complete.blocks[1];
  assert.equal(matchesVisualKind(block,'animation'),true);
  assert.equal(matchesVisualKind(learningVisualBlock({...spec,t:'view',animate:undefined}),'animation'),false);
  assert.equal(matchesVisualKind(learningVisualBlock({...spec,t:'view',curves:[{expr:'x^2'}]}),'animation'),false);

  const canvas=createCanvas(720,340);
  const element=()=>({children:[],textContent:'',style:{},append(...nodes){this.children.push(...nodes);},setAttribute(name,value){this[name]=value;}});
  const controls=element(),legend=element(),play=element();
  const elements={canvas,'#controls':controls,'#legend':legend,'#plot-play':play};
  let nextFrame;
  vm.runInNewContext(block.html.match(/<script>([\s\S]*?)<\/script>/)[1],{
    document:{querySelector:selector=>elements[selector],createElement:element},
    requestAnimationFrame:fn=>{nextFrame=fn;return 1;},cancelAnimationFrame:()=>{nextFrame=null;},
  });
  const input=controls.children[0].children[0];
  const context=canvas.getContext('2d');
  // For y=x² at x=2, the blue curve passes through plot coordinates (582,247).
  const blueInk=(x,y)=>{
    const rgba=context.getImageData(x-3,y-3,7,7).data;
    return rgba.some((value,index)=>index%4===2&&value>160&&rgba[index-2]<135&&rgba[index+1]>100);
  };
  assert.equal(Number(input.value),1);
  assert.ok(blueInk(582,247));
  play.onclick();
  nextFrame(0);
  nextFrame(1600);
  assert.equal(Number(input.value),1.75);
  assert.ok(blueInk(582,208),'correct curve moves to the point y=7');
  assert.ok(!blueInk(582,247),'initial curve location no longer contains curve ink');
  play.onclick();
  assert.equal(nextFrame,null);
  assert.equal(play['aria-pressed'],'false');
});

test('a textual extension keeps progress and an answer without drawing or private thought output', {timeout:12000}, async t=>{
  const answer=mockStream();
  let calls=0;
  const {ask}=await project(t,prompt=>{
    if(prompt.startsWith(drawingPrefix))assert.fail('Textual answer started a drawing');
    if(prompt.includes(mainPrefix)){calls++;return answer.response;}
  });
  const events=readEvents(await ask('怎么区分反讽和隐喻？'));
  await until(events,event=>event.taskId);
  answer.send('response.reasoning_text.delta','private-synthetic-reasoning');
  const phase=await until(events,event=>event.status?.includes('思考'));
  assert.match(phase.status,/正在思考/);
  answer.send('response.output_text.delta',line(prose('反讽借字面语意和真实评价之间的反差表达态度。隐喻通过两个事物的相似性来转移含义。')));
  answer.finish();
  const done=await until(events,event=>event.done);
  assert.equal(calls,1);
  assert.equal(done.thinkingSummary,undefined);
  assert.deepEqual(done.blocks.map(block=>block.t),['text']);
  assert.doesNotMatch(JSON.stringify(done),/private-synthetic-reasoning/);
});


test('geometry vocabulary alone never starts a drawing on the Chat route', {timeout:12000}, async t=>{
  const {response,send,finish}=mockStream();
  let main=0,art=0;
  const {ask,origin}=await project(t,prompt=>{
    if(prompt.startsWith(drawingPrefix)){art++;return Response.json({choices:[{message:{content:'{}'}}]});}
    if(prompt.includes(mainPrefix)){main++;return response;}
  },{baseUrl:'https://fixture.aliyuncs.com/compatible-mode/v1',model:'deepseek-fixture',protocol:'chat'});
  const events=readEvents(await ask('什么是矩阵的四大基本子空间？'));
  const task=await until(events,event=>event.taskId);
  send(undefined,undefined,{choices:[{delta:{reasoning_content:'SYNTHETIC-PRIVATE-EVENT'}}]});
  await until(events,event=>event.status?.includes('正在思考'));
  send(undefined,undefined,{choices:[{delta:{content:line(prose('先区分输入空间与输出空间，各有两种互补的子空间。'))}}]});
  finish();
  const done=await until(events,event=>event.done);
  assert.equal(main,1);
  assert.equal(art,0);
  assert.equal(done.thinkingSummary,undefined);
  assert.deepEqual(done.blocks.map(block=>block.t),['text']);
  const replay=await (await fetch(origin+'/api/tasks/'+task.taskId+'/stream')).text();
  assert.doesNotMatch(replay,/SYNTHETIC-PRIVATE-EVENT|thinkingSummaryDelta|visual-slot/);
});


test('the documented Model Studio Chat route forwards published thinking before and during the answer', {timeout:12000}, async t=>{
  const {response,send,finish}=mockStream();
  let requests=0;
  const {ask,saved,origin}=await project(t,(prompt,body)=>{
    if(!prompt.includes(mainPrefix))return;
    requests++;
    assert.equal(body.model,'deepseek-v4.1-flash-1214');
    assert.equal(body.enable_thinking,undefined);
    assert.equal(body.reasoning_effort,undefined);
    return response;
  },{baseUrl:'https://fixture.cn-beijing.maas.aliyuncs.com/compatible-mode/v1',model:'deepseek-v4.1-flash-1214',protocol:'chat'});
  const events=readEvents(await ask('怎样比较光圈大小与进光量？'));
  const task=await until(events,event=>event.taskId);
  const chatDelta=delta=>send(undefined,undefined,{choices:[{delta}]});
  const left='公开流的第一段。';
  const right='\n公开流的第二段，保留 <原样>。';
  chatDelta({reasoning_content:left,reasoning_text:'OTHER-SYNTHETIC-FIELD',encrypted_content:'SYNTHETIC-ENCRYPTED-FIELD'});
  const phase=await until(events,event=>event.status?.includes('正在思考'));
  assert.match(phase.status,/正在思考/);
  assert.equal((await until(events,event=>event.thinkingSummaryDelta)).thinkingSummaryDelta,left);
  chatDelta({content:line(prose('使用同样的焦距比较光圈。'))});
  await until(events,event=>event.delta?.includes('使用同样的焦距'));
  chatDelta({reasoning_content:right});
  assert.equal((await until(events,event=>event.thinkingSummaryDelta)).thinkingSummaryDelta,right);
  chatDelta({content:line(prose('在其他条件相同的时候，孔径较大，进光量较多。'))});
  finish();
  const done=await until(events,event=>event.done);
  assert.equal(done.thinkingSummary,left+right);
  assert.equal(requests,1);
  assert.equal((await saved()).thinkingSummary,left+right);
  const detail=await (await fetch(origin+'/api/tasks/'+task.taskId)).json();
  assert.equal(detail.timings.publicThinkingEvents,2);
  assert.ok(detail.timings.firstPublicThinkingMs<=detail.timings.firstReadableMs);
  const replay=await (await fetch(origin+'/api/tasks/'+task.taskId+'/stream')).text();
  assert.doesNotMatch(replay,/OTHER-SYNTHETIC-FIELD|SYNTHETIC-ENCRYPTED-FIELD/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {withholdsLearningAnswer,guideOptions} from '../src/engine/learning-workflow.mjs';
import {startLearningEngine} from '../src/engine/serve.mjs';

test('answer protection follows hints and explicit withholding, while full-answer requests remain ordinary',()=>{
  assert.ok(withholdsLearningAnswer('hint','继续'));
  for(const q of ['先别报最终概率。','别告诉我最后的答案。','请只给一条提示。','先给我一条提示。','给一点线索。','先不要直接揭晓结果。'])assert.ok(withholdsLearningAnswer('respond',q),q);
  for(const q of ['不要只给提示，直接给完整答案。','不用给提示，直接讲结果。','先别画图，解释这个概率。','直接讲清楚答案。'])assert.equal(withholdsLearningAnswer('respond',q),false,q);
});

test('learning choices do not send blank or unsubmitted learner answers',()=>{
  const options=guideOptions([{t:'guide',options:[
    {label:'提交表格',prompt:'我填出的四格人数和准备使用的分子、分母如下，请只帮我检查。'},
    {label:'提交算式',prompt:'我的填写是：真阳性___人，假阳性___人，算式是___。请检查。'},
    {label:'检查具体算式',prompt:'我的算式是 99/(99+495)，请检查。'},
    {label:'比较 Python 方法',prompt:'解释 Python 的 __init__ 方法。'},
  ]}]).options;
  assert.deepEqual(options.map(o=>o.label),['检查具体算式','比较 Python 方法']);
});

test('hint reasoning is absent from streams and saved replies; ordinary reasoning and legacy source files remain intact',async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'yiwen-hint-protection-'));
  await fs.mkdir(path.join(root,'lesson'),{recursive:true});
  await fs.writeFile(path.join(root,'lesson/topic.json'),JSON.stringify({slug:'lesson',title:'虚构概率练习',guided:true}));
  const reasoning='leak-fixture: 最终概率为16.7%。';
  const engine=await startLearningEngine({root,port:0,provider:{config:()=>({baseUrl:'https://fixture.invalid',model:'fixture',apiKey:'synthetic'})},fetcher:async()=>new Response([
    {choices:[{delta:{reasoning_content:reasoning}}]},
    {choices:[{delta:{content:JSON.stringify({t:'text',md:'先区分两类人的总人数，再尝试填写。'})}}]},
  ].map(event=>'data: '+JSON.stringify(event)+'\n\n').join('')+'data: [DONE]\n\n',{headers:{'content-type':'text/event-stream'}})});
  t.after(async()=>{await engine.close();await fs.rm(root,{recursive:true,force:true});});
  for(const [id,question,guideAction,protectedAnswer] of [
    ['hint','先给一条提示。','hint',true],
    ['retry','我还想重试，先别报最终概率。','respond',true],
    ['full','不要只给提示，直接给完整答案。','respond',false],
  ]){
    const r=await fetch(engine.origin+'/lesson/api/ask',{method:'POST',headers:{Origin:engine.origin,'Content-Type':'application/json'},body:JSON.stringify({question,qa:{id},guideAction})});
    const text=await r.text(),events=text.trim().split('\n').map(JSON.parse),end=events.at(-1);
    assert.equal(end.done,true,JSON.stringify(end));
    const saved=JSON.parse(await fs.readFile(path.join(root,'lesson/data/qa',id+'.json')));
    if(protectedAnswer){assert.doesNotMatch(text,/leak-fixture|reasoningDelta/);assert.equal(saved.reasoning,undefined);assert.match(text,/暂不展开思考/);}
    else {assert.match(text,/leak-fixture/);assert.equal(saved.reasoning.text,reasoning);}
  }
  const legacy={id:'legacy',q:'先别告诉我最终答案。',guideGoal:'旧练习',guideAction:'respond',blocks:[{t:'text',md:'先看分母。'}],reasoning:{text:reasoning}};
  const file=path.join(root,'lesson/data/qa/legacy.json');await fs.writeFile(file,JSON.stringify(legacy));
  const reopened=await(await fetch(engine.origin+'/lesson/api/doc?path=qa/legacy')).json();assert.equal(reopened.data.reasoning,undefined);
  assert.equal(JSON.parse(await fs.readFile(file)).reasoning.text,reasoning);
});

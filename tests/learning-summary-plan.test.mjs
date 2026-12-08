import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {startLearningEngine} from '../src/engine/serve.mjs';
import {PLAN_PRESETS,parseLearningSummary,findSections,directoryText,planPrompt,normalizePlan,planBlock} from '../src/engine/learning-summary.mjs';

const builtin=await fs.readFile(new URL('../src/prompts/learning-summary.md',import.meta.url),'utf8');
const reply=text=>Response.json({choices:[{message:{content:text}}]});
const isPlan=prompt=>prompt.startsWith('你是本轮回答的要求制定者。');

test('the built-in rules are one sectioned document with a directory the model can filter',()=>{
  const sections=parseLearningSummary(builtin);
  assert.equal(sections.length,41);
  const link=findSections(sections,['全局五 知识联想与探索机制'])[0];
  assert.match(link.gist,/泛函分析/);
  assert.match(link.text,/向上抽象/);
  assert.ok(!link.text.startsWith('>'));
  assert.match(directoryText(sections),new RegExp('^'+link.id+' 全局五 知识联想与探索机制｜','m'));
  for(const title of ['循序三 交互动作','视角二 学科与视角选择','主持二 观点归因与保真','摘要七 纠错保留'])assert.ok(findSections(sections,[title])[0],title);
  const custom=parseLearningSummary('# 标题\n\n## 自定义章\n\n第一条规则。\n第二条。\n');
  assert.deepEqual(custom.map(section=>[section.title,section.gist]),[['自定义章','第一条规则。']]);
});

test('a plan keeps forced chapters, drops unknown ids and falls back when the model returns nothing usable',()=>{
  const sections=parseLearningSummary(builtin);
  const id=title=>findSections(sections,[title])[0].id;
  const plan=normalizePlan({sections:[id('全局五 知识联想与探索机制'),999,id('全局三 知识质量与论证规范'),id('视角六 主张、证据与边界'),id('主持一 基本定位'),id('摘要一 摘要定位'),id('总则 最终执行原则')],requirements:['a','b','c','d','e','f','g'],connection:'  联系  '},sections,{force:['循序三 交互动作'],fallback:['全局三 知识质量与论证规范'],max:5});
  assert.equal(plan.planned,true);
  assert.deepEqual(plan.sections.map(section=>section.title),['循序三 交互动作','全局五 知识联想与探索机制','全局三 知识质量与论证规范','视角六 主张、证据与边界','主持一 基本定位','摘要一 摘要定位']);
  assert.deepEqual(plan.requirements,['a','b','c','d','e','f']);
  assert.equal(plan.connection,'联系');
  const block=planBlock(plan);
  assert.match(block,/【本轮固定要求】[\s\S]*1\. a[\s\S]*6\. f/);
  assert.match(block,/【知识联系】联系[\s\S]*不要硬接/);
  assert.match(block,/### 全局五 知识联想与探索机制[\s\S]*向上抽象/);
  const broken=normalizePlan({sections:['x'],requirements:[]},sections,PLAN_PRESETS.moderator);
  assert.equal(broken.planned,false);
  assert.deepEqual(broken.requirements,[]);
  assert.ok(broken.sections.some(section=>section.title==='主持二 观点归因与保真'));
  assert.equal(planBlock(broken).includes('【本轮固定要求】'),false);
  assert.match(planPrompt(sections,{scene:'延伸模式的讲解回答',question:'线性方程组怎么解？',context:'主题：线性代数'}),/【本轮场景】延伸模式的讲解回答[\s\S]*【本轮问题】\n线性方程组怎么解？[\s\S]*【已知上下文】\n主题：线性代数/);
});

test('a learning answer follows the pinned requirements, and a failed plan still answers with the default chapters',async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'yiwen-plan-'));
  const link=findSections(parseLearningSummary(builtin),['全局五 知识联想与探索机制'])[0];
  let failPlan=false;const seen=[];
  const engine=await startLearningEngine({root,port:0,provider:{config:()=>({baseUrl:'https://fake.test/v1',model:'fake',apiKey:'synthetic'})},fetcher:async(_url,options)=>{
    const prompt=JSON.parse(options.body).messages.at(-1).content;seen.push(prompt);
    if(isPlan(prompt)){
      if(failPlan)return new Response('',{status:500});
      assert.match(prompt,new RegExp('^'+link.id+' 全局五 知识联想与探索机制｜','m'));
      assert.match(prompt,/【本轮场景】延伸模式的讲解回答；讲解顺序：/);
      assert.match(prompt,/【本轮问题】\n线性方程组怎么解？/);
      return reply(JSON.stringify({sections:[link.id],requirements:['说明解集结构是特解加核空间'],connection:'矩阵是有限维线性算子，推广到函数空间才进入泛函分析'}));
    }
    return reply(JSON.stringify({t:'text',md:'先看解集。'}));
  }});
  t.after(async()=>{await engine.close();await fs.rm(root,{recursive:true,force:true});});
  const post=(route,body)=>fetch(engine.origin+route,{method:'POST',headers:{Origin:engine.origin,'Content-Type':'application/json'},body:JSON.stringify(body)});
  const {slug}=await (await post('/api/new',{q:'线性方程组'})).json();
  const ask=async id=>{
    const response=await post('/'+slug+'/api/ask',{question:'线性方程组怎么解？',qa:{id,q:'线性方程组怎么解？'}});
    const rows=(await response.text()).trim().split('\n').map(JSON.parse);
    assert.ok(rows.at(-1).done,JSON.stringify(rows.at(-1)));
  };
  const record=async id=>(await (await fetch(engine.origin+'/'+slug+'/api/doc?path=qa/'+id)).json()).data;
  await ask('first');
  assert.match(seen.at(-1),/【本轮固定要求】[\s\S]*1\. 说明解集结构是特解加核空间[\s\S]*【知识联系】矩阵是有限维线性算子[\s\S]*### 全局五 知识联想与探索机制[\s\S]*【他现在问】\n线性方程组怎么解？/);
  assert.deepEqual((await record('first')).requirements,{requirements:['说明解集结构是特解加核空间'],connection:'矩阵是有限维线性算子，推广到函数空间才进入泛函分析',sections:['全局五 知识联想与探索机制']});
  failPlan=true;
  await ask('second');
  assert.doesNotMatch(seen.at(-1),/【本轮固定要求】/);
  assert.match(seen.at(-1),/### 全局三 知识质量与论证规范[\s\S]*### 全局五 知识联想与探索机制/);
  assert.equal((await record('second')).requirements,undefined);
});

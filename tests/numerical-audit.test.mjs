import test from 'node:test';
import assert from 'node:assert/strict';

import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import {calculate,compareCalculation} from '../src/core/calculator.mjs';
import {auditNumericalAnswer,inspectCalculations,isCalculationQuestion,needsNumericalAudit,reviewInstruction} from '../src/core/numerical-audit.mjs';
import {startLearningEngine} from '../src/engine/serve.mjs';
const bad='电压约为0.0248751 V。',good='电压约为0.0497508 V。';
const report=(quote=bad,reported='0.0248751',expression='5*(-expm1(-0.01))')=>JSON.stringify({t:'numerical-audit',applicable:true,checks:[{quote,reported,expression,unit:'V',basis:'5 V、零初压，t/RC=0.01'}],issues:[]});
const raw=md=>JSON.stringify({t:'text',md});
test('calculator verifies RC and conditional probability with precedence and rejects executable input',()=>{
 assert.ok(Math.abs(calculate('5*(-expm1(-0.01))')-0.0497508312541597)<1e-15);
 assert.ok(Math.abs(calculate('(0.05-5*(1-exp(-0.01)))/(5*(1-exp(-0.01)))*100')-0.500833331944)<1e-9);
 assert.ok(Math.abs(calculate('99/(99+495)*100')-16.6666666667)<1e-9);
 assert.equal(calculate('-2^2'),-4);assert.equal(calculate('2^-3'),0.125);assert.equal(calculate('2^3^2'),512);
 for(const expression of ['process.exit()','globalThis','constructor(1)','Math.exp(1)','1/0','sqrt(-1)','1;2','2(3)','('])assert.throws(()=>calculate(expression));
 assert.throws(()=>calculate('1+'.repeat(200)+'1'));
});
test('rounding respects displayed precision but catches invented precise digits',()=>{
 assert.equal(compareCalculation('5*(-expm1(-0.01))','0.0498').ok,true);
 assert.equal(compareCalculation('5*(-expm1(-0.01))','0.0497501666958').ok,false);
 assert.equal(compareCalculation('5*(-expm1(-0.01))','0.0248751').ok,false);
 assert.throws(()=>compareCalculation('1','0e999'));
});
test('an audit must quote actual answer values and cannot declare correctness by itself',()=>{
 assert.equal(inspectCalculations(report(),bad).checks[0].ok,false);
 const imagined=inspectCalculations(report('电压约为0.0497508 V。','0.0497508'),bad);assert.equal(imagined.status,'needs-review');assert.equal(imagined.checks.length,0);
 const substring=inspectCalculations(report('10 V','1','1'),'10 V');assert.equal(substring.checks.length,0);
 assert.throws(()=>inspectCalculations('所有答案都正确',bad));
});
test('failed arithmetic triggers one repair and accepts it only after independent re-audit coverage',async()=>{
 let inspections=0,repairs=0;const snapshots=[];
 const result=await auditNumericalAnswer({question:'求10µs时的电压',raw:raw(bad),instruction:'审计',ask:async()=>++inspections===1?report():report(good,'0.0497508'),repair:async prompt=>{repairs++;assert.match(prompt,/computed/);return raw(good);},onAudit:value=>snapshots.push(value)});
 assert.equal(inspections,2);assert.equal(repairs,1);assert.equal(result.audit.status,'corrected');assert.equal(result.raw,raw(good));assert.equal(result.audit.originalChecks[0].ok,false);assert.equal(snapshots[0].status,'needs-review');
});
test('a failed repair, network error, or missing checks never becomes an audit pass',async()=>{
 const result=await auditNumericalAnswer({question:'求电压',raw:raw(bad),instruction:'审计',ask:async()=>report(),repair:async()=>raw(bad)});
 assert.equal(result.audit.status,'needs-review');assert.equal(result.raw,raw(bad));
 const unavailable=await auditNumericalAnswer({question:'求电压',raw:raw(bad),instruction:'审计',ask:async()=>{throw Error('401');}});assert.equal(unavailable.audit.status,'unavailable');
 let inspections=0;const uncovered=await auditNumericalAnswer({question:'求电压',raw:raw(bad),instruction:'审计',ask:async()=>++inspections===1?report():report('另一个量为2 V。','2','2'),repair:async()=>raw('另一个量为2 V。')});assert.equal(uncovered.audit.status,'needs-review');assert.equal(uncovered.raw,raw(bad));
 const prose=await auditNumericalAnswer({question:'什么是电阻',raw:raw('电阻描述对电流的阻碍。'),ask:()=>{throw Error('should not call');}});assert.equal(prose.audit,null);
 let stopped=false;await assert.rejects(auditNumericalAnswer({question:'求电压',raw:raw(bad),check:()=>{if(stopped)throw Error('停止');},ask:async()=>{stopped=true;return report();}}),/停止/);
});
test('re-audit recognizes equivalent SI units while keeping qualitative doubts visibly unresolved',async()=>{
 let calls=0;const fixed='电压约为49.7508 mV。';
 const result=await auditNumericalAnswer({question:'求电压',raw:raw(bad),instruction:'审计',ask:async()=>{
  if(++calls===1)return report();
  return JSON.stringify({t:'numerical-audit',applicable:true,checks:[{quote:fixed,reported:'49.7508',expression:'5000*(-expm1(-0.01))',unit:'mV'}],issues:['公式适用条件仍建议核对。']});
 },repair:async()=>raw(fixed)});
 assert.equal(result.raw,raw(fixed));assert.equal(result.audit.status,'corrected-review');assert.match(result.audit.issues[0],/条件/);
});
test('learning task replaces a corrected draft, persists audit provenance and replays the final answer',async t=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'yiwen-audit-'));
 let engine;
 t.after(async()=>{
  await engine?.close();
  await fs.rm(root,{recursive:true,force:true,maxRetries:5,retryDelay:40});
 });
 await fs.mkdir(path.join(root,'lesson'));await fs.writeFile(path.join(root,'lesson/topic.json'),JSON.stringify({schema:2,slug:'lesson',title:'RC',guided:true}));let calls=0;
 engine=await startLearningEngine({root,port:0,provider:{config:()=>({baseUrl:'https://fixture.invalid/v1',apiKey:'fixture',model:'fixture'})},fetcher:async(_u,options)=>{
  const body=JSON.parse(options.body),prompt=body.messages.at(-1).content;
  calls++;let answer;
  if(prompt.includes('【待核对问题与回答'))answer=prompt.includes(good)?report(good,'0.0497508'):report();
  else answer=prompt.includes('【数值审计发现】')?raw(good):raw(bad);
  return Response.json({choices:[{message:{content:answer}}]});
 }});
 const response=await fetch(engine.origin+'/lesson/api/ask',{method:'POST',headers:{Origin:engine.origin,'Content-Type':'application/json'},body:JSON.stringify({question:'理想RC电路，5 V阶跃，零初压，t/RC=0.01。求电压。',qa:{id:'audit-example'}})});
 const events=(await response.text()).trim().split('\n').map(JSON.parse),end=events.at(-1);
 const displayed=events.findIndex(event=>event.replaceText?.includes(bad)||event.delta?.includes(bad));
 const bodyDone=events.findIndex(event=>Number.isFinite(event.bodyCompletedAt)&&!event.done);
 const auditStarted=events.findIndex(event=>event.status?.includes('复算'));
 assert.ok(displayed>=0&&displayed<bodyDone&&bodyDone<auditStarted,'the original answer is readable before numerical verification begins');
 assert.equal(calls,4);assert.equal(end.done,true);assert.equal(end.audit.status,'corrected');assert.equal(end.blocks[0].md,good);assert.ok(events.some(e=>e.replaceText===raw(good)));
 const saved=JSON.parse(await fs.readFile(path.join(root,'lesson/data/qa/audit-example.json')));assert.equal(saved.audit.status,'corrected');assert.equal(saved.blocks[0].md,good);
 const replay=await(await fetch(engine.origin+'/api/tasks/'+saved.taskId+'/stream')).text();assert.match(replay,/corrected/);assert.match(replay,/0.0497508/);
 const browser=vm.createContext({window:{},setInterval:()=>{}});vm.runInContext(await fs.readFile(new URL('../src/engine/thinking.js',import.meta.url),'utf8'),browser);
 const thinking=browser.window.ThinkingStatus.reasoningHTML({text:'检查单位。'},saved.audit);
 assert.match(thinking,/数值复核/);assert.match(thinking,/数值已修正并复算/);assert.doesNotMatch(thinking,/numerical-audit|修正前的数值记录|<li>/);
 assert.match(browser.window.ThinkingStatus.auditHTML({status:'unavailable'}),/复核未完成/);
});

test('concept explanations skip separate model audits while explicit and numerical result questions retain them',async()=>{
 for(const question of ['什么是BCD？解释8位补码和溢出。','电压是什么？为什么会出现电流？','需求分析中如何表达概率和误差？','解释2的8次方在补码中的意义。','计算机如何表示8位补码？','用2×2矩阵解释线性变换，不要求数值计算。']){
  assert.equal(isCalculationQuestion(question),false,question);
  assert.equal(needsNumericalAudit(question,'例如 251−256＝−5，127+1 在8位补码中是−128。'),false,question);
  assert.match(reviewInstruction(question),/轻量复查/);
  const result=await auditNumericalAnswer({question,raw:raw('例如 251−256＝−5。'),ask:()=>{throw Error('概念题不应增加调用');}});
  assert.equal(result.audit,null);
 }
 for(const question of ['计算2+2。','求10µs时的电压','理想RC，R=10kΩ，C=100nF 的时间常数？','10000人中真阳性99，假阳性495，概率是多少？','11111011转换成十进制','calculate 2^8']){
  assert.equal(needsNumericalAudit(question,'结果为 4。'),true,question);
  assert.equal(reviewInstruction(question),'');
 }
});

test('Unicode negative signs remain part of quoted results instead of becoming false arithmetic failures',()=>{
 for(const [quote,expression,reported,expected] of [
  ['而 251−256＝−5，也能核对它的补码含义。','251-256','5','-5'],
  ['127＋1 在 8 位补码中得到 −128。','127+1-256','128','-128'],
  ['8 位补码的最小值为 **−128**。','-2^7','−128','-128'],
  ['结果为 − 0.25 V。','-1/4','0.25','-0.25'],
  ['结果为 −.5 V。','-1/2','-.5','-0.5'],
 ]){
  const audit=inspectCalculations(report(quote,reported,expression),quote);
  assert.equal(audit.status,'checked',quote);assert.equal(audit.checks[0].reported,expected);
 }
 const wrong='结果为 −5。';assert.equal(inspectCalculations(report(wrong,'5','5'),wrong).status,'needs-review');
 const ambiguous='从 −5 变化到 5。';assert.equal(inspectCalculations(report(ambiguous,'5','5'),ambiguous).checks.length,0);
});

test('concept teaching makes only the original request, persists no audit and includes lightweight self-review',async t=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'yiwen-light-review-'));
 let engine;
 t.after(async()=>{
  await engine?.close();
  await fs.rm(root,{recursive:true,force:true,maxRetries:5,retryDelay:40});
 });
 await fs.mkdir(path.join(root,'lesson'));await fs.writeFile(path.join(root,'lesson/topic.json'),JSON.stringify({schema:2,slug:'lesson',title:'BCD',guided:true}));let calls=0;
 engine=await startLearningEngine({root,port:0,provider:{config:()=>({baseUrl:'https://fixture.invalid/v1',apiKey:'fixture',model:'fixture'})},fetcher:async(_u,options)=>{
  const prompt=JSON.parse(options.body).messages.at(-1).content;
  calls++;assert.match(prompt,/本轮轻量复查/);
  return Response.json({choices:[{message:{content:raw('**BCD（二进制编码的十进制数）**在每个十进制位使用4位；8位补码范围是−128～127。')}}]});
 }});
 const response=await fetch(engine.origin+'/lesson/api/ask',{method:'POST',headers:{Origin:engine.origin,'Content-Type':'application/json'},body:JSON.stringify({question:'什么是BCD？解释8位补码。',qa:{id:'concept'}})});
 const events=(await response.text()).trim().split('\n').map(JSON.parse);assert.equal(events.at(-1).done,true);assert.equal(calls,1);assert.equal(events.at(-1).audit,null);
 const saved=JSON.parse(await fs.readFile(path.join(root,'lesson/data/qa/concept.json')));assert.equal(saved.audit,null);assert.match(saved.blocks[0].md,/BCD/);
});

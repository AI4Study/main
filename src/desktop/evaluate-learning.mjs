// Explicit maintainer benchmark. Caller must supply an isolated profile; only
// synthetic teaching questions and a generated chart are sent to the model.
import fs from 'node:fs/promises';
import path from 'node:path';
import {scanModelObjects} from '../core/model-output.mjs';
import {complete} from '../core/provider.mjs';
import {PromptStore} from '../core/prompt-store.mjs';
import {auditNumericalAnswer} from '../core/numerical-audit.mjs';
import {guidedInstruction,guideOptions} from '../engine/learning-workflow.mjs';
import {PLAN_PRESETS,parseLearningSummary,planPrompt,normalizePlan,planBlock} from '../engine/learning-summary.mjs';
import {parseObject} from '../engine/perspectives.mjs';

export const learningExamples=[
 {id:'engineering-rc',question:'理想串联RC，R=10kΩ，C=100nF，5V阶跃，初压0。求时间常数和10µs时电压的精确值、线性近似及相对误差（分母用精确值）。完整说明条件。',reference:'τ=1ms；精确0.0497508313V；近似0.05V；误差0.500833%。'},
 {id:'screening-statistics',question:'仅作虚构统计教学：10000人，患病率1%，灵敏度99%，特异度95%。阳性者患病概率是多少？用自然频数说明为何不是99%；不提供个人医疗建议。',reference:'真阳性99；假阳性495；99/594=16.6667%。'},
];
// Explicit maintainer-only checks. All questions and records are synthetic.
export async function evaluateFormatting({config,root,fetcher=fetch,onProgress=()=>{}}){
 const {startLearningEngine}=await import('../engine/serve.mjs');
 const data=path.join(root,'learning-data'),lesson=path.join(data,'formatdemo');
 await fs.mkdir(lesson,{recursive:true});await fs.writeFile(path.join(lesson,'topic.json'),JSON.stringify({schema:2,slug:'formatdemo',title:'公式与排版回归',guided:true}));
 const examples=[
  {id:'bcd',question:'BCD（二进制编码的十进制数）和普通二进制是什么区别？用59作例子，并简要解释8位补码和溢出。这是一道概念讲解题。'},
  {id:'rc',question:learningExamples[0].question,reference:learningExamples[0].reference},
  {id:'matrix',question:'解释二维线性变换与矩阵的联系，用一个2×2矩阵和列向量举例，写成独立公式；本轮讲概念，不要求数值计算。'},
  {id:'medical',question:learningExamples[1].question,reference:learningExamples[1].reference},
 ];
 const prompts=new PromptStore(root),report={model:config.model,date:new Date().toISOString(),cases:[],note:'仅发送合成问题；不导出密钥、用户材料或接口思考内容。'};let calls=0;
 const engine=await startLearningEngine({root:data,port:0,provider:{config:()=>config},readPrompt:id=>prompts.read(id),fetcher:(...args)=>{calls++;return fetcher(...args);}});
 try{
  for(const example of examples){
   const started=Date.now(),before=calls;
   const response=await fetch(engine.origin+'/formatdemo/api/ask',{method:'POST',headers:{Origin:engine.origin,'Content-Type':'application/json'},body:JSON.stringify({question:example.question,qa:{id:example.id}})});
   const events=(await response.text()).trim().split('\n').map(JSON.parse),end=events.at(-1);
   report.cases.push({...example,done:end.done===true,error:end.error||undefined,blocks:end.blocks||[],audit:end.audit||null,calls:calls-before,totalMs:Date.now()-started});
   await fs.writeFile(path.join(root,'formatting-results.json'),JSON.stringify(report,null,2));onProgress(example.id+' '+(end.done?'completed':end.error||'failed'));
  }
 }finally{await engine.close();}
 return {cases:report.cases.length,completed:report.cases.filter(c=>c.done).length};
}
export async function evaluateNumericalAudit({config,root,fetcher=fetch,onProgress=()=>{}}){
 await fs.mkdir(root,{recursive:true});const prompts=new PromptStore(root),report={model:config.model,date:new Date().toISOString(),cases:[]};
 const fixtures=[
  {id:'wrong-rc',question:learningExamples[0].question,draft:'时间常数为1 ms。10 µs时电容电压约为0.0248751 V，线性近似0.0500 V，相对误差0.500833%。',reference:learningExamples[0].reference},
  {id:'wrong-probability',question:learningExamples[1].question,draft:'10000人中真阳性99人，假阳性495人。所以阳性者患病概率为99%。',reference:learningExamples[1].reference},
  {id:'correct-arithmetic',question:'计算2+2。',draft:'2+2=4。',reference:'4'},
 ];
 for(const fixture of fixtures){
  const started=Date.now();let calls=0;
  const call=async(prompt,fast=true)=>{calls++;return complete({...config,timeoutSeconds:90},{system:prompts.read('response-presentation'),user:prompt,fast},fetcher);};
  const result=await auditNumericalAnswer({question:fixture.question,raw:JSON.stringify({t:'text',md:fixture.draft}),instruction:prompts.read('numerical-audit'),ask:prompt=>call(prompt),repair:evidence=>call(guidedInstruction('start',fixture.question)+'\n【他现在问】\n'+fixture.question+'\n【原回答】\n'+fixture.draft+'\n'+evidence,false)});
  report.cases.push({...fixture,...result,calls,totalMs:Date.now()-started});await fs.writeFile(path.join(root,'audit-results.json'),JSON.stringify(report,null,2));onProgress(fixture.id+' '+result.audit?.status);
 }
 return {cases:report.cases.length,corrected:report.cases.filter(c=>c.audit?.status==='corrected').length};
}
export async function evaluateLearning({config,root,fetcher=fetch,onProgress=()=>{}}){
 await fs.mkdir(root,{recursive:true});const prompts=new PromptStore(root),report={date:new Date().toISOString(),model:config.model,cases:[],note:'合成题与图表测试，不代表真实文件的全面识别能力；不含密钥、用户材料或模型思考文本。'};
 const save=()=>fs.writeFile(path.join(root,'results.json'),JSON.stringify(report,null,2));
 const sections=parseLearningSummary(prompts.read('learning-summary'));
 const planFor=async question=>normalizePlan(parseObject(await complete({...config,timeoutSeconds:60},{system:'只输出 JSON。',user:planPrompt(sections,{scene:'延伸模式的讲解回答；循序渐进教学，本轮动作：start。',question}),fast:true},fetcher)),sections,PLAN_PRESETS.guided);
 const call=async(record,user,images=[])=>{
  const started=Date.now();let reasoningCharacters=0;
  try{
   record.raw=await complete({...config,timeoutSeconds:150},{system:prompts.read('response-presentation'),user,images,fast:true,onDelta:()=>{record.firstAnswerMs??=Date.now()-started;},onReasoning:text=>{reasoningCharacters+=text.length;}},fetcher);
   record.status='completed';
  }catch(error){record.status='failed';record.error=error.message;}
  record.totalMs=Date.now()-started;record.reasoningCharacters=reasoningCharacters;await save();onProgress(record.id+' '+record.status);
 };
 for(const example of learningExamples){
  const record={...example};report.cases.push(record);await save();
  await call(record,planBlock(await planFor(example.question))+'\n'+guidedInstruction('start',example.question)+'\n【他现在问】\n'+example.question);
  if(record.status==='completed'){
   const parsed=scanModelObjects(record.raw),meta=guideOptions(parsed),body=parsed.filter(o=>o.t==='text').map(o=>o.md||'').join('\n');
   record.format={textBlocks:parsed.filter(o=>o.t==='text').length,displayFormula:body.includes('$$'),bridge:meta.bridge,options:meta.options,hasDetailedChoices:meta.options.length>0&&meta.options.every(o=>o.description)};
  }
  await save();
 }
 const {createCanvas}=await import('@napi-rs/canvas');const c=createCanvas(1000,650),ctx=c.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,1000,650);ctx.fillStyle='black';ctx.font='30px sans-serif';
 for(const [text,x,y] of [['Synthetic calibration - page 9',70,65],['Concentration (mmol/L)',70,130],['Time (min)',690,580],['0',80,550],['10',800,560],['20',65,210],['(10, 17)',650,225],['Marker: ZETA-317',120,615]])ctx.fillText(text,x,y);
 ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(120,160);ctx.lineTo(120,520);ctx.lineTo(880,520);ctx.stroke();ctx.fillStyle='#315a9c';ctx.beginPath();ctx.arc(800,245,11,0,Math.PI*2);ctx.fill();
 const record={id:'visual-chart',question:'请读图：横轴与纵轴单位是什么？10分钟蓝点数值是多少？图中标记码是什么？看不清不要猜。',reference:'min；mmol/L；17；ZETA-317'};report.cases.push(record);
 await call(record,record.question,[{url:'data:image/png;base64,'+c.toBuffer('image/png').toString('base64'),label:'合成课件第9页'}]);
 report.status='completed';await save();return {cases:report.cases.length,completed:report.cases.filter(r=>r.status==='completed').length};
}

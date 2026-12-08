import fs from 'node:fs/promises';
import path from 'node:path';
import {MODES,rolesFor,rolePrompt,mapPrompt,parseObject,asStatement,moderatedMap} from '../engine/perspectives.mjs';
import {PLAN_PRESETS,parseLearningSummary,planPrompt,normalizePlan,planBlock} from '../engine/learning-summary.mjs';
import {PromptStore} from '../core/prompt-store.mjs';
import {complete} from '../core/provider.mjs';

// Maintainer-only, explicitly invoked benchmark. The caller supplies an isolated
// profile; credentials remain in memory and are never included in the report.
export const cases=[
 {mode:'cross',question:'教学用虚构筛查：患病率1%，灵敏度99%，特异度95%。假设筛查10000人，阳性是否意味着有99%概率患病？请核算，并讨论社区是否应宣传“阳性基本确诊”、应如何解释和安排下一步。只讨论给定假设，不给个人诊疗建议。',reference:'真阳性99，假阳性495，阳性预测值99/594=16.67%。灵敏度不是阳性预测值；不能把阳性宣传为确诊。'},
 {mode:'levels',question:'理想串联RC充电：5V阶跃，R=10kΩ，C=100nF，电容初压0。解释为什么早期可近似线性，并核算10µs、100µs时近似相对误差（分母用精确值）。若要求误差小于1%，早期范围约多长？把原理、过程、实际测量联系起来，实际器件参数未知时不要编造规格。',reference:'τ=1ms；精确值5(1-exp(-t/τ))，线性5t/τ；相对误差约0.500833%、5.083319%；1%上限约19.9338µs。'},
 {mode:'branches',question:'虚构社区服务预约：2000人申请1000个名额，500人没有智能手机；所有人的已知服务需求相同。仅线上先到先得是否合适？制度、经济与社会文化视角怎样安排公平且可执行的分配？区分事实、价值选择和待调查假设，不要假定500人都贫困或年老。',reference:'容量约束与数字渠道差异是已知事实。公平准则需明示；可比较抽签、多渠道登记、透明申诉；无手机不等于贫困或年老；成本与偏好需要调查。'},
];

export async function compareModes({config,root,fetcher=fetch,onProgress=()=>{}}){
 await fs.mkdir(root,{recursive:true});
 const prompts=new PromptStore(root),runs=[],sections=parseLearningSummary(prompts.read('learning-summary'));
 const checkpoint=()=>fs.writeFile(path.join(root,'comparison.json'),JSON.stringify({date:new Date().toISOString(),model:config.model,baseUrl:config.baseUrl,reasoningEffort:config.reasoningEffort||'auto',transport:'Node fetch; not UI latency measurement',note:'文理交叉采用独立发言和主持人总结；高低维与多视角分别比较独立和逐轮发言。参考答案为本地教学核算。',runs},null,2));
 // Calls use the same production prompt templates and parser as discussions.
 // Override only visibility, so this is a controlled prompt comparison.
 for(const [n,item] of cases.entries())for(const interaction of item.mode==='cross'?['independent']:n%2?['dialogue','independent']:['independent','dialogue']){
  const plan=async(scene,context,preset)=>normalizePlan(parseObject(await complete(config,{system:'只输出 JSON。',user:planPrompt(sections,{scene,question:item.question,context}),fast:true},fetcher)),sections,PLAN_PRESETS[preset]);
  const statements=[],calls=[],started=Date.now(),record={...item,interaction,statements,calls,status:'running'};runs.push(record);await checkpoint();
  const speakerPlan=await plan('分枝讨论·'+MODES[item.mode].name+'：学科或视角发言。','','speaker');
  for(const role of rolesFor(item.mode,item.question)){
   const allowPass=item.mode==='cross'&&statements.some(statement=>!statement.absent);
   const prompt=planBlock(speakerPlan)+'\n'+rolePrompt(item.mode,role,'【题目】\n'+item.question,statements,interaction,allowPass);
   calls.push({role:role.id,prompt});
   const call=calls.at(-1),at=Date.now();
   onProgress(item.mode+' / '+interaction+' / '+role.name);
   const raw=await complete(config,{system:'你在学习者自己电脑上的学习页面里当导师。回答格式、规则和材料都在用户消息里，严格照着做。你没有读文件和上网的工具，只根据用户消息里的材料回答。',user:prompt,onDelta:()=>{call.firstDeltaMs??=Date.now()-at;}},fetcher);
   const statement=asStatement(role,parseObject(raw),allowPass);
   call.totalMs=Date.now()-at;call.raw=raw;
   if(!statement)throw Error('测试发言格式不完整：'+role.name);
   statements.push(statement);await checkpoint();
  }
  const moderatorPlan=await plan('分枝讨论·'+MODES[item.mode].name+'：主持人整理各视角的观点关系。',statements.map(statement=>statement.name+'：'+statement.claim).join('\n'),'moderator');
  const prompt=planBlock(moderatorPlan)+'\n'+mapPrompt(item.mode,statements.filter(statement=>!statement.absent),interaction),call={role:'moderator',prompt},at=Date.now();calls.push(call);
  onProgress(item.mode+' / '+interaction+' / 主持人');
  const raw=await complete(config,{system:'你在学习者自己电脑上的学习页面里当导师。回答格式、规则和材料都在用户消息里，严格照着做。你没有读文件和上网的工具，只根据用户消息里的材料回答。',user:prompt,onDelta:()=>{call.firstDeltaMs??=Date.now()-at;}},fetcher);
  const parsed=parseObject(raw);if(!parsed)throw Error('测试主持人格式不完整');
  call.raw=raw;call.totalMs=Date.now()-at;
  Object.assign(record,{map:moderatedMap(item.mode,parsed,statements),totalMs:Date.now()-started,status:'completed'});await checkpoint();
 }
 return {runs:runs.length,calls:runs.reduce((n,r)=>n+r.calls.length,0)};
}

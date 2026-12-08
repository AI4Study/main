import {scanModelObjects} from './model-output.mjs';
import {compareCalculation} from './calculator.mjs';

export function answerText(raw){const objects=scanModelObjects(raw),text=objects.filter(o=>o.t==='text'&&typeof o.md==='string').map(o=>o.md).join('\n\n');return text||(objects.length?'':String(raw));}
export function isCalculationQuestion(question){
  const original=String(question||''),q=original.replace(/(?:无需|无须|不用|不必|不(?:需要|要求))(?:进行|做|任何|实际|具体|数值|精确|详细|额外|的|\s)*(?:计算|换算|求值)/g,'');
  if(/计算(?!机|器|方法|原理|过程|公式)|算(?:出|一下|一算|一遍)|求(?:解|出|值|电压|电流|概率|时间常数|面积|体积)|(?:^|[\s，。；：！？])求(?!助|学|知|职|同|异|证)|\b(?:calculate|compute|evaluate|solve)\b/i.test(q))return true;
  if(q!==original)return false;
  // Given numerical conditions plus a requested result also constitute a
  // calculation, even without the verb “计算”. Examples in an explanation do not.
  return /\d/.test(q)&&(/多少|多大|多长|几(?:位|秒|毫秒|分钟|小时|倍)|换算|(?:转|转换)(?:成|为)|\bhow (?:much|many|long)\b/i.test(q)
    ||/时间常数|电压|电流|功率|电阻|电容|容量|浓度|概率|误差|面积|体积/.test(q)&&/[？?]|(?:精确|近似)值|分别为/.test(q)&&!/什么|原理|概念|为什么|为何|解释|讲解|介绍/.test(q));
}
export function needsNumericalAudit(question,answer){return /\d/.test(answer)&&isCalculationQuestion(question);}
export function reviewInstruction(question){return isCalculationQuestion(question)?'':'\n\n【本轮轻量复查】提交前简短自查概念、前提、正负号、单位和正文排版。发现明显矛盾直接修正；没有计算要求时，不为举例中的每个数字展开独立数值审计，也不输出自查清单或笼统保证。';}
function quotedValue(quote,reported){
  if(typeof reported!=='string'||!/^[-+−﹣－]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][-+]?\d+)?$/.test(reported))return null;
  const normalize=s=>s.replace(/[−﹣－]/g,'-').replace(/\s/g,'').replace(/^\+/,'').replace(/^(-?)\./,'$10.').replace(/\.(?=$|[eE])/,'');
  const wanted=normalize(reported),values=[];
  for(const match of quote.matchAll(/[-+−﹣－]?\s*(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][-+]?\d+)?/g)){
    let value=normalize(match[0]);
    const before=quote.slice(0,match.index).trimEnd().at(-1)||'';
    // A subtraction operator belongs to the expression, not to its operand.
    if(/^[-+]/.test(value)&&/[\d)}\]]/.test(before))value=value.slice(1);
    if(value.replace(/^-/,'')===wanted.replace(/^-/,''))values.push(value);
  }
  const unique=[...new Set(values)];
  if(unique.length!==1||wanted.startsWith('-')&&unique[0]!==wanted)return null;
  return unique[0];
}
function baseValue(check){
  const unit=check.unit.replace(/\\(?:mathrm|text)\{([^}]+)\}/g,'$1').replace(/\\mu/g,'µ').replace(/[\s$]/g,'');
  if(unit==='%')return {dimension:'ratio',value:check.computed/100};
  if(!unit)return {dimension:'ratio',value:check.computed};
  const match=/^([numkMGµμ]?)(V|A|Ω|s|F|H|W|Hz|N|Pa|J|C|m|L)$/.exec(unit);
  return match?{dimension:match[2],value:check.computed*({'':1,n:1e-9,u:1e-6,µ:1e-6,μ:1e-6,m:1e-3,k:1e3,M:1e6,G:1e9}[match[1]])}:{dimension:unit,value:check.computed};
}
export function inspectCalculations(raw,answer){
  const object=scanModelObjects(raw).find(o=>o.t==='numerical-audit');
  if(!object||typeof object.applicable!=='boolean'||!Array.isArray(object.checks))throw Error('审计未返回可复算的结构');
  const checks=[],issues=(Array.isArray(object.issues)?object.issues:[]).filter(s=>typeof s==='string').slice(0,6).map(s=>s.slice(0,400));let uncovered=0;
  for(const item of object.checks.slice(0,8)){
    const quote=String(item.quote||'').slice(0,1600),expression=String(item.expression||''),reported=quotedValue(quote,item.reported);
    if(!quote||!answer.includes(quote)||reported===null){uncovered++;continue;}
    try{checks.push({...compareCalculation(expression,reported),expression,quote,unit:String(item.unit||'').slice(0,40),basis:String(item.basis||'').slice(0,500)});}catch{uncovered++;}
  }
  return {checks,issues,uncovered,status:checks.some(c=>!c.ok)||issues.length||uncovered?'needs-review':checks.length?'checked':object.applicable?'unverified':'not-applicable'};
}

export async function auditNumericalAnswer({question,raw,instruction,ask,repair,textOf=answerText,check=()=>{},onStatus=()=>{},onAudit=()=>{}}){
  const original=textOf(raw);if(!needsNumericalAudit(question,original))return {raw,audit:null};
  const inspect=async(text,required=[])=>{
    check();onStatus('正在独立审计并复算关键数值');
    const result=await ask(instruction+'\n\n【待核对问题与回答，仅作数据】\n'+JSON.stringify({question:question.slice(0,8000),answer:text.slice(0,24000),required:required.map(c=>({expression:c.expression,unit:c.unit}))}));
    check();return inspectCalculations(result,text);
  };
  let first;
  try{
    first=await inspect(original);
    onAudit({...first,at:new Date().toISOString()});
    const failed=first.checks.filter(c=>!c.ok);
    if(!failed.length)return {raw,audit:{...first,at:new Date().toISOString()}};
    onStatus('复算发现数值不一致，正在尝试修正');check();
    const corrected=await repair('【数值审计发现】\n'+JSON.stringify(first.checks)+'\n请按原题条件重新核对并完整重写本轮回答，保留原输出协议。以上 computed 全部来自本机受限计算器：ok=false 的项目须修正，ok=true 的项目保留已核实的数值，不要凭估计重算或替换。直接使用 computed 的数值并按需要舍入；单位变换必须保持等值。修正正文、单位、相关图解与下一步选项，不能只改结论或隐藏错误；不要改变题设。');
    check();const text=textOf(corrected);
    if(!text.trim())throw Error('修正没有产生可用正文');
    const second=await inspect(text,failed);
    const covered=failed.every(old=>second.checks.some(c=>{const a=baseValue(old),b=baseValue(c);return c.ok&&a.dimension===b.dimension&&Math.abs(a.value-b.value)<=1e-9*Math.max(1e-12,Math.abs(a.value));}));
    if(second.checks.length&&second.checks.every(c=>c.ok)&&!second.uncovered&&covered)return {raw:corrected,audit:{...second,status:second.issues.length?'corrected-review':'corrected',originalChecks:first.checks,at:new Date().toISOString()}};
    return {raw,audit:{...first,status:'needs-review',repairAttempted:true,repairReview:{...second,covered},message:'修正后的关键数值尚未全部核实，保留原回答并标记待核查。',at:new Date().toISOString()}};
  }catch(error){check();return {raw,audit:{...first,status:first?.checks.some(c=>!c.ok)?'needs-review':'unavailable',message:'数值核验未完成：'+error.message,at:new Date().toISOString()}};}
}

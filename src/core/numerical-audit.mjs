import {scanModelObjects} from './model-output.mjs';
import {compareCalculation} from './calculator.mjs';

export function answerText(raw){const objects=scanModelObjects(raw),text=objects.filter(o=>o.t==='text'&&typeof o.md==='string').map(o=>o.md).join('\n\n');return text||(objects.length?'':String(raw));}
export function needsNumericalAudit(question,answer){return /\d/.test(answer)&&(/计算|求|数值|误差|概率|时间常数|近似|电压|电流|容量|浓度|calculate|compute|probability/i.test(question)||/\d[^\n]{0,50}(?:=|≈)[^\n]{0,50}\d/.test(answer));}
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
    const quote=String(item.quote||'').slice(0,1600),expression=String(item.expression||''),reported=item.reported;
    const quotedNumber=typeof reported==='string'&&new RegExp('(?<![\\d.])'+reported.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'(?![\\d.])').test(quote);
    if(!quote||!answer.includes(quote)||!quotedNumber){uncovered++;continue;}
    try{checks.push({...compareCalculation(expression,reported),expression,quote,unit:String(item.unit||'').slice(0,40),basis:String(item.basis||'').slice(0,500)});}catch{uncovered++;}
  }
  return {checks,issues,uncovered,status:checks.some(c=>!c.ok)||issues.length||uncovered?'needs-review':checks.length?'checked':object.applicable?'unverified':'not-applicable'};
}

export async function auditNumericalAnswer({question,raw,instruction,ask,repair,check=()=>{},onStatus=()=>{},onAudit=()=>{}}){
  const original=answerText(raw);if(!needsNumericalAudit(question,original))return {raw,audit:null};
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
    check();const text=answerText(corrected);
    if(!text.trim())throw Error('修正没有产生可用正文');
    const second=await inspect(text,failed);
    const covered=failed.every(old=>second.checks.some(c=>{const a=baseValue(old),b=baseValue(c);return c.ok&&a.dimension===b.dimension&&Math.abs(a.value-b.value)<=1e-9*Math.max(1e-12,Math.abs(a.value));}));
    if(second.checks.length&&second.checks.every(c=>c.ok)&&!second.uncovered&&covered)return {raw:corrected,audit:{...second,status:second.issues.length?'corrected-review':'corrected',originalChecks:first.checks,at:new Date().toISOString()}};
    return {raw,audit:{...first,status:'needs-review',repairAttempted:true,repairReview:{...second,covered},message:'修正后的关键数值尚未全部核实，保留原回答并标记待核查。',at:new Date().toISOString()}};
  }catch(error){check();return {raw,audit:{...first,status:first?.checks.some(c=>!c.ok)?'needs-review':'unavailable',message:'数值核验未完成：'+error.message,at:new Date().toISOString()}};}
}

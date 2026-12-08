import {parseObject} from './perspectives.mjs';
import {auditNumericalAnswer} from '../core/numerical-audit.mjs';

const list=value=>Array.isArray(value)?value:[];
// Audit the content that is actually displayed. Reference quotes and IDs belong
// to other speakers and must not be rewritten by the reviewing call.
export function discussionAnswerText(raw){
 const value=parseObject(raw);if(!value)return '';
 return [value.claim,...list(value.premises),...list(value.evidence).filter(v=>typeof v==='string'),value.scope,value.uncertainty,value.recap,
  ...['consensus','conflict','premise','evidence','terms','open'].flatMap(key=>list(value[key]).map(item=>item?.point))]
  .filter(v=>typeof v==='string').join('\n\n');
}
export async function reviewDiscussionAnswer({question,prompt,raw,ask,check,onStatus,onAudit,instruction,valid,view=value=>value}){
 const refs=value=>JSON.stringify(['consensus','conflict','premise','evidence','terms','open'].map(key=>list(value?.[key]).filter(v=>v&&typeof v==='object').map(v=>({ids:v.ids,refs:v.refs}))));
 const result=await auditNumericalAnswer({question,raw,textOf:text=>discussionAnswerText(JSON.stringify(view(parseObject(text)))),instruction,check,onStatus,onAudit,ask,
  repair:async evidence=>{
   const corrected=await ask(prompt+'\n\n'+evidence+'\n\n【待修正的本次发言】\n'+raw+'\n保留原有JSON字段及角色身份，只修正本次发言；地图的refs、quote和角色id是原句索引，不能改写。');
   if(!valid(parseObject(corrected))||refs(parseObject(corrected))!==refs(parseObject(raw)))throw Error('修正未保留原发言结构和证据索引');
   return corrected;
  }});
 return result;
}

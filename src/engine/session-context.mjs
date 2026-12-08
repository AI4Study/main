import {answer,array} from '../core/workflow-state.mjs';
import {historyText,projectedTurns,matchingHistoryRows} from '../core/dsh-context.mjs';
import {discussionVoice} from '../core/discussion-source.mjs';

const answerRow = qa => ({id:qa.id,question:qa.q,answer:answer(qa),model:qa.model});
const sourceId = qa => qa?.anchor?.qa || qa?.retell?.qa || qa?.origin?.sourceQa;
const complete = qa => qa?.id && !qa.generating && !qa.interrupted && !qa.lesson &&
  !['summary','learning-summary'].includes(qa.kind) && answer(qa).trim();

export function learningSourceRecords(session,records) {
  const ids=new Set(matchingHistoryRows(session,records.filter(complete).map(answerRow)).map(row=>row.id));
  return records.filter(qa=>ids.has(qa.id));
}

export async function learningSession(store, slug, records, next={}, options=null) {
  const byId=new Map(records.map(qa=>[qa.id,qa]));
  const cache=new Map();
  async function sessionFor(thread, current, stack) {
    const existing=cache.get(thread);
    if(existing)return existing;
    const own=records.filter(qa=>(qa.thread||'')===thread && qa.id!==next.id && complete(qa));
    const head=records.find(qa=>(qa.thread||'')===thread && sourceId(qa)) || current;
    const anchor=thread && byId.get(sourceId(head));
    const parent=anchor?.thread||'';
    let fork=null;
    if(complete(anchor) && parent!==thread && !stack.has(parent)){
      const source=await sessionFor(parent,anchor,new Set([...stack,thread]));
      fork=store.fork(source,answerRow(anchor));
    }
    const requestedThread=next.thread||'';
    const result=await store.reconcile(['learning',slug,thread],own.map(answerRow),fork,options?.preview||thread===requestedThread?options:null);
    cache.set(thread,result);
    return result;
  }
  return sessionFor(next.thread||'',next,new Set());
}

function statementText(statement) {
  return [
    '主张：'+statement.claim,
    '前提：'+array(statement.premises).join('；'),
    '依据：'+array(statement.evidence).join('；'),
    statement.scope ? '范围：'+statement.scope : '',
    statement.uncertainty ? '不确定：'+statement.uncertainty : '',
  ].filter(Boolean).join('\n');
}

export async function roleSession(store, discussion, role) {
  const statement=discussionVoice(discussion,role);
  const opening=statement ? {id:'original',question:discussion.question,answer:statementText(statement)} : null;
  const later=array(discussion.followups).flatMap((item,index)=>item.role===role && item.text ? [{
    id:item.id||'legacy-'+index,question:item.question,answer:item.text,
  }] : []);
  return {opening,session:await store.reconcile(['discussion',discussion.id,role],opening ? [opening,...later] : later)};
}

export async function sideSession(store, sourceStore, discussion, side) {
  const source=await roleSession(sourceStore,discussion,side.role);
  const fork=source.opening ? store.fork(source.session,source.opening) : null;
  const rows=array(side.turns).map((item,index)=>({
    id:item.id||String(index),question:item.question,answer:answer({blocks:item.blocks}),
  }));
  return store.reconcile(['side',discussion.id,side.id],rows,fork);
}

export const learningHistory = session => historyText(projectedTurns(session));
export const sameRoleHistory = session => historyText(projectedTurns(session).slice(1),11000);
export const sideHistory = session => projectedTurns(session,{own:true}).slice(-6);

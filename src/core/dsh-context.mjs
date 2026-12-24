import path from 'node:path';
import {createHash} from 'node:crypto';
import {Context} from '@deepseek-ai/cordis';
import SessionStore,{Session, SESSION_FORMAT_VERSION, buildForkSeed} from '@deepseek-ai/dsh-session';
import SessionProjections from '@deepseek-ai/dsh-session-projection';
import TokenMeter from '@deepseek-ai/dsh-token-meter';
import BasicCompaction from '@deepseek-ai/dsh-compaction-basic';
import {isCompactCheckpointSource} from '@deepseek-ai/dsh-compaction/checkpoint';
import {attachLlm,providerRoute,withModelProvider} from './provider.mjs';
import * as JsonlPersistence from '@deepseek-ai/dsh-session-persistence-jsonl';

const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0,32);
const resetId = 'yiwen-surface-reset';
const text = (value,limit) => String(value ?? '').trim().slice(0,limit);
const block = value => ({type:'text',text:value});

function messagesFor(row) {
  const signature = hash([row.id,row.question,row.answer]);
  return [
    {id:'q-'+signature,role:'user',source:{kind:'user'},content:[block(row.question)]},
    {id:'a-'+signature,role:'assistant',source:{kind:'model',provider:'yiwen',model:row.model || 'unrecorded'},content:[block(row.answer)]},
  ];
}

function turnInputs(turn, question, answer) {
  return [
    ['turn/start',{turn}],
    ['user/message',question,{surfaceOp:'append'}],
    ['step/start',{turn,step:1}],
    ['assistant/message',{
      turn,step:1,message:answer,
      // Importing a completed reply is represented as a single text chunk.
      stream:[{type:'text-chunks',time0:Date.now(),index:0,dt:[0],texts:[answer.content[0].text]}],
    },{surfaceOp:'append'}],
    ['step/end',{turn,step:1}],
    ['turn/end',{turn,reason:{kind:'completed'}}],
  ];
}

function visibleOwn(session) {
  return session.surface.nodes.flatMap(seq=>{
    if(!session.isOwnSeq(seq))return [];
    const message=session.deriveEventMessage(session.eventAt(seq));
    return message ? [{seq,message}] : [];
  });
}

function authoredMessages(session) {
  const events=session.snapshotEvents();
  const reset=events.findLast(event=>session.isOwnSeq(event.seq)&&event.type==='user/message'&&event.data.id===resetId);
  return events.slice((reset?.seq??-1)+1).flatMap(event=>{
    if(!session.isOwnSeq(event.seq))return [];
    if(event.type==='user/message'&&event.data.source.kind==='user')return [event.data];
    if(event.type==='assistant/message')return [event.data.message];
    return [];
  });
}

function restore(handle,record) {
  return Session.fromRestore(handle.id,record.events,handle.header,handle.inheritedEventCount,record.eventState);
}

function unpersistedSession(header,fork,desired) {
  const session=Session.create(header.id,fork?.events,header,fork?.count);
  let turn=session.snapshotEvents().findLast(event=>event.type==='turn/start')?.data.turn??0;
  session.append(desired.flatMap(([q,a])=>turnInputs(++turn,q,a)));
  return session;
}

function branchSeed(parent,row) {
  const id=messagesFor(row)[1].id;
  // A checkpoint may shadow the source in the current model surface. Forks
  // still use the immutable event for the original answer and its exact cut.
  const seq=parent.snapshotEvents().findLast(event=>event.type==='assistant/message'&&event.data.message.id===id)?.seq;
  if(seq===undefined)return null;
  const closed=parent.eventAt(seq+2);
  const boundary=closed?.type==='turn/end' ? closed.seq : seq;
  return {events:buildForkSeed(parent.snapshotEvents(0,boundary+1),boundary),count:boundary+1,identity:[parent.id,id,boundary]};
}

export async function openDshContext(root) {
  const context=new Context();
  const fiber=context.plugin(JsonlPersistence,{root:path.resolve(root),compression:'none'});
  await fiber.await();
  const storage=context.sessionPersistence;
  const locks=new Map();
  const fibers=[fiber];
  const shutdown=new AbortController();
  const warned=new Set();
  let compaction;

  async function compact(session,turn,options) {
    compaction??=(async()=>{
      const sessionFiber=context.plugin(SessionStore);
      const projectionFiber=context.plugin(SessionProjections);
      fibers.push(sessionFiber,projectionFiber);
      await Promise.all([sessionFiber.await(),projectionFiber.await(),attachLlm(context,fibers)]);
      const meter=context.plugin(TokenMeter);
      fibers.push(meter);
      await meter.await();
      const basic=context.plugin(BasicCompaction,{auto:false,maxTokens:1600});
      fibers.push(basic);
      await basic.await();
    })();
    await compaction;
    const {config,fetcher}=options;
    const route={provider:providerRoute(config),model:config.model};
    const {nodes,totalTokens}=context.tokenMeter.measure(session);
    const omit=nodes.filter(node=>session.isOwnSeq(node.seq));
    const visible=omit.filter(node=>session.deriveEventMessage(session.eventAt(node.seq))?.id!==resetId);
    const assistants=visible.filter(node=>session.eventAt(node.seq).type==='assistant/message');
    const end=assistants.at(-4)?.seq;
    if(end===undefined)return;
    if(totalTokens<Math.min(8200,options.tokenBudget??8200)){
      // The character-limited request can drop whole turns before the meter
      // reaches its token threshold. Only compact turns owned by this thread.
      const oldest=session.eventAt(assistants[0].seq).data.message.id;
      if(modelHistory(session).some(message=>message.id===oldest))return;
    }
    const start=visible[0].seq;
    const previous=session.snapshotEvents().findLast(event=>event.type==='compaction/end');
    if(previous?.data.error&&Date.now()-previous.time<60000)return;
    const signal=AbortSignal.any([shutdown.signal,AbortSignal.timeout(24000)]);
    session.append([['turn/start',{turn}],['step/start',{turn,step:1}]]);
    try{
      await withModelProvider(config,{fetcher},()=>context.compaction.compactRegion(start,end,{session,options:route},signal));
    }catch{
      // The DSH engine closes unsuccessful attempts. The original history
      // still serves the request when the configured model cannot summarize.
    }finally{
      session.append([['step/end',{turn,step:1}],['turn/end',{turn,reason:{kind:'completed'}}]]);
    }
  }

  async function reconcile(key, rows, fork=null, options=null) {
    const normalized=rows.map(row=>({
      id:row.id,question:text(row.question,4000),answer:text(row.answer,18000),model:row.model,
    })).filter(row=>row.question&&row.answer);
    const desired=normalized.map(messagesFor);
    const id='yiwen-'+hash([key,fork?.identity]);
    if(options?.preview)return unpersistedSession({id,version:SESSION_FORMAT_VERSION,createdAt:Date.now(),isSeeded:!!fork},fork,desired);
    const previous=locks.get(id);
    const current=(previous ? previous.catch(()=>{}) : Promise.resolve()).then(async()=>{
      const found=await storage.stat(id);
      let handle,session,storedSize=0;
      try {
        if(found){
          handle=await storage.open(id,'write');
          const record=await handle.read();
          storedSize=record.events.length;
          session=restore(handle,record);
        }else{
          const header={id,version:SESSION_FORMAT_VERSION,createdAt:Date.now(),isSeeded:!!fork};
          session=Session.create(id,fork?.events,header,fork?.count);
          handle=await storage.create(session.header,fork ? {inheritedEventCount:fork.count} : undefined);
        }
        const own=visibleOwn(session);
        const active=authoredMessages(session);
        const expectedIds=desired.flat().map(message=>message.id);
        const matches=active.length%2===0 && active.every((message,index)=>message.id===expectedIds[index]);
        if(!matches && own.length){
          session.append('user/message',{id:resetId,role:'user',source:{kind:'user'},content:[]},
            {surfaceOp:{op:'replace',startSeq:own[0].seq,endSeq:own.at(-1).seq},sourceEventSeqs:own.map(node=>node.seq)});
        }
        let turn=session.snapshotEvents().findLast(event=>event.type==='turn/start')?.data.turn ?? 0;
        const remaining=desired.slice(matches ? active.length/2 : 0);
        if(remaining.length)session.append(remaining.flatMap(([q,a])=>turnInputs(++turn,q,a)));
        if(options?.config && normalized.length>=4)await compact(session,turn+1,options);
        if(session.seq>storedSize)await handle.append(session.snapshotEvents(storedSize));
        await handle.flush();
        return session;
      }finally{
        await handle?.close();
      }
    }).catch(error=>{
      if(shutdown.signal.aborted)throw error;
      // JSONL is a derived cache. Original QA records remain authoritative.
      // Keep a damaged log intact and rebuild the full fork in memory.
      if(!warned.has(id)){warned.add(id);console.warn('会话缓存无法读取或写入，已从原始问答恢复上下文。');}
      const header={id,version:SESSION_FORMAT_VERSION,createdAt:Date.now(),isSeeded:!!fork};
      return unpersistedSession(header,fork,desired);
    });
    locks.set(id,current);
    try{return await current;}
    finally{if(locks.get(id)===current)locks.delete(id);}
  }

  return {
    reconcile,
    fork(parent,row){return branchSeed(parent,{
      id:row.id,question:text(row.question,4000),answer:text(row.answer,18000),
    });},
    async close(){
      shutdown.abort();
      await Promise.allSettled(locks.values());
      while(fibers.length)await fibers.pop().dispose();
    },
  };
}

export function matchingHistoryRows(session,rows) {
  const ids=new Set(session.deriveMessages().filter(message=>message.role==='assistant').map(message=>message.id));
  return rows.filter(row=>ids.has(messagesFor({...row,question:text(row.question,4000),answer:text(row.answer,18000)})[1].id));
}

export function projectedTurns(session,{own=false}={}) {
  const modelHistory=own ? visibleOwn(session).map(node=>node.message) : session.deriveMessages();
  const turns=[];
  for(const message of modelHistory){
    const content=message.content.filter(item=>item.type==='text').map(item=>item.text).join('\n').trim();
    if(!content || message.id===resetId)continue;
    if(isCompactCheckpointSource(message.source)){turns.push({summary:content});continue;}
    if(message.role==='user')turns.push({question:content,answer:''});
    else if(message.role==='assistant' && turns.length)turns.at(-1).answer=content;
  }
  return turns.filter(turn=>turn.answer||turn.summary);
}

export function modelHistory(session,budget=19000) {
  const messages=session.deriveMessages().filter(message=>message.id!==resetId);
  const chosen=[];
  const shorten=(message,limit)=>{
    const original=message.content.filter(block=>block.type==='text').map(block=>block.text).join('\n');
    const clipped=original.slice(0,limit);
    return {...message,content:[block(clipped+(clipped.length<original.length?'…':''))]};
  };
  const checkpoints=messages.filter(message=>isCompactCheckpointSource(message.source)).slice(-2);
  if(checkpoints.length)budget-=3600;
  for(let index=messages.length-1;index>0&&budget>300;index--){
    const assistant=messages[index];
    const user=messages[index-1];
    if(assistant.role!=='assistant'||user.role!=='user'||isCompactCheckpointSource(user.source))continue;
    const question=shorten(user,Math.min(1200,Math.floor(budget/4)));
    const reply=shorten(assistant,Math.min(3600,budget-question.content[0].text.length));
    chosen.push({index:index-1,messages:[question,reply]});
    budget-=question.content[0].text.length+reply.content[0].text.length+16;
    index--;
  }
  for(const checkpoint of checkpoints){
    chosen.push({index:messages.indexOf(checkpoint),messages:[shorten(checkpoint,Math.floor(3600/checkpoints.length))]});
  }
  return chosen.sort((a,b)=>a.index-b.index).flatMap(unit=>unit.messages);
}

// The legacy API and purpose-specific context snippets retain plain text.
export function historyText(turns,budget=16000) {
  const context=[];
  const checkpoint=turns.filter(turn=>turn.summary).at(-1)?.summary;
  const summary=checkpoint?.slice(0,Math.min(3600,Math.floor(budget/3)));
  if(summary)budget-=summary.length+32;
  for(let index=turns.length-1;index>=0 && budget>300;index--){
    const {question,answer}=turns[index];
    if(!answer)continue;
    const q=question.slice(0,Math.min(1200,Math.floor(budget/4)));
    const a=answer.slice(0,Math.min(3600,budget-q.length-20));
    context.push('学习者：'+q+'\n回答：'+a+(a.length<answer.length?'…':''));
    budget-=q.length+a.length+20;
  }
  if(summary)context.push('较早对话的摘要：\n'+summary);
  return context.reverse().join('\n\n');
}

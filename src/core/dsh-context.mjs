import path from 'node:path';
import {createHash} from 'node:crypto';
import {Context} from '@deepseek-ai/cordis';
import {Session, SESSION_FORMAT_VERSION, buildForkSeed} from '@deepseek-ai/dsh-session';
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

function restore(handle,record) {
  return Session.fromRestore(handle.id,record.events,handle.header,handle.inheritedEventCount,record.eventState);
}

function branchSeed(parent,row) {
  const id=messagesFor(row)[1].id;
  const seq=parent.surface.nodes.find(count=>parent.deriveEventMessage(parent.eventAt(count))?.id===id);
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

  async function reconcile(key, rows, fork=null) {
    const normalized=rows.map(row=>({
      id:row.id,question:text(row.question,4000),answer:text(row.answer,18000),model:row.model,
    })).filter(row=>row.question&&row.answer);
    const desired=normalized.map(messagesFor);
    const id='yiwen-'+hash([key,fork?.identity]);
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
        const active=own.filter(node=>node.message.id!==resetId);
        const expectedIds=desired.flat().map(message=>message.id);
        const matches=active.length%2===0 && active.every((node,index)=>node.message.id===expectedIds[index]);
        if(!matches && own.length){
          session.append('user/message',{id:resetId,role:'user',source:{kind:'user'},content:[]},
            {surfaceOp:{op:'replace',startSeq:own[0].seq,endSeq:own.at(-1).seq},sourceEventSeqs:own.map(node=>node.seq)});
        }
        let turn=session.snapshotEvents().findLast(event=>event.type==='turn/start')?.data.turn ?? 0;
        const remaining=desired.slice(matches ? active.length/2 : 0);
        if(remaining.length)session.append(remaining.flatMap(([q,a])=>turnInputs(++turn,q,a)));
        if(session.seq>storedSize)await handle.append(session.snapshotEvents(storedSize));
        await handle.flush();
        return session;
      }finally{
        await handle?.close();
      }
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
    async close(){await Promise.allSettled(locks.values());await fiber.dispose();},
  };
}

export function projectedTurns(session,{own=false}={}) {
  const modelHistory=own ? visibleOwn(session).map(node=>node.message) : session.deriveMessages();
  const turns=[];
  for(const message of modelHistory){
    const content=message.content.filter(item=>item.type==='text').map(item=>item.text).join('\n').trim();
    if(!content || message.id===resetId)continue;
    if(message.role==='user')turns.push({question:content,answer:''});
    else if(message.role==='assistant' && turns.length)turns.at(-1).answer=content;
  }
  return turns.filter(turn=>turn.answer);
}

// The app's existing provider adapter serializes the projected dialogue into a
// single user payload for compatibility with its OpenAI-compatible endpoints.
export function historyText(turns,budget=16000) {
  const context=[];
  for(let index=turns.length-1;index>=0 && budget>300;index--){
    const {question,answer}=turns[index];
    const q=question.slice(0,Math.min(1200,Math.floor(budget/4)));
    const a=answer.slice(0,Math.min(3600,budget-q.length-20));
    context.push('学习者：'+q+'\n回答：'+a+(a.length<answer.length?'…':''));
    budget-=q.length+a.length+20;
  }
  return context.reverse().join('\n\n');
}

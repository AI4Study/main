import fs from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {writeJsonAtomic} from './json-storage.mjs';

const active = s => s === 'running' || s === 'queued';
// Generation belongs to the local service, never to an HTTP connection. Inputs stay
// on disk for explicit retries; public snapshots exclude prompts and credentials.
export class TaskStore {
  constructor(root) {
    this.dir = path.join(root, '_tasks');
    fs.mkdirSync(this.dir, {recursive:true, mode:0o700});
    this.tasks = new Map(); this.live = new Map(); this.closing = false;
    for (const name of fs.readdirSync(this.dir).filter(n=>n.endsWith('.json'))) {
      try {
        const t = JSON.parse(fs.readFileSync(path.join(this.dir,name),'utf8'));
        if (!/^[\w-]+$/.test(t.id)) continue;
        this.tasks.set(t.id,t);
        if (active(t.status)) {
          t.status='interrupted';
          t.error={error:'interrupted',message:'应用已退出，已保留生成进度；可重新生成或继续未完成的讨论。'};
          this.flush(t);
        }
      } catch { /* A damaged task must not prevent access to learning records. */ }
    }
  }
  flush(t) {
    if (!t.meta?.temporary) writeJsonAtomic(path.join(this.dir,t.id+'.json'),t,{compact:true});
  }
  create(kind,input,meta) {
    if(this.closing) throw new Error('应用正在退出');
    const t={id:randomUUID(),kind,input,meta,status:'queued',text:'',events:[],createdAt:new Date().toISOString(),updatedAt:Date.now(),timings:{}};
    this.tasks.set(t.id,t); this.flush(t); return t;
  }
  snapshot(t) { if(typeof t==='string')t=this.tasks.get(t); if(!t)return null; const {input,...publicData}=t; return structuredClone(publicData); }
  list({filter=()=>true,limit=Infinity}={}) {
    // A slow stream must remain discoverable even after many later tasks finish.
    return [...this.tasks.values()].filter(filter)
      .sort((a,b)=>Number(active(b.status))-Number(active(a.status)) || b.updatedAt-a.updatedAt)
      .slice(0,limit).map(t=>this.snapshot(t));
  }
  update(t,patch={},event) {
    Object.assign(t,patch,{updatedAt:Date.now()});
    if(event?.reasoningReset){
      if(t.reasoning)delete t.reasoning[event.reasoningReset];
      this.flush(t);
      for(const fn of this.live.get(t.id)?.listeners||[])fn(event);
      return;
    }
    if(event?.reasoningDelta){
      const role=event.role||'answer';
      t.reasoning??={};
      const item=t.reasoning[role]??={text:'',kind:event.reasoningKind==='summary'?'summary':'reasoning'};
      item.text=(item.text+event.reasoningDelta).slice(0,30000);
      const l=this.live.get(t.id);
      if(l&&!l.timer)l.timer=setTimeout(()=>{l.timer=null;this.flush(t);},200);
      for(const fn of l?.listeners||[])fn(event);
      return;
    }
    const textEvent=event?.delta||typeof event?.replaceText==='string';
    if(typeof event?.replaceText==='string') {
      t.text=event.replaceText;
    } else if(event?.delta) {
      t.text+=event.delta;
      t.timings.firstDeltaMs ??= Date.now()-t.startedAt;
    } else if(event) {
      t.events.push(structuredClone(event)); if(t.events.length>120)t.events.splice(0,t.events.length-120);
    }
    const l=this.live.get(t.id);
    if(!textEvent) {if(l){clearTimeout(l.timer);l.timer=null;}this.flush(t);}
    else if(l&&!l.timer)l.timer=setTimeout(()=>{l.timer=null;this.flush(t);},200);
    for(const fn of l?.listeners||[])fn(event||{status:t.progress||t.status});
  }
  start(t,runner) {
    if(this.closing||this.live.has(t.id))return;
    const live={listeners:new Set(),cancel:new Set(),timer:null}; this.live.set(t.id,live);
    t.startedAt=Date.now();t.status='running';t.error=null;t.timings={};
    this.flush(t);
    const ctx={
      emit:(event,patch={})=>this.update(t,patch,event),
      check:()=>{if(t.status!=='running')throw Object.assign(new Error('已停止生成'),{error:t.status});},
      track:run=>{live.cancel.add(run.kill);run.done.then(()=>live.cancel.delete(run.kill),()=>live.cancel.delete(run.kill));return run;},
    };
    live.done=(async()=>{
      try {
        const result=await runner(t,ctx);
        if(t.status==='running') {
          t.result=result;t.status='completed';
          ctx.emit({done:true,...result});
        }
      } catch(e) {
        if(t.status==='running'){
          t.status='failed';
          t.error={error:e.error||'upstream_error',message:e.message||'生成未完成',...(e.httpStatus?{httpStatus:e.httpStatus}:{})};
          ctx.emit({...t.error,text:t.text});
        }
      } finally {
        if(!['completed','failed'].includes(t.status)&&!t.error)t.error={error:t.status,message:t.status==='interrupted'?'应用已退出，进度已保存。':'已停止生成，进度已保存。'};
        if(t.status!=='completed'&&t.status!=='failed')ctx.emit({...t.error,text:t.text});
        clearTimeout(live.timer);t.timings.totalMs=Date.now()-t.startedAt;this.flush(t);this.live.delete(t.id);
      }
    })();
  }
  async stream(t,res) {
    res.writeHead(200,{'Content-Type':'application/x-ndjson; charset=utf-8','Cache-Control':'no-store'});res.flushHeaders();
    const send=o=>{if(!res.destroyed&&!res.writableEnded)res.write(JSON.stringify(o)+'\n');};
    send({taskId:t.id,id:t.meta.discussionId,sources:t.meta.qa?.sources});
    if(t.text)send({delta:t.text});
    if(t.reasoning)send({reasoning:t.reasoning});
    for(const e of t.events)if(!e.done&&!e.error)send(e);
    const l=this.live.get(t.id);
    if(l){l.listeners.add(send);res.on('close',()=>l.listeners.delete(send));await l.done;l.listeners.delete(send);}
    else if(t.status==='completed')send({done:true,...t.result});
    else send({...t.error,error:t.error?.error||t.status,text:t.text});
    res.end();
  }
  async stop(id,status='cancelled') {
    const t=this.tasks.get(id);if(!t||!active(t.status))return;
    t.status=status;this.flush(t);
    const l=this.live.get(id);for(const kill of l?.cancel||[])kill();await l?.done;
  }
  async close() {this.closing=true;await Promise.all([...this.live.keys()].map(id=>this.stop(id,'interrupted')));}
}

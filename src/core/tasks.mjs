import fs from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {writeJsonAtomic} from './json-storage.mjs';

const active = s => s === 'running' || s === 'queued';
const publicEvent = e => !e.reasoningDelta && !e.reasoningReset && !e.reasoning;
function withoutReasoning(result) {
  if(!result)return result;
  const {reasoning,...visible}=result;
  if(visible.round){const {reasoning,...round}=visible.round;visible.round=round;}
  return visible;
}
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
    Object.defineProperty(t,'monotonicQueueStart',{value:performance.now(),configurable:true});
    this.tasks.set(t.id,t); this.flush(t); return t;
  }
  snapshot(t,{detail=true}={}) {
    if(typeof t==='string')t=this.tasks.get(t);
    if(!t)return null;
    const {input,reasoning,monotonicStart,monotonicQueueStart,events,result,text,visualRaw,visualBlock,thinkingSummary,...publicData}=t;
    if(!detail){
      const {qa,...meta}=publicData.meta;
      return structuredClone({...publicData,meta});
    }
    return structuredClone({...publicData,text,visualBlock,thinkingSummary,events:(events||[]).filter(publicEvent).map(withoutReasoning),result:withoutReasoning(result)});
  }
  hasActiveWork() { return this.live.size>0 || [...this.tasks.values()].some(t=>active(t.status)); }
  list({filter=()=>true,limit=Infinity,detail=true}={}) {
    // A slow stream must remain discoverable even after many later tasks finish.
    return [...this.tasks.values()].filter(filter)
      .sort((a,b)=>Number(active(b.status))-Number(active(a.status)) || b.updatedAt-a.updatedAt)
      .slice(0,limit).map(t=>this.snapshot(t,{detail}));
  }
  update(t,patch={},event) {
    Object.assign(t,patch,{updatedAt:Date.now()});
    if(event&&!publicEvent(event))return;
    const summaryEvent=typeof event?.thinkingSummaryDelta==='string';
    if(summaryEvent){
      if(t.kind!=='ask'||!t.input.extension)return;
      const delta=event.thinkingSummaryDelta;
      if(!delta)return;
      t.timings.firstPublicThinkingMs??=Math.round(performance.now()-t.monotonicStart);
      t.timings.publicThinkingEvents=(t.timings.publicThinkingEvents||0)+1;
      t.thinkingSummary=(t.thinkingSummary||'')+delta;
      event={thinkingSummaryDelta:delta};
    }
    const textEvent=event?.delta||typeof event?.replaceText==='string'||summaryEvent;
    if(typeof event?.replaceText==='string') {
      t.text=event.replaceText;
    } else if(event?.delta) {
      t.text+=event.delta;
      t.timings.firstDeltaMs ??= Math.round(performance.now()-t.monotonicStart);
    } else if(event&&!summaryEvent) {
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
    const queuedAt=t.status==='queued'?t.monotonicQueueStart:undefined;
    t.startedAt=Date.now();t.status='running';t.error=null;delete t.completedAt;delete t.thinkingSummary;
    Object.defineProperty(t,'monotonicStart',{value:performance.now(),configurable:true});
    t.timings={...(t.meta.preparationMs!==undefined?{preparationMs:t.meta.preparationMs}:{}),queueMs:queuedAt===undefined?0:Math.round(t.monotonicStart-queuedAt)};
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
          t.result=withoutReasoning(result);t.status='completed';
          ctx.emit({done:true,...t.result});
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
        clearTimeout(live.timer);
        t.completedAt=Date.now();
        t.timings.totalMs=Math.round(performance.now()-t.monotonicStart);
        this.flush(t);
        this.live.delete(t.id);
        const parent=t.input.parentId?this.tasks.get(t.input.parentId):t;
        if(parent?.kind==='ask'&&!this.live.has(parent.id)&&
          ![...this.live.keys()].some(id=>this.tasks.get(id)?.input.parentId===parent.id)){
          if(parent.monotonicStart!==undefined){
            parent.timings.allWorkMs=Math.round(performance.now()-parent.monotonicStart);
            parent.timings.allWorkCompletedAt=Date.now();
          }
          this.flush(parent);
        }
      }
    })();
  }
  async stream(t,res) {
    res.writeHead(200,{'Content-Type':'application/x-ndjson; charset=utf-8','Cache-Control':'no-store'});res.flushHeaders();
    const send=o=>{if(!res.destroyed&&!res.writableEnded)res.write(JSON.stringify(o)+'\n');};
    send({taskId:t.id,requestId:t.meta.requestId,id:t.meta.discussionId,sources:t.meta.qa?.sources});
    if(t.text)send({replaceText:t.text});
    if(t.thinkingSummary)send({thinkingSummaryDelta:t.thinkingSummary});
    for(const e of t.events||[])if(!e.done&&!e.error&&publicEvent(e))send(withoutReasoning(e));
    const l=this.live.get(t.id);
    if(l){l.listeners.add(send);res.on('close',()=>l.listeners.delete(send));await l.done;l.listeners.delete(send);}
    else if(t.status==='completed')send({done:true,...withoutReasoning(t.result)});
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

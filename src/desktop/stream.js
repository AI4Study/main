/* Streams side answers; callers decide which attachments are in scope. */
window.VibeStream = {
  preview(text) {
    const out=[];const re=/"t"\s*:\s*"text"\s*,\s*"md"\s*:\s*"((?:\\.|[^"\\])*)(?:"|$)/g;
    for(const m of text.matchAll(re)){
      let raw=m[1];if(/(?<!\\)(?:\\\\)*\\$/.test(raw))raw=raw.slice(0,-1);
      try{out.push(JSON.parse('"'+raw+'"'));}catch{/* incomplete Unicode escape: wait for the next chunk */}
    }
    return out.join('\n\n');
  },
  async quick(body,{signal,onProgress=()=>{},resumeTask=''}={}) {
    await window.FileUI?.ready;
    let taskId=resumeTask;
    const cancel=()=>{if(taskId)fetch('/api/tasks/'+taskId+'/cancel',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'}).catch(()=>{});};
    signal?.addEventListener('abort',cancel,{once:true});
    let text='',result,status='',reasoning={text:''},audit=null;
    const publish=()=>onProgress({text:this.preview(text),status,taskId,reasoning,audit});
    try{
      const response=resumeTask?await fetch('/api/tasks/'+encodeURIComponent(resumeTask)+'/stream',{signal}):await fetch('/api/quicklearn',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...body,files:body.files??window.FileUI?.selection()??[],stream:true}),signal});
      if(!response.ok){const j=await response.json().catch(()=>({}));throw Error(j.message||'没有开始讲解');}
      const reader=response.body.getReader(),decoder=new TextDecoder();let buffer='';
      const line=raw=>{if(!raw.trim())return;const event=JSON.parse(raw);if(event.taskId){taskId=event.taskId;if(signal?.aborted)cancel();}if(event.error)throw Error(event.message||'讲解中断');
        if(event.delta){text+=event.delta;publish();}
        if(typeof event.replaceText==='string'){text=event.replaceText;publish();}
        if(event.reasoning?.answer){reasoning={...event.reasoning.answer};publish();}
        if(event.reasoningDelta){reasoning={text:(reasoning.text+event.reasoningDelta).slice(0,30000),kind:event.reasoningKind||'reasoning'};publish();}
        if(event.audit){audit=event.audit;publish();}
        if(event.status){status=event.status;publish();}
        if(event.done)result=event;};
      try{while(true){const {done,value}=await reader.read();buffer+=decoder.decode(value,{stream:!done});let at;while((at=buffer.indexOf('\n'))>=0){line(buffer.slice(0,at));buffer=buffer.slice(at+1);}if(done){line(buffer);break;}}}
      finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
      if(!result)throw Error('连接提前结束，请重试；已完成的追问仍保留');
      return result;
    }finally{signal?.removeEventListener('abort',cancel);}
  }
};

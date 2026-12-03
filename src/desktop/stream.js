/* Shared by the quick window and discussion sidebar. Never renders raw model HTML. */
window.VibeStream = {
  preview(text) {
    const out=[];const re=/"t"\s*:\s*"text"\s*,\s*"md"\s*:\s*"((?:\\.|[^"\\])*)(?:"|$)/g;
    for(const m of text.matchAll(re)){
      let raw=m[1];if(/(?<!\\)(?:\\\\)*\\$/.test(raw))raw=raw.slice(0,-1);
      try{out.push(JSON.parse('"'+raw+'"'));}catch{/* incomplete Unicode escape: wait for the next chunk */}
    }
    return out.join('\n\n');
  },
  async quick(body,{signal,onProgress=()=>{},onTask=()=>{},resumeTask=''}={}) {
    await window.FileUI?.ready;
    const started=Date.now();let taskId=resumeTask;
    const cancel=()=>{if(taskId)fetch('/api/tasks/'+taskId+'/cancel',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'}).catch(()=>{});};
    signal?.addEventListener('abort',cancel,{once:true});
    let text='',status='正在发送问题',firstTextMs=null,result;
    const publish=()=>onProgress({text:this.preview(text),status,elapsedMs:Date.now()-started,firstTextMs});
    const timer=setInterval(publish,500);publish();
    try{
      const response=resumeTask?await fetch('/api/tasks/'+encodeURIComponent(resumeTask)+'/stream',{signal}):await fetch('/api/quicklearn',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...body,files:window.FileUI?.selection()||[],stream:true}),signal});
      if(!response.ok){const j=await response.json().catch(()=>({}));throw Error(j.message||'没有开始讲解');}
      const reader=response.body.getReader(),decoder=new TextDecoder();let buffer='';
      const line=raw=>{if(!raw.trim())return;const event=JSON.parse(raw);if(event.taskId){taskId=event.taskId;onTask(taskId);if(signal?.aborted)cancel();}if(event.error)throw Error(event.message||'讲解中断');if(event.status)status=event.status;
        if(event.delta){text+=event.delta;if(firstTextMs===null&&this.preview(text))firstTextMs=Date.now()-started;}
        if(event.done)result=event;publish();};
      try{while(true){const {done,value}=await reader.read();buffer+=decoder.decode(value,{stream:!done});let at;while((at=buffer.indexOf('\n'))>=0){line(buffer.slice(0,at));buffer=buffer.slice(at+1);}if(done){line(buffer);break;}}}
      finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
      if(!result)throw Error('连接提前结束，请重试；已完成的追问仍保留');
      return {...result,firstTextMs,elapsedMs:Date.now()-started};
    }finally{clearInterval(timer);signal?.removeEventListener('abort',cancel);}
  }
};

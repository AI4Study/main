(() => {
  if(document.getElementById('background-tasks'))return;
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const style=document.createElement('style');
  style.textContent=`#background-tasks{position:fixed;right:18px;top:12px;z-index:120;width:max-content;max-width:90vw;font:13px/1.6 system-ui;color:var(--ink,#222);background:var(--sheet,#fff);border:1px solid var(--rule,#ddd);border-radius:12px;box-shadow:0 8px 28px #0002}#background-tasks summary{cursor:pointer;padding:9px 14px}#task-list{max-height:65vh;overflow:auto;padding:0 14px 10px}#task-list article{padding:12px 0;border-top:1px solid var(--rule,#ddd)}#task-list p{margin:3px 0;overflow-wrap:anywhere}#task-list a,#task-list button{color:var(--accent,#6658b8);margin-right:12px}#task-list button{cursor:pointer;border:1px solid var(--rule,#ddd);border-radius:6px;padding:3px 9px;background:transparent;font:inherit}#task-list .task-error{color:var(--r-contrast,#b33)}#task-list .task-result{max-height:200px;overflow:auto;white-space:pre-wrap}`;
  style.textContent+=`#background-tasks.task-docked{position:relative;inset:auto;width:auto;max-width:100%;margin:8px;box-shadow:none}#background-tasks.task-docked #task-list{position:fixed;right:18px;top:72px;width:min(350px,85vw);box-sizing:border-box;z-index:140;padding:12px 16px;background:var(--sheet,#fff);border:1px solid var(--rule,#ddd);border-radius:12px;box-shadow:0 8px 28px #0002}`;
  document.head.append(style);
  const box=document.createElement('details');box.id='background-tasks';box.innerHTML='<summary>后台任务</summary><div id="task-list"></div>';const host=document.querySelector('#app-side,.sidebar,.topbar,.quick-body > .row');if(host){box.classList.add('task-docked');host.append(box);}else document.body.append(box);
  let data=[],busy=false,signature='';
  const labels={queued:'等待开始',running:'生成中',completed:'已完成',failed:'未完成',cancelled:'已停止',interrupted:'已保存，等待继续'};
  async function refresh(){
    if(busy)return;busy=true;
    try{
      const r=await fetch('/api/tasks',{cache:'no-store'});if(!r.ok)return;const j=await r.json();data=j.tasks||[];
      const count=data.filter(t=>t.status==='running').length;
      box.querySelector('summary').textContent='后台任务'+(count?' · '+count+' 项生成中':'');
      const next=JSON.stringify(data)+(count?Math.floor(Date.now()/1000):'');if(signature===next)return;signature=next;
      const show=data.filter(t=>t.status!=='completed'||Date.now()-t.updatedAt<86400000).slice(0,12);
      box.querySelector('#task-list').innerHTML=show.length?show.map(t=>{
        const diagramTime=t.timings?.firstDiagramMs;
        const time=t.timings?.firstReadableMs;
        const result=t.result?.blocks?.map(b=>b.md||b.alt||'').filter(Boolean).join('\n\n');
        return '<article><p><b>'+esc(t.meta.title)+'</b></p><p>'+esc(labels[t.status]||t.status)+(t.status==='running'?' · '+esc(t.progress||'等待响应')+' · 已用 '+Math.floor((Date.now()-t.startedAt)/1000)+' 秒':'')+'</p>'+
          (t.error?'<p class="task-error">'+esc(t.error.message)+'</p>':'')+
          (time!=null?'<p>首段可读内容 '+(time/1000).toFixed(1)+' 秒'+(t.timings.totalMs!=null?' · 总用时 '+(t.timings.totalMs/1000).toFixed(1)+' 秒':'')+'</p>':'')+
          (diagramTime!=null?'<p>可用图解 '+(diagramTime/1000).toFixed(1)+' 秒</p>':'')+
          '<a href="'+esc(t.meta.url)+'">'+(t.status==='running'?'查看进度':'打开记录')+'</a>'+
          (t.status==='running'?'<button data-task-action="cancel" data-task="'+t.id+'">停止</button>':t.status!=='completed'?'<button data-task-action="resume" data-task="'+t.id+'">'+(t.kind==='discuss'?'继续未完成阶段':'重新生成')+'</button>':'')+
          (result?'<details><summary>查看已生成内容</summary><div class="task-result">'+esc(result)+'</div></details>':'')+'</article>';
      }).join(''):'<p>生成时可以返回工作台或关闭窗口。请从菜单选择“退出”来结束应用。</p>';
    }catch{}finally{busy=false;}
  }
  box.addEventListener('click',async e=>{
    const b=e.target.closest('[data-task-action]');if(!b)return;b.disabled=true;
    try{
      const r=await fetch('/api/tasks/'+b.dataset.task+'/'+b.dataset.taskAction,{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});const t=await r.json();
      if(!r.ok)throw Error(t.message||'无法更新任务');
      if(b.dataset.taskAction==='resume'){location.href=t.meta.url;return;}
      signature='';await refresh();
    }catch(e){b.textContent=e.message;b.disabled=false;}
  });
  refresh();setInterval(()=>{if(document.visibilityState!=='hidden')refresh();},1500);
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')refresh();});
})();

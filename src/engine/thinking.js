(() => {
  const timestamp = started => Number(started) || Date.now();
  function label(started, now = Date.now(), phase = '', mode = '') {
    const elapsed = Math.max(0,now-timestamp(started));
    return (phase || '正在等待模型响应') + ' · 已等待 ' + Math.floor(elapsed/1000) + ' 秒';
  }
  function draw(element, now = Date.now()) {
    const value = label(element.dataset.thinking,now,element.dataset.thinkingPhase,element.dataset.thinkingMode);
    if (element.textContent !== value) element.textContent = value;
  }
  function start(element, started, phase, mode) {
    if (!element) return;
    element.dataset.thinking = String(timestamp(started || element.dataset.thinking));
    if(phase!==undefined)element.dataset.thinkingPhase=String(phase);
    if(mode!==undefined)element.dataset.thinkingMode=mode;
    draw(element);
  }
  function stop(element, message) {
    if (!element) return;
    if (element.hasAttribute('data-thinking')) {
      delete element.dataset.thinking;
      delete element.dataset.thinkingPhase;
      delete element.dataset.thinkingMode;
      if (message === undefined) element.textContent = '';
    }
    if (message !== undefined) element.textContent = message;
  }
  function markup(started, phase = '', mode = '') {
    const clock = timestamp(started);
    const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    return '<span data-thinking="'+clock+'" data-thinking-phase="'+esc(phase)+'" data-thinking-mode="'+esc(mode)+'" role="status">'+esc(label(clock,Date.now(),phase,mode))+'</span>';
  }
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function auditLabel(audit){
    return {checked:'关键数值已复算',corrected:'数值已修正并复算','corrected-review':'数值已修正，仍有待核查项','needs-review':'有数值待核查',unavailable:'数值复核未完成',unverified:'数值尚未核实'}[audit?.status]||'';
  }
  function auditHTML(audit){
    const label=auditLabel(audit);if(!label)return '';
    const failed=(audit.checks||[]).filter(c=>!c.ok);
    const note=failed.length?'发现 '+failed.length+' 项计算不一致，请核对对应结论。':audit.status==='checked'||audit.status==='corrected'?'已用本机计算器复算本轮提取的关键数值。':'本轮仍有需要核对的内容。';
    return '<div class="reasoning-review" role="note"><p>'+esc(label)+'。'+esc(note)+'</p>'+(audit.message?'<p>'+esc(audit.message)+'</p>':'')+'</div>';
  }
  function reasoningHTML(item,audit,state){
    if(!item?.text&&!auditLabel(audit)&&!state)return '';
    const progress=state?markup(state.started,state.phase,'learning'):esc(auditLabel(audit));
    return '<details class="model-reasoning"><summary><span class="thinking-name">思考概要</span><span class="thinking-progress">'+progress+'</span></summary><p class="reasoning-source"'+(!item?.text?' hidden':'')+'>'+(item?.kind==='summary'?'以下为模型接口返回的思考摘要。':'以下为模型接口返回的思考内容。')+'</p><pre'+(!item?.text?' hidden':'')+'>'+esc(item?.text||'')+'</pre><div class="reasoning-review-host">'+auditHTML(audit)+'</div></details>';
  }
  function followReasoning(details){
    const pre=details?.querySelector('pre');if(pre)pre.scrollTop=pre.scrollHeight;
  }
  function updateReasoningText(details,item){
    const pre=details?.querySelector('pre');if(!pre)return;
    pre.hidden=!item?.text;
    if(pre.textContent!==(item?.text||''))pre.textContent=item?.text||'';
    const source=details.querySelector('.reasoning-source');
    if(source){source.hidden=!item?.text;source.textContent=item?.kind==='summary'?'以下为模型接口返回的思考摘要。':'以下为模型接口返回的思考内容。';}
    followReasoning(details);
  }
  function update(host,item,audit,state){
    if(!host)return;
    let details=host.querySelector('.model-reasoning');
    if(!details){host.insertAdjacentHTML('beforeend',reasoningHTML(item,audit,state));details=host.querySelector('.model-reasoning');}
    if(!details)return;
    updateReasoningText(details,item);
    const progress=details.querySelector('.thinking-progress');
    if(state){
      let clock=progress.querySelector('[data-thinking]');
      if(!clock){progress.innerHTML=markup(state.started,state.phase,'learning');clock=progress.querySelector('[data-thinking]');}
      start(clock,state.started,state.phase,'learning');
    }else progress.textContent=auditLabel(audit);
    details.querySelector('.reasoning-review-host').innerHTML=auditHTML(audit);
  }
  window.ThinkingStatus = {start,stop,markup,reasoningHTML,auditHTML,update,updateReasoningText,followReasoning};
  if(typeof document!=='undefined')document.addEventListener?.('toggle',event=>{
    if(event.target.matches?.('.model-reasoning')&&event.target.open)followReasoning(event.target);
  },true);
  setInterval(() => {
    if (document.hidden) return;
    const now = Date.now();
    document.querySelectorAll('[data-thinking]').forEach(element => draw(element,now));
  },200);
})();

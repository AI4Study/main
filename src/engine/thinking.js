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
  function reasoningHTML(item) {
    if (!item?.text) return '';
    const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    return '<details class="model-reasoning"><summary>'+(item.kind==='summary'?'展开思考摘要（接口返回）':'展开思考（接口返回）')+'</summary><pre>'+esc(item.text)+'</pre></details>';
  }
  function auditHTML(audit){
    if(!audit||audit.status==='not-applicable')return '';
    const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    const labels={checked:'已复算所列数值',corrected:'已修正并复算所列数值','corrected-review':'数值已修正，仍有待核查项','needs-review':'数值待核查',unavailable:'数值核验未完成',unverified:'尚无可复算的数值依据'};
    const checks=audit.checks||[],old=audit.originalChecks||[];
    const rows=items=>items.map(c=>'<li>'+esc(c.quote)+'<br><code>'+esc(c.expression)+'</code> = '+esc(c.computed)+' '+esc(c.unit)+'；回答写 '+esc(c.reported)+' '+(c.ok?'（在所示精度内一致）':'（不一致）')+'<br>'+esc(c.basis)+'</li>').join('');
    return '<details class="numerical-audit '+(['needs-review','corrected-review','unavailable','unverified'].includes(audit.status)?'audit-warning':'')+'"><summary>'+esc(labels[audit.status]||'数值核验记录')+' · '+checks.length+' 项</summary><p>使用当前模型独立提取算式，由本机计算器复算。仅覆盖下面列出的数值，不保证题设、公式或整篇回答都正确。</p>'+(audit.message?'<p>'+esc(audit.message)+'</p>':'')+'<ul>'+rows(checks)+'</ul>'+((audit.issues||[]).length?'<p>模型提出的其他疑点（仍需核对）：<br>'+audit.issues.map(esc).join('<br>')+'</p>':'')+(audit.uncovered?'<p>另有 '+esc(audit.uncovered)+' 项未获得可用的原句或算式。</p>':'')+(old.length?'<details><summary>查看修正前的数值记录</summary><ul>'+rows(old)+'</ul></details>':'')+(audit.repairReview?'<details><summary>修正稿未采用的复核记录</summary><ul>'+rows(audit.repairReview.checks||[])+'</ul><p>原错误算式是否完整覆盖：'+(audit.repairReview.covered?'是':'否')+'</p></details>':'')+'</details>';
  }
  window.ThinkingStatus = {start,stop,markup,reasoningHTML,auditHTML};
  setInterval(() => {
    if (document.hidden) return;
    const now = Date.now();
    document.querySelectorAll('[data-thinking]').forEach(element => draw(element,now));
  },200);
})();

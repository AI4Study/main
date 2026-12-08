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
  window.ThinkingStatus = {start,stop,markup,reasoningHTML};
  setInterval(() => {
    if (document.hidden) return;
    const now = Date.now();
    document.querySelectorAll('[data-thinking]').forEach(element => draw(element,now));
  },200);
})();

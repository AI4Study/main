(() => {
  const timestamp = started => Number(started) || Date.now();
  function label(started, now = Date.now(), phase = '') {
    const elapsed = Math.max(0,now-timestamp(started));
    return (phase || '正在等待模型响应') + ' · 已等待 ' + Math.floor(elapsed/1000) + ' 秒';
  }
  function draw(element, now = Date.now()) {
    const value = label(element.dataset.thinking,now,element.dataset.thinkingPhase);
    if (element.textContent !== value) element.textContent = value;
  }
  function start(element, started, phase) {
    if (!element) return;
    element.dataset.thinking = String(timestamp(started || element.dataset.thinking));
    if(phase!==undefined)element.dataset.thinkingPhase=String(phase);
    draw(element);
  }
  function stop(element, message) {
    if (!element) return;
    if (element.hasAttribute('data-thinking')) {
      delete element.dataset.thinking;
      delete element.dataset.thinkingPhase;
      if (message === undefined) element.textContent = '';
    }
    if (message !== undefined) element.textContent = message;
  }
  function markup(started, phase = '') {
    const clock = timestamp(started);
    const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    return '<span data-thinking="'+clock+'" data-thinking-phase="'+esc(phase)+'" role="status">'+esc(label(clock,Date.now(),phase))+'</span>';
  }
  window.ThinkingStatus = {start,stop,markup};
  setInterval(() => {
    if (document.hidden) return;
    const now = Date.now();
    document.querySelectorAll('[data-thinking]').forEach(element => draw(element,now));
  },200);
})();

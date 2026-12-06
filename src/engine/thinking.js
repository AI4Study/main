(() => {
  const learningPhrases=["正在检索相关材料","正在补充必要背景","正在核对关键信息","正在整理核心内容","正在梳理论述脉络","正在归纳主要关系","正在组织说明结构","正在安排内容层次","正在提炼关键要点","正在对应材料与观点","正在形成初步图示","正在生成可视化图例","正在生成配套图解","正在完善图示内容","正在统一术语表述","正在整合文字与图示","正在检查逻辑衔接","正在复核内容完整性","正在收敛当前说明","正在准备呈现结果"];
  const timestamp = started => Number(started) || Date.now();
  function label(started, now = Date.now(), phase = '', mode = '') {
    const elapsed = Math.max(0,now-timestamp(started));
    if(mode==='learning')return learningPhrases[Math.floor(elapsed/5000)%learningPhrases.length];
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
  window.ThinkingStatus = {start,stop,markup};
  setInterval(() => {
    if (document.hidden) return;
    const now = Date.now();
    document.querySelectorAll('[data-thinking]').forEach(element => draw(element,now));
  },200);
})();

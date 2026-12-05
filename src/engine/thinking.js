(() => {
  const phases = [
    '正在检索相关材料',
    '正在补充必要背景',
    '正在整理核心内容',
    '正在提炼关键要点',
    '正在归纳主要关系',
    '正在梳理论述脉络',
    '正在组织说明结构',
    '正在安排内容层次',
    '正在对应材料与观点',
    '正在形成初步图示',
    '正在生成可视化图例',
    '正在完善图示内容',
    '正在生成配套图解',
    '正在整合文字与图示',
    '正在统一术语表述',
    '正在检查逻辑衔接',
    '正在核对关键信息',
    '正在收敛当前说明',
    '正在复核内容完整性',
    '正在准备呈现结果',
  ];
  const step = 5000;
  const timestamp = started => Number(started) || Date.now();
  function label(started, now = Date.now()) {
    const elapsed = Math.max(0,now-timestamp(started));
    return phases[Math.floor(elapsed/step)%phases.length];
  }
  function draw(element, now = Date.now()) {
    const value = label(element.dataset.thinking,now);
    if (element.textContent !== value) element.textContent = value;
  }
  function start(element, started) {
    if (!element) return;
    element.dataset.thinking = String(timestamp(started || element.dataset.thinking));
    draw(element);
  }
  function stop(element, message) {
    if (!element) return;
    if (element.hasAttribute('data-thinking')) {
      delete element.dataset.thinking;
      if (message === undefined) element.textContent = '';
    }
    if (message !== undefined) element.textContent = message;
  }
  function markup(started) {
    const clock = timestamp(started);
    return '<span data-thinking="'+clock+'" role="status">'+label(clock)+'</span>';
  }
  window.ThinkingStatus = {start,stop,markup};
  setInterval(() => {
    if (document.hidden) return;
    const now = Date.now();
    document.querySelectorAll('[data-thinking]').forEach(element => draw(element,now));
  },200);
})();

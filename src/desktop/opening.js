// Adapted from the supplied opening project; only its 2.4-second scene is used.
(() => {
  const params = new URLSearchParams(location.search);
  let resolveReady;
  const ready = new Promise(resolve => { resolveReady = resolve; });
  window.AppOpening = { ready };
  if (params.get('opening') !== '1') { resolveReady(); return; }
  params.delete('opening');
  history.replaceState(history.state, '', location.pathname + (params.size ? '?' + params : '') + location.hash);
  const root = document.documentElement;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  if (reduced.matches) { resolveReady(); return; }
  root.classList.add('opening-pending');
  let finished = false, frameId = 0, overlay, appShell, previousInert, previousOpacity, previousFocus;
  let sceneSvg, introLogo, brandLockup, backdrop, metrics;
  const nodes = {};
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const DURATION = 6.5;
  const clamp01 = value => Math.max(0, Math.min(1, value));
  const mix = (a,b,p) => a + (b-a)*p;
  const smooth = (start,end,value) => { const p=clamp01((value-start)/(end-start)); return p*p*(3-2*p); };
  const finish = () => {
    if (finished) return;
    finished = true;
    clearTimeout(deadline); cancelAnimationFrame(frameId);
    root.classList.remove('opening-pending');
    overlay?.remove();
    if (appShell) { appShell.inert = previousInert; appShell.style.opacity = previousOpacity; }
    document.removeEventListener('keydown', onKey, true);
    reduced.removeEventListener('change', onMotion);
    if (previousFocus?.isConnected) previousFocus.focus({preventScroll:true});
    resolveReady();
  };
  const onKey = event => { if (event.key === 'Escape') { event.preventDefault(); finish(); } };
  const onMotion = event => { if (event.matches) finish(); };
  const deadline = setTimeout(finish, 3200);
  document.addEventListener('keydown', onKey, true);
  reduced.addEventListener('change', onMotion);
function svgNode(name, attributes, text, parent) {
  const node = document.createElementNS(SVG_NS, name);
  Object.entries(attributes).forEach(([key, value]) => node.setAttribute(key, value));
  if (text !== undefined) node.textContent = text;
  if (parent) parent.appendChild(node);
  return node;
}

async function loadLogo() {
  const [logoResponse, questionResponse] = await Promise.all([
    fetch('/desktop-assets/brand/yiwen-logo-layered.svg'),
    fetch('/desktop-assets/brand/question-mark-handdrawn.svg'),
  ]);
  if (!logoResponse.ok) throw Error('无法读取分层 Logo');
  if (!questionResponse.ok) throw Error('无法读取手写问号');
  const [logoText, questionText] = await Promise.all([logoResponse.text(), questionResponse.text()]);
  introLogo.innerHTML = logoText;
  sceneSvg = introLogo.querySelector('svg');
  sceneSvg.id = 'opening-logo-svg';
  sceneSvg.setAttribute('aria-hidden', 'true');
  sceneSvg.style.color = '#5d9b33';

  const overlay = svgNode('g', { id: 'opening-overlays' }, undefined, sceneSvg);
  const questionSvg = document.importNode(
    new DOMParser().parseFromString(questionText, 'image/svg+xml').documentElement,
    true,
  );
  Object.entries({
    id: 'opening-question', x: 462, y: 420, width: 330, height: 330,
    color: 'var(--ink)', 'aria-hidden': 'true',
  }).forEach(([key, value]) => questionSvg.setAttribute(key, value));
  nodes.question = overlay.appendChild(questionSvg);
  nodes.questionStroke = questionSvg.querySelector('#question-stroke');
  nodes.questionDot = questionSvg.querySelector('#question-dot');
  nodes.seed = svgNode('circle', { cx: 400, cy: 985, r: 18, fill: '#5d9b33' }, undefined, overlay);
  nodes.branchLabel = svgNode('text', {
    x: 920, y: 805, 'text-anchor': 'middle', fill: 'var(--muted)',
    'font-family': 'Opening Xing, Xingkai SC, STXingkai, Kaiti SC, STKaiti, KaiTi, serif',
    'font-size': 60,
  }, '分枝', overlay);
  nodes.learningLabel = svgNode('text', {
    x: 355, y: 440, 'text-anchor': 'middle', fill: 'var(--muted)',
    'font-family': 'Opening Xing, Xingkai SC, STXingkai, Kaiti SC, STKaiti, KaiTi, serif',
    'font-size': 60,
  }, '延伸', overlay);
  nodes.reveal = Object.fromEntries([...sceneSvg.querySelectorAll('[data-reveal]')].map((node) => [node.dataset.reveal, node]));
  nodes.leaves = {
    top: sceneSvg.querySelector('#layer-leaf-top'),
    right: sceneSvg.querySelector('#layer-leaf-right'),
    bottom: sceneSvg.querySelector('#layer-leaf-bottom'),
  };
}

function setDash(name, progress) {
  nodes.reveal[name].setAttribute('stroke-dashoffset', String(1 - clamp01(progress)));
}

function growLeaf(node, progress, x, y) {
  const p = clamp01(progress);
  const scale = 0.04 + 0.96 * p;
  node.setAttribute('opacity', String(p));
  node.setAttribute('transform', `translate(${x} ${y}) scale(${scale}) translate(${-x} ${-y})`);
}

function computeMetrics() {
  introLogo.style.transform = 'none';
  const base = introLogo.getBoundingClientRect();
  const target = document.querySelector('.brand svg')?.getBoundingClientRect();
  const found = target && target.width > 0 && target.height > 0;
  metrics = {
    dx: found ? target.left + target.width/2 - (base.left + base.width/2) : 0,
    dy: found ? target.top + target.height/2 - (base.top + base.height/2) : 0,
    scale: found ? target.width/base.width : .1,
    found,
  };
}
function sample(sceneTime) {
  if (!sceneSvg) return;
  const t = Math.max(0, Math.min(DURATION, sceneTime));
  if (!metrics || t > 5.6 && !metrics.found) computeMetrics();

  const questionStrokeWrite = smooth(0.02, 0.5, t);
  const questionDotWrite = smooth(0.44, 0.62, t);
  const questionTravel = smooth(0.76, 1.34, t);
  nodes.questionStroke.setAttribute('stroke-dashoffset', String(1 - questionStrokeWrite));
  nodes.questionDot.setAttribute('stroke-dashoffset', String(1 - questionDotWrite));
  nodes.question.setAttribute('opacity', String(1 - smooth(1.04, 1.34, t)));
  const questionScale = 1 - 0.88 * questionTravel;
  nodes.question.setAttribute('transform', `translate(${-227 * questionTravel} ${410 * questionTravel}) translate(627 560) scale(${questionScale}) rotate(${-9 * questionTravel}) translate(-627 -560)`);
  nodes.seed.setAttribute('opacity', String(smooth(0.88, 1.18, t) * (1 - smooth(1.78, 2.08, t))));
  nodes.seed.setAttribute('r', String(12 + 10 * smooth(0.88, 1.45, t)));

  setDash('stem', smooth(1.02, 2.86, t));
  setDash('branch', smooth(1.82, 3.38, t));
  setDash('twig', smooth(2.02, 3.44, t));
  growLeaf(nodes.leaves.top, smooth(1.9, 2.96, t), 580, 585);
  growLeaf(nodes.leaves.right, smooth(2.32, 3.44, t), 690, 680);
  growLeaf(nodes.leaves.bottom, smooth(2.58, 3.58, t), 550, 750);
  setDash('upper', smooth(3.5, 4.66, t));
  setDash('lower', smooth(3.82, 4.96, t));

  const labelOpacity = smooth(2.12, 2.48, t) * (1 - smooth(3.52, 3.94, t));
  nodes.branchLabel.setAttribute('opacity', String(labelOpacity));
  nodes.learningLabel.setAttribute('opacity', String(labelOpacity * 0.9));

  const brandOpacity = smooth(4.78, 5.18, t) * (1 - smooth(5.7, 5.96, t));
  brandLockup.style.opacity = String(brandOpacity);
  brandLockup.style.transform = `translateY(${12 * (1 - smooth(4.78, 5.22, t))}px)`;

  const enterApp = smooth(5.82, 6.48, t);
  const assembledScale = 1 - 0.16 * smooth(4.64, 5.14, t);
  const logoScale = mix(assembledScale, metrics.scale, enterApp);
  introLogo.style.transform = `translate(${metrics.dx * enterApp}px, ${metrics.dy * enterApp}px) scale(${logoScale})`;
  appShell.style.opacity = String(enterApp);
  backdrop.style.opacity = String(1-enterApp);
  introLogo.style.opacity = String(1-smooth(6.22,6.5,t));
}
function toSceneTime(value) {
  const segments = [
    [0, 0.35, 0, 0.8],
    [0.35, 1.25, 0.8, 3.6],
    [1.25, 1.65, 3.6, 5.0],
    [1.65, 2.4, 5.0, DURATION],
  ];
  const segment = segments.find(([, end]) => value <= end) || segments.at(-1);
  const [start, end, sceneStart, sceneEnd] = segment;
  return mix(sceneStart, sceneEnd, clamp01((value - start) / (end - start)));
}

async function boot() {
  if (finished) return;
  if (getComputedStyle(root).getPropertyValue('--opening-css-ready').trim() !== '1') { finish(); return; }
  appShell = document.querySelector('.layout');
  if (!appShell) { finish(); return; }
  previousInert = appShell.inert;
  previousOpacity = appShell.style.opacity;
  previousFocus = document.activeElement;
  appShell.inert = true;
  appShell.style.opacity = '0';
  overlay = document.createElement('div');
  overlay.className = 'opening-overlay';
  overlay.tabIndex = -1;
  overlay.setAttribute('aria-label','一问生枝，正在进入工作台；按 Esc 可跳过');
  overlay.innerHTML = '<div class="opening-backdrop"></div><div class="opening-logo" aria-hidden="true"></div><div class="opening-lockup" aria-hidden="true"><h1>一问生枝</h1><p>让每一问，都生长出新的理解。</p></div>';
  document.body.append(overlay);
  introLogo = overlay.querySelector('.opening-logo');
  brandLockup = overlay.querySelector('.opening-lockup');
  backdrop = overlay.querySelector('.opening-backdrop');
  overlay.focus({preventScroll:true});
  try {
    await Promise.all([loadLogo(),document.fonts.load('48px "Opening Xing"','一问生枝')]);
    if (finished) return;
    sample(0);
    overlay.dataset.ready = 'true';
    root.classList.remove('opening-pending');
    let start;
    const frame = now => {
      if (finished) return;
      start ??= now;
      const elapsed = (now-start)/1000;
      sample(toSceneTime(Math.min(2.4,elapsed)));
      if (elapsed >= 2.4) finish();
      else frameId = requestAnimationFrame(frame);
    };
    frameId = requestAnimationFrame(frame);
  } catch { finish(); }
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded',boot,{once:true});
else boot();
})();

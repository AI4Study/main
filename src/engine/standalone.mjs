// 能带走的独立学习页：把一组问答块打包成一个 HTML 文件，双击就能翻图，不联网、不用本机服务。
// 文字用 marked 转、图用 DOMPurify 清（和页面里同一套规矩），两个库都内联进文件。
import fs from 'node:fs';
import path from 'node:path';
import { HERE, embed, escapeHtml } from './render.mjs';
import {sanitizeSVG} from '../core/svg.mjs';

const read = (name) => fs.readFileSync(path.join(HERE, 'vendor', name), 'utf8');
let offlineMath;
function mathAssets() {
  if (!offlineMath) {
    const fonts = read('katex/katex.min.css').replace(/url\(fonts\/([\w-]+\.woff2)\) format\("woff2"\)(?:,url\([^)]*\) format\("[^"]*"\))*/g, (_, file) => {
      const data = fs.readFileSync(path.join(HERE, 'vendor/katex/fonts', file)).toString('base64');
      return 'url(data:font/woff2;base64,' + data + ') format("woff2")';
    });
    offlineMath = { fonts, script: read('katex/katex.min.js') + '\n' + fs.readFileSync(path.join(HERE, 'math.js'), 'utf8') };
  }
  return offlineMath;
}

// 导出的 SVG 先去一遍最危险的东西。页面和独立文件里还有 DOMPurify 再清一遍；
// Markdown 包里的 .svg 是单独的文件，只能在这里挡
export const stripUnsafeSVG = sanitizeSVG;

const STYLE = `
:root{color-scheme:light dark;--paper:#F2F4F7;--sheet:#FFF;--ink:#16202B;--ink-2:#465363;--ink-3:#7A8491;--rule:#DCE1E7;--accent:#2E44C6;--accent-ink:#FFF;--accent-soft:#E8EBFB;--marker:#FFE07A;--marker-ink:#352A00;--sel:rgba(46,68,198,.18);--warn:#B4590A;--ok:#1C7A51;--ok-soft:#DDF1E6;--r-contains:#2E44C6;--r-isa:#6B4FBB;--r-needs:#0F7B8A;--r-causes:#B4590A;--r-contrast:#B3261E;--r-extends:#1C7A51;--r-example:#7A8491;--code-bg:#EDF0F4;--shadow:0 1px 2px rgba(22,32,43,.05),0 8px 28px rgba(22,32,43,.07);--f-display:"Noto Serif SC","Songti SC","STSong",serif;--f-body:-apple-system,BlinkMacSystemFont,"PingFang SC","Hiragino Sans GB","Microsoft YaHei","Noto Sans SC",sans-serif;--f-mono:"JetBrains Mono",ui-monospace,"SF Mono",Menlo,Consolas,monospace}
@media (prefers-color-scheme:dark){:root{--paper:#0F141A;--sheet:#161C24;--ink:#E3E8EE;--ink-2:#A8B2BE;--ink-3:#737E8A;--rule:#27303B;--accent:#8D9CFF;--accent-ink:#0F141A;--accent-soft:#222A4D;--marker:#D8B43F;--marker-ink:#171200;--sel:rgba(141,156,255,.32);--warn:#F0A35E;--ok:#5BC693;--ok-soft:#163126;--r-contains:#8D9CFF;--r-isa:#B9A4F5;--r-needs:#5CC3D1;--r-causes:#F0A35E;--r-contrast:#F2867C;--r-extends:#5BC693;--r-example:#9AA4B0;--code-bg:#1C242E;--shadow:0 8px 28px rgba(0,0,0,.35)}}
html,body{margin:0;min-height:100%}
*,*::before,*::after{box-sizing:border-box}
body{background:var(--paper);color:var(--ink);font:15px/1.7 var(--f-body);-webkit-font-smoothing:antialiased}
a{color:var(--accent)}
.wrap{max-width:820px;margin:0 auto;padding:56px 24px 96px}
header.top h1{margin:0 0 8px;font:600 30px/1.3 var(--f-display);letter-spacing:.01em}
header.top p{margin:0;color:var(--ink-2);font-size:15.5px}
header.top .meta{margin-top:10px;color:var(--ink-3);font-size:12.5px}
nav.toc{margin:28px 0 8px;padding:14px 16px;border:1px solid var(--rule);border-radius:14px;background:var(--sheet);box-shadow:var(--shadow)}
nav.toc b{display:block;margin-bottom:8px;font-size:13px;color:var(--ink-3);font-weight:500}
nav.toc a{display:block;padding:3px 0;color:var(--ink-2);font-size:14px;text-decoration:none}
nav.toc a:hover{color:var(--ink)}
section.page{margin-top:34px;padding-top:6px}
section.page>h2{font:600 20px/1.4 var(--f-display);margin:0 0 4px;scroll-margin-top:20px}
.qa{margin:26px 0 34px}
.q{font-weight:600;font-size:15.5px;margin:0 0 10px}
.md p{margin:0 0 .6em}
.md>:last-child{margin-bottom:0}
.md ul,.md ol{margin:0 0 .6em;padding-left:1.3em}
.md code{font-family:var(--f-mono);font-size:.86em;background:var(--code-bg);padding:.1em .35em;border-radius:4px}
.md :not(pre)>code{overflow-wrap:anywhere}
.md pre{background:var(--code-bg);padding:10px 12px;border-radius:8px;overflow-x:auto;font:14px/1.6 var(--f-mono)}
.md pre code{background:none;padding:0}
.md strong{font-weight:650}
.md h1,.md h2,.md h3,.md h4{font-size:1.05em;margin:.9em 0 .3em}
.md table{border-collapse:collapse;display:block;overflow-x:auto}
.md td,.md th{border:1px solid var(--rule);padding:4px 8px}
.md blockquote{margin:.6em 0;padding:.2em 0 .2em 14px;border-left:3px solid var(--rule);color:var(--ink-2)}
.a-text{margin:0 0 12px}
figure.view-fig{margin:16px 0 20px}
figure.view-fig figcaption{font-size:13px;color:var(--ink-3);margin-bottom:8px}
.dw{background:var(--sheet);border:1px solid var(--rule);border-radius:14px;padding:16px 18px;box-shadow:var(--shadow);overflow-x:auto}
.dw svg{display:block;width:100%;height:auto;max-width:100%;fill:var(--ink);font-family:var(--f-body);font-size:14px;overflow:visible}
.st{display:grid;gap:10px}
.st-frame{grid-area:1/1;display:flex;flex-direction:column;gap:10px}
.st-frame:not(.on){visibility:hidden}
.st.layer .st-pic{grid-area:2/1}
.st.layer .st-frame{grid-area:1/1}
.st-pic{min-height:0}
.st-pic [data-step]{transition:opacity .24s}
[role="button"][data-visual-step]{cursor:pointer}
[role="button"][data-visual-step]:focus-visible{outline:2px solid var(--accent)}
.st-pic .st-off{opacity:0;visibility:hidden;transition:none}
.st.says .st-frame{display:none}
.st.says .st-pic{grid-area:1/1}
.st-pic [data-say]{transition:opacity .35s}
.st-pic .st-said{opacity:.5}
.st-cap{margin:0;color:var(--ink);font-size:15px}
.st-bar{display:flex;align-items:center;gap:10px;margin-top:4px}
.st-dots{display:flex;gap:6px;flex:1;justify-content:center}
.st-dot{width:9px;height:9px;padding:0;border:0;border-radius:50%;background:var(--rule);cursor:pointer}
.st-dot.on{background:var(--accent)}
button.btn{border:1px solid var(--rule);background:var(--sheet);color:var(--ink);padding:5px 12px;border-radius:8px;font:inherit;font-size:13px;cursor:pointer}
button.btn:disabled{opacity:.45;cursor:default}
.hint{color:var(--ink-3);font-size:12.5px;margin:6px 0 0}
footer{margin-top:56px;padding-top:18px;border-top:1px solid var(--rule);color:var(--ink-3);font-size:12.5px}
.only-narrow{display:none}.source-notes{font-size:13px;margin-top:18px;color:var(--ink-2)}.source-notes blockquote{white-space:pre-wrap}.source-notes section{padding:12px;border-left:3px solid var(--rule)}
.diagram-fallback,.provenance{padding:12px 16px;border:1px dashed var(--rule);border-radius:10px;color:var(--ink-2);margin:12px 0}.diagram-fallback{border-color:var(--warn)}.diagram-fallback p,.provenance p{margin:0 0 6px}.provenance blockquote{margin:8px 0;padding-left:12px;border-left:3px solid var(--rule)}[id]{scroll-margin-top:24px}nav.toc .depth-3{padding-left:18px}
`;

const SCRIPT = `
(() => {
  'use strict';
  let DATA = { title: '', groups: [] };
  try { DATA = JSON.parse(document.getElementById('doc-data').textContent); } catch {}
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const SVG_NS = 'http://www.w3.org/2000/svg';
  if (window.DOMPurify) {
    DOMPurify.addHook('uponSanitizeAttribute', (node, d) => {
      if (node.namespaceURI !== SVG_NS) return;
      const v = String(d.attrValue || '');
      if ((d.attrName === 'href' || d.attrName === 'xlink:href') && !v.startsWith('#')) d.keepAttr = false;
      else if (/url\\(\\s*['"]?(?!#)/i.test(v)) d.keepAttr = false;
    });
  }
  const md = (src) => {
    const text = String(src ?? '');
    if (window.marked && window.DOMPurify) {
      try { return StudyMath.markdown(text); } catch {}
    }
    return '<p>' + esc(text) + '</p>';
  };
  const draw = (v) => { const s = Diagram.svg(v.svg); return s ? '<div class="dw">' + s + '</div>' : Diagram.fallback(v); };
  const KINDS = { draw:'图', steps:'一步步的图', tree:'组成', web:'关系', flow:'流程', compare:'对比', cause:'因果', analogy:'类比', layers:'分层', instance:'实物', timeline:'历史', scale:'尺度', formula:'公式' };
  function steps(v) {
    const ss = Array.isArray(v.steps) ? v.steps.filter((x) => x && (x.md || x.say || x.svg)).slice(0, 16) : [];
    const layer = !!v.svg || !ss.some((x) => x && x.svg);
    if (!ss.length) return draw(v);
    const frames = ss.map((x, i) => '<div class="st-frame' + (i ? '' : ' on') + '">' + (x.md || x.say ? '<div class="md st-cap">' + md(x.md || x.say) + '</div>' : '') + (layer ? '' : draw(x)) + '</div>').join('');
    const dots = ss.map((_, i) => '<button type="button" class="st-dot' + (i ? '' : ' on') + '" data-go="' + i + '" aria-label="第 ' + (i + 1) + ' 步"></button>').join('');
    return '<div class="st' + (layer ? ' layer' : '') + '">' + frames + (layer ? '<div class="st-pic">' + draw(v) + '</div>' : '') +
      '<div class="st-bar"><button type="button" class="btn" data-move="-1" disabled>上一步</button><span class="st-dots">' + dots + '</span><button type="button" class="btn" data-move="1"' + (ss.length > 1 ? '' : ' disabled') + '>下一步</button></div></div>';
  }
  function view(b,index) {
    let inner = '';
    try {
      if (b.kind === 'draw') inner = draw(b);
      else if (b.kind === 'html') inner = InteractivePage.render(b);
      else if (b.kind === 'steps') inner = steps(b);
      else if (b.kind === 'chart') inner = Diagram.chart(b);
      else if (b.kind === 'photo') {inner=Diagram.photo(b);if(!inner)return '';}
      else if (b.kind === 'formula' && typeof b.tex === 'string') {
        inner = StudyMath.formula(b.tex, true, b.tex);
        if (Array.isArray(b.parts)) inner += '<dl>' + b.parts.map(part => '<dt>'+esc(part.sym)+'</dt><dd>'+esc(part.means)+'</dd>').join('') + '</dl>';
        if (b.read) inner += '<p>'+esc(b.read)+'</p>';
      } else inner = Diagram.fallback(b);
    } catch { inner = Diagram.fallback(b); }
    if(!inner || !inner.trim()) inner=Diagram.fallback(b);
    return '<figure class="view-fig" data-offline-block="'+(index+1)+'">' + (b.title ? '<figcaption>' + esc(b.title) + '</figcaption>' : '') + inner + '</figure>';
  }
  function block(b,index) {
    if (!b || typeof b !== 'object') return '';
    if (b.t === 'text') return '<div class="md a-text">' + md(b.md) + '</div>';
    if (b.t === 'view') return view(b,index);
    if (b.t === 'fold') return '<details><summary>'+esc(b.title)+'</summary><div class="md">'+md(b.md)+'</div></details>';
    if (b.t === 'saved') return '<p class="hint">存下的文件：' + esc(b.path) + (b.note ? '（' + esc(b.note) + '）' : '') + '，在原项目里。</p>';
    return '';
  }
  let idn = 0;
  function fix(root) {
    root.querySelectorAll('.dw svg').forEach((s) => {
      if (s.dataset.fixed) return;
      s.dataset.fixed = '1';
      s.removeAttribute('width'); s.removeAttribute('height');
      const pre = 's' + (++idn) + '-';
      const map = {};
      s.querySelectorAll('[id]').forEach((el) => { map[el.id] = pre + el.id; el.id = pre + el.id; });
      if (!Object.keys(map).length) return;
      const fixv = (v) => v.replace(/url\\(\\s*['"]?#([^'")\\s]+)['"]?\\s*\\)/g, (m, id) => (map[id] ? 'url(#' + map[id] + ')' : m)).replace(/^#(.+)$/, (m, id) => (map[id] ? '#' + map[id] : m));
      s.querySelectorAll('*').forEach((el) => { for (const a of [...el.attributes]) { const v = fixv(a.value); if (v !== a.value) el.setAttribute(a.name, v); } });
    });
  }
  function setStep(st, k) {
    const frames = st.querySelectorAll('.st-frame');
    k = Math.max(0, Math.min(frames.length - 1, k));
    frames.forEach((f, i) => f.classList.toggle('on', i === k));
    st.querySelectorAll('.st-dot').forEach((d, i) => d.classList.toggle('on', i === k));
    const prev = st.querySelector('[data-move="-1"]'), next = st.querySelector('[data-move="1"]');
    if (prev) prev.disabled = k === 0;
    if (next) next.disabled = k === frames.length - 1;
    st.querySelectorAll('.st-pic [data-step]').forEach((el) => {
      const m = /^\\s*(\\d+)\\s*(?:-\\s*(\\d+)\\s*)?$/.exec(el.getAttribute('data-step'));
      if (m) el.classList.toggle('st-off', k + 1 < +m[1] || (m[2] != null && k + 1 > +m[2]));
    });
    st.querySelectorAll('.st-pic [data-say]').forEach((el) => {
      const n = parseInt(el.getAttribute('data-say'), 10);
      if (!n) return;
      el.classList.toggle('st-off', k + 1 < n);
      el.classList.toggle('st-said', k + 1 > n);
    });
    Diagram.markStep(st,k);
    st.dataset.k = String(k);
  }
  document.addEventListener('click', (e) => {
    const source=e.target.closest('[data-offline-figure]');
    if(source){
      const origin=document.getElementById(source.hash.slice(1));
      const index=Number(source.dataset.offlineFigure);
      const figure=Number.isInteger(index)?origin?.querySelector('[data-offline-block="'+index+'"]'):null;
      if(figure){
        const player=figure.querySelector('.st'),step=Number(source.dataset.offlineStep);
        if(player&&Number.isInteger(step)&&step>0)setStep(player,step-1);
        e.preventDefault();figure.scrollIntoView({block:'center'});return;
      }
    }
    const visual=Diagram.stepTarget(e.target);
    if(visual){setStep(visual.player,visual.index);return;}
    const st = e.target.closest('.st');
    if (!st) return;
    const dot = e.target.closest('[data-go]');
    const mv = e.target.closest('[data-move]');
    if (dot) setStep(st, +dot.dataset.go);
    else if (mv) setStep(st, (+st.dataset.k || 0) + +mv.dataset.move);
  });
  document.addEventListener('keydown',e=>{
    if(e.key!=='Enter'&&e.key!==' ')return;
    const visual=Diagram.stepTarget(e.target);
    if(visual){e.preventDefault();setStep(visual.player,visual.index);}
  });
  function provenance(o){
    if(!o)return '';
    const anchor=o.figure?' data-offline-figure="'+esc(o.figure)+'" data-offline-step="'+esc(o.step||'')+'"':'';
    return '<aside class="provenance"><p>'+esc(o.label||'探索来源')+(o.source?' · <a href="#'+esc(o.source)+'"'+anchor+'>'+(o.figure?'查看原图':'回到原问答')+'</a>':'')+(o.figure?' · 图 '+o.figure:'')+(o.step?' · 第 '+o.step+' 步':'')+'</p>'+(o.quote?'<blockquote>'+esc(o.quote)+'</blockquote>':'')+(o.discussion?'<a href="#'+esc(o.discussion)+'">查看对应讨论记录</a>':'')+'</aside>';
  }
  const doc = document.getElementById('doc');
  doc.innerHTML = DATA.groups.map((g, gi) => '<section class="page" id="'+esc(g.id||'p'+gi)+'">' +
    (g.title ? '<h2>' + esc(g.title) + '</h2>' : '') +
    (g.items || []).map((it, ii) => '<div class="qa" data-qa="'+esc(it.id||'i'+gi+'-'+ii)+'" id="'+esc(it.id||'i'+gi+'-'+ii)+'">' + (it.q ? '<p class="q">' + esc(it.q) + '</p>' : '') + provenance(it.provenance) + (it.blocks || []).map(block).join('') + SourceUI.notes({...it,id:it.id||'i'+gi+'-'+ii,offline:true}) + '</div>').join('') +
    '</section>').join('');
  SourceUI.enhance(doc,DATA.groups.flatMap(g=>g.items||[]));
  fix(doc);
  Diagram.prepareSteps(doc);
  doc.querySelectorAll('.st').forEach((st) => setStep(st, 0));
  const toc = document.getElementById('toc');
  if(toc){
    const headings=[...doc.querySelectorAll('section.page > h2,.q,.md h1,.md h2,.md h3')];
    if(!headings.length)headings.push(...doc.querySelectorAll('.view-fig > figcaption'));
    const links=headings.map((el,i)=>{el.id='heading-'+i;return '<a class="depth-'+(el.tagName==='H3'?3:2)+'" href="#'+el.id+'">'+esc(el.textContent.trim().slice(0,100))+'</a>';});
    toc.innerHTML='<b>目录</b>'+links.join('');toc.hidden=!links.length;
  }
  try{const target=document.getElementById(decodeURIComponent(location.hash.slice(1)));if(target)target.scrollIntoView();}catch{}

})();
`;

export function standaloneHTML({ title, subtitle = '', groups = [], generatedAt = '' }) {
  const data = { title, groups };
  const math = mathAssets();
  const date = generatedAt || new Date().toLocaleDateString('zh-CN');
  return '<!DOCTYPE html>\n<html lang="zh-CN">\n<head>\n<meta charset="utf-8">\n' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">\n' +
    "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:; connect-src 'none'; frame-src 'self' about:; object-src 'none'; base-uri 'none'; form-action 'none'\">\n" +
    '<title>' + escapeHtml(title || '学习页') + '</title>\n<style>' + STYLE + math.fonts + fs.readFileSync(path.join(HERE,'workspace-theme.css'),'utf8') + '</style>\n</head>\n<body class="study-offline">\n<div class="wrap">\n' +
    '<header class="top"><h1>' + escapeHtml(title || '学习页') + '</h1>' +
    (subtitle ? '<p>' + escapeHtml(subtitle) + '</p>' : '') +
    '<p class="meta">' + escapeHtml(date) + ' · 由一问生枝生成，双击就能看，不用联网</p></header>\n' +
    '<nav class="toc" id="toc" hidden></nav>\n<div id="doc"></div>\n' +
    '<footer>图解和图表可离线操作。要继续提问，请回到一问生枝。</footer>\n</div>\n' +
    '<script id="doc-data" type="application/json">' + embed(data) + '</script>\n' +
    '<script>' + read('marked.min.js') + '</script>\n' +
    '<script>' + read('purify.min.js') + '</script>\n' +
    '<script>' + math.script + '</script>\n' +
    '<script>' + fs.readFileSync(path.join(HERE,'diagram.js'),'utf8') + '</script>\n' +
    '<script>' + fs.readFileSync(path.join(HERE,'interactive-page.js'),'utf8') + '</script>\n' +
    '<script>' + fs.readFileSync(path.join(HERE,'sources.js'),'utf8') + '</script>\n' +
    '<script>' + SCRIPT + '</script>\n</body>\n</html>\n';
}

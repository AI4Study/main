// Streaming preview of a single visual object the drawing model is still writing.
// Only completed fields and completed array elements are returned, so each preview is valid data.
import {spaceSvg} from './lesson-visuals.mjs';
const list = value => Array.isArray(value) ? value : [];
const label = (value, max) => typeof value === 'string' ? value.trim().replace(/\s+/g, ' ').slice(0, max) : '';
const closedSvg = value => typeof value === 'string' && /^<svg\b/i.test(value.trim()) && /<\/svg>\s*$/i.test(value.trim());

function skipSpace(text, at) {
  while (at < text.length && /\s/.test(text[at])) at++;
  return at;
}

function readString(text, at) {
  for (let i = at + 1, escaped = false; i < text.length; i++) {
    const char = text[i];
    if (escaped) { escaped = false; continue; }
    if (char === '\\') { escaped = true; continue; }
    if (char === '"') {
      const raw = text.slice(at, i + 1);
      try { return { type: 'string', value: JSON.parse(raw), end: i + 1, complete: true }; }
      catch { return { type: 'string', value: '', end: i + 1, complete: true }; }
    }
  }
  return { type: 'string', value: '', end: text.length, complete: false };
}

function parseValue(text, at, depth) {
  at = skipSpace(text, at);
  if (at >= text.length || depth > 32) return { type: 'incomplete', end: at, complete: false };
  const char = text[at];
  if (char === '"') return readString(text, at);
  if (char === '{') {
    const children = Object.create(null);
    const node = (end, complete) => ({
      type: 'object', children, end, complete,
      value: Object.fromEntries(Object.entries(children).filter(([, child]) => child.complete && 'value' in child).map(([key, child]) => [key, child.value])),
    });
    let i = skipSpace(text, at + 1);
    if (text[i] === '}') return node(i + 1, true);
    while (i < text.length) {
      i = skipSpace(text, i);
      if (text[i] === '}') return node(i + 1, true);
      if (text[i] !== '"') return node(i, false);
      const key = readString(text, i);
      if (!key.complete) return node(key.end, false);
      i = skipSpace(text, key.end);
      if (text[i] !== ':') return node(i, false);
      const child = parseValue(text, i + 1, depth + 1);
      children[key.value] = child;
      if (!child.complete) return node(child.end, false);
      i = skipSpace(text, child.end);
      if (text[i] === ',') { i++; continue; }
      if (text[i] === '}') return node(i + 1, true);
      return node(i, false);
    }
    return node(text.length, false);
  }
  if (char === '[') {
    const items = [];
    const node = (end, complete) => ({ type: 'array', items, value: items, end, complete });
    let i = skipSpace(text, at + 1);
    if (text[i] === ']') return node(i + 1, true);
    while (i < text.length) {
      i = skipSpace(text, i);
      if (text[i] === ']') return node(i + 1, true);
      const item = parseValue(text, i, depth + 1);
      if (item.complete) items.push(item.value);
      if (!item.complete) return node(item.end, false);
      i = skipSpace(text, item.end);
      if (text[i] === ',') { i++; continue; }
      if (text[i] === ']') return node(i + 1, true);
      return node(i, false);
    }
    return node(text.length, false);
  }
  const literal = /^(?:-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?|true|false|null)/.exec(text.slice(at));
  if (!literal) return { type: 'incomplete', end: at, complete: false };
  const end = at + literal[0].length;
  // A literal cut at the end of the stream may still grow (12 → 123).
  if (end >= text.length) return { type: 'incomplete', end: text.length, complete: false };
  try { return { type: 'primitive', value: JSON.parse(literal[0]), end, complete: true }; }
  catch { return { type: 'incomplete', end, complete: false }; }
}

// Returns a view object that learningVisualBlock can render, or null while nothing is drawable yet.
// request is the drawing request kind (drawing/interactive/animation) when known.
export function streamVisualPreview(source, request = '') {
  const text = String(source ?? '');
  const start = text.indexOf('{');
  if (start < 0) return null;
  const root = parseValue(text, start, 0);
  if (root.type !== 'object') return null;
  const has = key => !!root.children[key]?.complete;
  const read = key => root.children[key]?.value;
  const kind = read('kind');
  if (typeof kind !== 'string' || !kind) return null;
  const base = { t: 'view', kind, title: label(read('title'), 120), alt: label(read('alt'), 320) };
  if(kind==='scene'&&root.children.panels?.type==='array'){
    const panels=list(read('panels')).filter(panel=>panel&&list(panel.items).length)
      .slice(0,2).map(panel=>({title:label(panel.title,72),width:panel.width,height:panel.height,items:panel.items}));
    if(!panels.length)return null;
    const preview={...base,panels};
    if(has('width'))preview.width=read('width');
    if(has('height'))preview.height=read('height');
    if(!root.complete||request==='drawing'){
      for(const panel of panels)panel.items=panel.items.map(item=>{
        if(!item||typeof item!=='object')return item;
        const {keyframes,dx,dy,rotate,scale,opacity,bind,...shape}=item;
        return shape;
      });
    }else if(has('controls'))preview.controls=list(read('controls'));
    return preview;
  }
  if (kind === 'scene' || kind === 'space') {
    const items = list(read('items')).filter(item => item && typeof item === 'object' && !Array.isArray(item));
    if (!items.length) return null;
    const complete = has('items');
    if (kind === 'space') {
      // Rotatable after completion; while the shape list streams, keep a plain projected SVG.
      const svg = spaceSvg({width: read('width'), height: read('height'), scale: read('scale'), yaw: read('yaw'), pitch: read('pitch'), alt: base.alt, items});
      return svg ? {t: 'view', kind: 'draw', title: base.title, alt: base.alt, svg} : null;
    }
    const preview = { ...base, items };
    for (const key of ['width', 'height', 'x', 'y', 'spacing', 'scale', 'yaw', 'pitch', 'duration', 'playback', 'parameter']) {
      if (has(key)) preview[key] = read(key);
    }
    if (request === 'drawing' || !complete) {
      // A drawing request stays static; while the shape list is still open only completed geometry is shown.
      preview.items = items.map(item => {
        const { keyframes, dx, dy, rotate, scale, opacity, ...shape } = item;
        return shape;
      });
    }
    if (request !== 'drawing' && complete && has('controls')) preview.controls = list(read('controls'));
    return preview;
  }
  if (kind === 'plot') {
    const curves = list(read('curves')).filter(curve => curve && typeof curve === 'object' && typeof curve.expr === 'string');
    if (!curves.length) return null;
    const preview = { ...base, curves };
    for (const key of ['x', 'y', 'xLabel', 'yLabel']) if (has(key)) preview[key] = read(key);
    if (has('curves') && has('controls')) preview.controls = list(read('controls'));
    return preview;
  }
  if (kind === 'chart') {
    const points = list(read('points'));
    const scenarios = list(read('scenarios')).filter(scenario => scenario && typeof scenario === 'object' && list(scenario.points).length >= 2);
    if (!scenarios.length && points.length < 2) return null;
    const preview = { ...base, ...(points.length >= 2 ? { points } : {}) };
    for (const key of ['xLabel', 'yLabel', 'note', 'parameter']) if (has(key)) preview[key] = read(key);
    if (scenarios.length) preview.scenarios = scenarios;
    return preview;
  }
  if (kind === 'draw') {
    const svg = read('svg');
    return closedSvg(svg) ? { ...base, svg: svg.trim() } : null;
  }
  if (kind === 'steps') {
    const svg = read('svg');
    const steps = list(read('steps')).filter(step => step && typeof step === 'object');
    return closedSvg(svg) && has('steps') && steps.length >= 2 ? { ...base, svg: svg.trim(), steps } : null;
  }
  if (kind === 'photo') {
    const query = read('query');
    return typeof query === 'string' && query.trim().length >= 2 ? { ...base, query: query.trim() } : null;
  }
  if (kind === 'html') {
    if(!root.complete)return null;
    try {
      const {html}=JSON.parse(text.slice(start,root.end));
      return typeof html==='string'&&/<\/(?:html|body|script|svg|div)\s*>/i.test(html)?{...base,html}:null;
    }catch{return null;}
  }
  if (kind === 'demo') {
    const preset = read('preset');
    return typeof preset === 'string' ? { ...base, preset, ...(has('value') ? { value: read('value') } : {}) } : null;
  }
  return null;
}

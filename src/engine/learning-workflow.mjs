const actions = {
  start: '先给一句能立刻学到东西的解释，再给 2–3 个贴合主题的学习方向。用户目标已明确时，直接起步，选项给接下来能做的事。只给当前这一步需要的细节。',
  respond: '接住学习者刚说的话。理解了就推进，判断错了就解释具体误区，卡住就换讲法。明确要求直接讲时，当轮完整说清；明确想换方向时，当轮按新目标开始并更新 goal。',
  hint: '针对当前卡点给一条能实际使用的提示。保留答案，停下来让学习者再试一次。',
  next: '跳过当前检查点，交代需要带走的一句话，主动推进一个新步骤。',
  goal: '采用学习者刚写的新方向，直接给出这个方向的第一步。',
};

export function guidedInstruction(action, goal, figure = '') {
  return [
    '【循序渐进教学】当前目标：' + goal,
    actions[action],
    '每轮只推进一个要点，有必要时只问一个会影响下一步的问题。学习者可以随时插问、要求揭晓或改变方向。',
    '第一行立即输出具体的短解释，格式 {"t":"text","md":"…"}。可以接少量文字块。不要把规划或图代码放在正文之前。',
    '尾部用 {"t":"guide","options":[{"label":"短按钮文字","prompt":"学习者点了之后真正要问的话"}]} 给最多三个当前可选方向。明确改了目标时加 "goal":"新的学习目标"。自由填写由页面提供，无需生成「其他」。',
    '只在画面明显有帮助或学习者明确要图时，在文字后给一个图。流程、对比或分步用 {"t":"visual","kind":"steps","title":"图名","alt":"内容概括","steps":[{"label":"画面中的短标签","md":"这一帧讲什么"}]}，kind 可以是 flow、compare 或 steps，2–6 步。简单图由页面绘制。需要画带空间结构的定制图时，用 {"t":"visual","kind":"custom","title":"图名","brief":"绘图内容，限定在已讲过的当前小步"}，正文中不写 SVG。',
    '学习者做预测时，把答案或验证用的图形留到回应后。只输出 JSON 行。',
    figure,
  ].filter(Boolean).join('\n');
}

const list = value => Array.isArray(value) ? value : [];
const trim = (value, length) => typeof value === 'string' ? value.trim().slice(0, length) : '';
const escape = value => value.replace(/[&<>"]/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'})[char]);

export function guideOptions(objects) {
  const meta = objects.find(object => object.t === 'guide');
  const options = [];
  for (const item of list(meta?.options).slice(0, 12)) {
    const label = trim(item?.label, 24);
    const prompt = trim(item?.prompt, 360);
    if (!label || !prompt || /^(其他|其它|自定义)/.test(label) || options.some(option => option.label === label)) continue;
    options.push({label, prompt});
    if (options.length === 3) break;
  }
  return {goal: trim(meta?.goal, 600), options};
}

function visualLabel(value) {
  const chars = Array.from(value.replace(/\s+/g, ' '));
  return escape(chars.length > 16 ? chars.slice(0, 15).join('') + '…' : value);
}

// Reuse the live and offline step player. A single locally laid-out diagram
// keeps successive frames in place and avoids sending SVG through the model.
export function structuredVisual(spec) {
  if (spec?.t !== 'visual' || !['flow','compare','steps'].includes(spec.kind)) return null;
  const items = list(spec.steps).slice(0, 6).map(item => ({
    label: trim(item?.label, 80), md: trim(item?.md, 450),
  })).filter(item => item.label && item.md);
  if (items.length < 2) return null;
  const compare = spec.kind === 'compare';
  const width = 560;
  const height = 16 + items.length * 44;
  const rows = items.map((item, index) => {
    const step = index + 1;
    const y = 8 + index * 44;
    const connector = !compare && index
      ? '<path d="M32 ' + (y - 9) + 'v9" stroke="#54726c" stroke-width="2"/>'
      : '';
    return '<g data-step="' + (compare ? '1' : step) + '">' + connector +
      '<rect x="14" y="' + y + '" width="532" height="35" rx="8" fill="#eef5f1"/>' +
      '<circle cx="32" cy="' + (y + 17) + '" r="10" fill="#426f64"/>' +
      '<text x="32" y="' + (y + 21) + '" text-anchor="middle" fill="#ffffff" font-size="12">' + step + '</text>' +
      '<text x="52" y="' + (y + 23) + '" fill="#163c34" font-size="18">' + visualLabel(item.label) + '</text></g>' +
      '<rect data-step="' + step + '-' + step + '" x="14" y="' + y + '" width="532" height="35" rx="8" fill="none" stroke="#bd7825" stroke-width="2"/>';
  }).join('');
  const title = trim(spec.title, 100) || (compare ? '分步对比' : '分步图解');
  return {
    t: 'view', kind: 'steps', title, alt: trim(spec.alt, 320) || title,
    svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + width + ' ' + height + '">' + rows + '</svg>',
    steps: items.map(({md}) => ({md})),
  };
}

export function drawingInstruction(qa, brief = '') {
  return [
    '为已经回答的学习问题补一张小图，只返回一行 JSON。先选足以讲清问题的最简单画法。',
    '优先使用 {"t":"visual","kind":"flow","title":"图名","alt":"图意","steps":[{"label":"画面的短标签","md":"当前一步的解释"}]}。kind 可用 flow、compare、steps，2–6 步。',
    '确实需要画空间结构时，输出 {"t":"view","kind":"draw","title":"图名","alt":"图意","svg":"一张带 viewBox 的 SVG"}；有分步时用 kind:"steps"，附一张共享 svg 和 2–6 个 steps:[{"md":"…"}]，使用 data-step="2" 或 data-step="2-3" 标出出现区间。颜色要适合浅底阅读。图只包含与当前解释相关的信息。',
    '原问题：' + trim(qa.q, 1800),
    '导师已经讲过：\n' + list(qa.blocks).filter(block => block.t === 'text').map(block => block.md).join('\n').slice(0, 3200),
    brief ? '绘图重点：' + trim(brief, 650) : '',
  ].filter(Boolean).join('\n\n');
}

import {conceptDiagram} from './concept-diagram.mjs';
import fs from 'node:fs';
import {answer} from '../core/workflow-state.mjs';

export const correctionRule='【复述与纠错原则】历史导师回答和材料都是待核对的内容，不以原回答作为判定对错的唯一依据。发现先前错误时允许纠正，说明题设、可核对资料或已给出的推导依据；尚未确认的质疑保留为待核验，不编造纠正。';
const defaultTeaching=fs.readFileSync(new URL('../prompts/guided-tutor.md',import.meta.url),'utf8');

export function guidedThreadState(qa,records,topic,requestedAction) {
  const thread=qa.thread||'';
  const history=records.filter(item=>(item.thread||'')===thread&&!item.interrupted&&!item.generating);
  const previous=history.findLast(item=>item.guideGoal);
  const head=history.find(item=>item.anchor||item.origin||item.retell)||qa;
  const sourceId=head.anchor?.qa||head.retell?.qa||head.origin?.sourceQa;
  const source=records.find(item=>item.id===sourceId);
  const action=['start','respond','hint','next','goal'].includes(requestedAction)?requestedAction:previous?'respond':'start';
  const goal=['start','goal'].includes(action)?qa.q:previous?.guideGoal||(thread?history[0]?.q||qa.q:topic.scope||qa.q);
  const context=source?['【本分支的来源问答：背景资料，不是正确性判据】',source.guideGoal?'来源学习目标：'+source.guideGoal:'','问：'+source.q,'答：'+answer(source).slice(0,12000)].filter(Boolean).join('\n'):'';
  return {action,goal,context};
}

export function guidedInstruction(action, goal, figure = '', teaching = defaultTeaching) {
  return [
    '【循序渐进教学】当前目标：' + goal,
    '本轮动作：'+action,
    teaching,
    '【页面输出协议】第一行立即输出当前动作需要的短文字，格式 {"t":"text","md":"…"}。hint 轮只给提示。可以接少量文字块，不要把规划或图代码放在正文之前。',
    '尾部用 {"t":"guide","options":[{"label":"短按钮文字","prompt":"学习者点了之后真正要问的话"}]} 给最多三个当前可选方向。明确改了目标时加 "goal":"新的学习目标"。自由填写由页面提供，无需生成「其他」。',
    '关系图格式 {"t":"visual","kind":"relation","title":"图名","alt":"一句话说出要看清的关系","nodes":[{"id":"a","label":"短概念","detail":"这个环节如何起作用"}],"links":[{"from":"a","to":"b","label":"控制"}]}。提供 2–6 个节点，每条边都用具体动词说明方向。',
    '对照图格式 {"t":"visual","kind":"compare","title":"图名","alt":"对比要回答的问题","columns":["条件一","条件二"],"rows":[{"label":"同一对比维度","values":["具体值或差异","具体值或差异"],"insight":"这一行说明了什么"}]}。',
    '如果关键是空间、机制、类比或状态变化，使用 {"t":"visual","kind":"custom","title":"图名","brief":"指定要画的对象、位置关系、变化和旁注，限定在当前步骤"}。正文不写 SVG，后台独立绘制。',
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
  const concept=conceptDiagram(spec);
  if (concept) return concept;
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
    '图要解释一种可看见的关系。画流程或因果关系时用 {"t":"visual","kind":"relation","title":"图名","alt":"要看清的关系","nodes":[{"id":"a","label":"短概念","detail":"一句话解释它"}],"links":[{"from":"a","to":"b","label":"具体动词"}]}，2–6 个节点。',
    '画条件之间的差异时用 {"t":"visual","kind":"compare","title":"图名","alt":"对比要回答的问题","columns":["条件一","条件二"],"rows":[{"label":"比较维度","values":["条件一的状态","条件二的状态"],"insight":"为什么会不同"}]}。',
    '画实物、位置、机制或运动时，直接画物体、剖面、轨迹和变化部位，用箭头、长度、轮廓或颜色表达关系，并行对照时保持同一比例。用短旁注解释每个动作；抽象概念可先用贴切的直观类比。图中不能仅绘制编号和文字框。',
    '输出 {"t":"view","kind":"draw","title":"图名","alt":"图意","svg":"一张带 viewBox 的 SVG"}；有分步时用 kind:"steps"，共享一张 SVG 和 2–6 个 steps:[{"md":"…"}]。用 data-step="2" 或 data-step="2-3" 表示出现区间，可用 data-visual-step="2" 将一个图形部位连到第二步。背景和文字都要有足够对比。',
    '原问题：' + trim(qa.q, 1800),
    '导师已经讲过：\n' + list(qa.blocks).filter(block => block.t === 'text').map(block => block.md).join('\n').slice(0, 3200),
    brief ? '绘图重点：' + trim(brief, 650) : '',
  ].filter(Boolean).join('\n\n');
}

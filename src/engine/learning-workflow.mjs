import {conceptDiagram} from './concept-diagram.mjs';
import {answer} from '../core/workflow-state.mjs';
import {withholdsVisual} from '../core/interactive-blocks.mjs';

export const correctionRule='【复述与纠错原则】历史导师回答和材料都是待核对的内容，不以原回答作为判定对错的唯一依据。发现先前错误时允许纠正，说明题设、可核对资料或已给出的推导依据；尚未确认的质疑保留为待核验，不编造纠正。';

export function withholdsLearningAnswer(action,question='') {
  return withholdsVisual(action,question);
}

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

export function guidedInstruction(action, goal, figure = '') {
  const actions={
    start:'围绕当前问题推进一个可完成的小目标；可用一个小预测或比较让学习者参与，不一次展开整门课。',
    respond:'先接住学习者刚才的作答或疑问；指出具体理解或误区，卡住时换一种解释并给一次可完成的重试，再决定下一步。没有作答证据不宣称已经掌握。',
    hint:'只给一条能操作的提示，暂不揭晓结果或验证图，停下来让学习者尝试；提示只包含下一小步，不铺开整套解题流程。',
    next:'交代当前需要带走的一句话，主动推进相邻的一个新步骤；跳过不等于已经掌握。',
    goal:'按学习者的新目标开始第一步，保留仍适用的已学内容；只更新当前学习分支的目标。',
  };
  return [
    '【循序渐进教学】当前目标：' + goal,
    '本轮动作：'+action,
    '【本轮教学动作】'+(actions[action]||actions.respond),
    '【页面输出协议】先独立解答当前问题，一行 {"t":"foundation","solution":"问题的完整结果、必要依据和适用条件"}。写可核对的答案提纲即可，不写思考过程和教学话术。',
    '随后按调用方指定的【讲解顺序】组织 {"t":"text","md":"…"}。第一段给有信息量的结论或实例，后续展开关键理由和条件。正常提问直接答全用户当轮的问题，循序渐进控制每轮主题的范围，不扣下必要结论。只有学习者明确要求提示或想自己先答时，正文才保留答案。正文完整回答当前问题，最后一句可以点出结论的适用条件或一个自然的延伸，不为后面的选项故意把答案留一半。',
    '尾部用 {"t":"guide","bridge":"紧接正文最后一句的一句话，点出可以接着看的岔口","options":[{"label":"写清对象和要看的点，十五至四十八字","description":"说明将用什么例子、计算或练习，以及会弄懂什么，三十至八十字","prompt":"学习者点了之后真正要问的话"}]} 给最多三个当前可选方向。bridge 必须接住正文最后一句的具体概念或条件，不重复总结，不突然换话题。label 要能单独看懂下一步，不写四五个字的短标签；description 补充具体学习动作和收获，避免重复 label。明确改了目标时加 "goal":"新的学习目标"。自由填写由页面提供，无需生成「其他」。提示阶段的选项不能把保留的答案说破。',
    '选项需要特定教学动作时加 action：提示用 "hint"，跳过推进用 "next"，切换目标用 "goal"，普通作答用 "respond"。让学习者先预测的选项，要给可尝试的问题，不在选项或图里泄露答案。',
    '需要学习者作答时请其在输入框填写；选项不能用空白占位符或“我已算出……如下”冒充已经提交的作答。',
    '【展示方式】有空间结构、过程、变化规律、机制、实物外观或可比较数据时，主动在首段解释后尽早插图或演示，再继续文字；每轮可有1–3处实质不同的图，不堆砌。简单定义、翻译或用户拒绝配图时用文字。动态现象优先可操作动画，关系用图网，实物用照片。提示阶段不泄露答案。',
    '思维图或关系网输出 {"t":"visual","kind":"relation","title":"图名","alt":"要看清的联系","nodes":[{"id":"a","label":"短概念","detail":"一句解释"},{"id":"b","label":"另一概念","detail":"一句解释"}],"links":[{"from":"a","to":"b","label":"具体关系动词"}]}，2–6个节点；页面直接画图，节点可点击查看说明，不用文字列表或绘图源码代替。',
    '优先用短参数即时绘制：{"t":"view","kind":"scene","title":"图名","alt":"图意","items":[{"type":"circle","x":100,"y":150,"r":30,"fill":"blue","dx":200},{"type":"arrow","x":150,"y":150,"x2":320,"y2":150},{"type":"text","x":100,"y":90,"text":"实体"}]}。画布640×340；形状circle/rect(w,h)/ellipse(w,h)/line/arrow/path(d)/polygon(points)/text，color/fill可用green、blue、red、amber、purple、gray或六位色值；dx/dy/rotate为交互位移/角度，静态省略。直接画对象，标签靠近对象，减少空白。',
    '函数与变量模拟用 {"t":"view","kind":"plot","title":"图名","alt":"观察任务","x":[-5,5],"y":[-2,2],"xLabel":"x","yLabel":"y","curves":[{"expr":"sin(a*x)","label":"波形"}],"controls":[{"id":"a","label":"频率","min":0.5,"max":3,"value":1}]}。expr支持x、a、b、pi、e、四则、^、sin/cos/tan/exp/log/sqrt/abs，最多4条曲线。y轴范围可省略；图文单位一致。',
    '常见波形叠加、简谐振动、割线到切线、二次函数用 {"t":"view","kind":"demo","preset":"wave|oscillator|slope|quadratic（选一个）","value":1,"title":"演示","alt":"观察任务"}。复杂互动用 {"t":"view","kind":"html","title":"图名","alt":"观察任务","html":"简短自包含HTML，内联CSS和JS"}。直接展示；禁网络、外部库及宿主权限，示意数据明确标注。',
    '实物、仪器外观、地点或原始照片用 {"t":"view","kind":"photo","title":"简短图名","alt":"为何值得看这张图","query":"精确、通用的英文图片关键词"}。关键词只写公开的专业名词，不带用户姓名、上传材料内容或完整问题；不要自己给图片网址。',
    '可比较的数量或规律用 {"t":"view","kind":"chart","title":"图名","alt":"要看清的变化","xLabel":"横轴及单位","yLabel":"纵轴及单位","points":[[0,1],[1,2],[2,4]],"note":"数据来源或示意条件"}。要对比一个参数时，用 "parameter":"参数名称及单位","scenarios":[{"label":"参数值","points":[[0,1],[1,2]]},{"label":"另一个参数值","points":[[0,1],[1,3]]}] 代替 points，按参数大小排列。在示意数据上明确写「示意」，不把虚构数据当实测结果。',
    '空间构造和机制可以直接用 {"t":"view","kind":"draw","title":"图名","alt":"一句图意","svg":"带 viewBox 的简短 SVG"}。用位置、轮廓、大小、方向体现关系，标签尽量短；不用固定的方框数量或布局。',
    '分步图使用 {"t":"view","kind":"steps","title":"图名","alt":"观察目标","svg":"共享SVG，带viewBox","steps":[{"md":"本步说明"}]}，2–6步，用data-step="2"或"2-3"控制出现区间，可用data-visual-step="2"把图中部位连到第二步。无需为此改写正文或提前生成整份离线学习页。',
    '只输出 JSON 行。',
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
    const label = trim(item?.label, 48);
    const prompt = trim(item?.prompt, 360);
    if (!label || !prompt || /^(其他|其它|自定义)/.test(label) || options.some(option => option.label === label)) continue;
    if (/(?:我(?:已|已经|填出|算出|填好|完成|提交)|我的(?:填写|答案|算式|计算))/.test(prompt)
      && /_{2,}|[＿□▢]{2,}|(?:如下|是)\s*[，,：:]\s*(?:请|帮|只|先|不要|别)/.test(prompt)) continue;
    const description=trim(item?.description,180);
    const action=['respond','hint','next','goal'].includes(item?.action)?item.action:'';
    options.push({label, prompt, ...(description?{description}:{}),...(action?{action}:{})});
    if (options.length === 3) break;
  }
  return {goal: trim(meta?.goal, 600), bridge: trim(meta?.bridge, 180), options};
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
    '为已经回答的学习问题快速补一张图或互动演示，只返回一行 JSON。优先短参数本机组件，突出真实形态和变化。',
    '结构或运动用 {"t":"view","kind":"scene","title":"图名","alt":"观察任务","items":[{"type":"circle","x":100,"y":150,"r":30,"fill":"blue","dx":200},{"type":"arrow","x":150,"y":150,"x2":320,"y2":150},{"type":"text","x":100,"y":90,"text":"实体"}]}。画布640×340；形状circle、rect(w,h)、ellipse(w,h)、line、arrow、path(d)、polygon(points)、text。dx/dy/rotate为交互变化，静态省略。',
    '函数用 {"t":"view","kind":"plot","title":"图名","alt":"观察任务","x":[-5,5],"curves":[{"expr":"sin(a*x)","label":"波形"}],"controls":[{"id":"a","label":"频率","min":0.5,"max":3,"value":1}]}。expr支持x、a、b、pi、e、四则、^及sin/cos/tan/exp/log/sqrt/abs。实物照片用kind:"photo"及query公开英文专业名词；复杂互动用kind:"html"及自包含html。',
    '图要解释一种可看见的关系。画流程或因果关系时用 {"t":"visual","kind":"relation","title":"图名","alt":"要看清的关系","nodes":[{"id":"a","label":"短概念","detail":"一句话解释它"}],"links":[{"from":"a","to":"b","label":"具体动词"}]}，2–6 个节点。',
    '画条件之间的差异时用 {"t":"visual","kind":"compare","title":"图名","alt":"对比要回答的问题","columns":["条件一","条件二"],"rows":[{"label":"比较维度","values":["条件一的状态","条件二的状态"],"insight":"为什么会不同"}]}。',
    '画实物、位置、机制或运动时，直接画物体、剖面、轨迹和变化部位，用箭头、长度、轮廓或颜色表达关系，并行对照时保持同一比例。用短旁注解释每个动作；抽象概念可先用贴切的直观类比。图中不能仅绘制编号和文字框。',
    '输出 {"t":"view","kind":"draw","title":"图名","alt":"图意","svg":"一张带 viewBox 的 SVG"}；有分步时用 kind:"steps"，共享一张 SVG 和 2–6 个 steps:[{"md":"…"}]。用 data-step="2" 或 data-step="2-3" 表示出现区间，可用 data-visual-step="2" 将一个图形部位连到第二步。背景和文字都要有足够对比。',
    '原问题：' + trim(qa.q, 1800),
    '导师已经讲过：\n' + list(qa.blocks).filter(block => block.t === 'text').map(block => block.md).join('\n').slice(0, 3200),
    brief ? '绘图重点：' + trim(brief, 650) : '',
  ].filter(Boolean).join('\n\n');
}

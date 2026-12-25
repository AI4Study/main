import {answer} from '../core/workflow-state.mjs';
import {withholdsVisual,visualsDisabled} from '../core/interactive-blocks.mjs';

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

export function guidedInstruction(action, goal, figure = '', question = goal) {
  const actions={
    start:'概念成组时，讲清每个概念、它们的联系和作用，尽量沿用一个例子验证。',
    respond:'先答最新问题。用户提交了尝试时再指出具体理解或误区，卡住时再给提示或重试。',
    hint:'只给一条能操作的提示，暂不揭晓结果或验证图。提示阶段的选项不能泄题。',
    next:'从已有结论自然推进；跳过不等于已经掌握。',
    goal:'按新目标回答，只更新当前学习分支。',
  };
  return [
    '本轮动作：'+action,
    !['start','goal'].includes(action)?'当前目标：'+goal+'（以最新提问为准）':'',
    actions[action]||actions.respond,
    '第一段给有信息量的结论或实例。正常提问直接答全用户当轮的问题，讲透关键推理。只有学习者明确要求提示或想自己先答时，正文才保留答案。',
    '【页面输出协议】正文直接写 Markdown，不包 JSON，不转义公式。仅插图或延伸选项使用独占一行的 @@{...}。正文应能独立读懂。',
    action==='hint'?'':visualInstructionFor(question,goal),
    '答完若有值得深挖的方向，可在末尾加 @@{"t":"guide","options":[{"label":"简短的具体追问","prompt":"完整问题"}]}，最多三项。可选 action 为 respond、hint、next、goal。简单问答可省略。不代用户作答。',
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

const visualRules=[
  '【正文穿插图解】正常提问也主动配图，仅在能解释空间、变化、外观或数据时使用。先讲清对象和例子，在相关段落之后另起一行直接输出短图形对象，随后继续解释。图须贴合正文数值，换例先说明；长讲解可分别用示意图解释结构、用动画或滑块验证变化，各放在相应段落。最多两幅，纯文字任务不画，提示时不泄题。',
  '优先即时图，按题替换参数。过原点平面与法向量 @@{"t":"view","kind":"normalPlane","normal":[1,2,3],"subspaces":true}（仅行空间与零空间时用 true）；二阶秩一矩阵双坐标系 @@{"t":"view","kind":"rankOne","matrix":[[2,0],[0,0]],"r":2.3,"n":0.9}，滑块为行、零空间单位方向的分量。函数 @@{"t":"view","kind":"plot","curves":[{"expr":"sin(a*x)"}],"controls":[{"id":"a","min":0,"max":3,"value":1}]}。波叠加、简谐振动可用 @@{"t":"view","kind":"demo","preset":"wave"} 或 oscillator。',
  '其他图用 @@{"t":"visual","kind":"interactive","brief":"实际对象、数值和联动规律"}，静态示意用 drawing，动态过程用 animation。无需用户选图或等待，正文独立完整。',
  '只有外观有助于解释时才在相关段落后插入真实照片 @@{"t":"view","kind":"photo","title":"照片主题","alt":"观察重点","query":"简短公开英文实体名"}。查询仅用公开名词。',
];
export const inlineVisualInstruction=visualRules.join('\n');
export function visualInstructionFor(question,goal=''){
  if(visualsDisabled('',question)||/^(?:请|帮我)?\s*(?:翻译|润色|校对|抄写|改写)/.test(question))return '';
  // Extra local math examples should not steer unrelated answers toward matrices.
  if(/矩阵|向量|子空间|正交|映射|线性代数|几何|平面|函数|波形|振动|振荡|matrix|subspace|vector|function|oscillat/i.test(question+' '+goal))return inlineVisualInstruction;
  return [visualRules[0],visualRules[2],visualRules[3]].join('\n');
}

export const visualInstruction=[
  '【视觉输出】文字是主体，图只是辅助：只有一眼能看出的几何、结构、运动或数据关系才配图，容易讲清再画，不强行配图。有用的图首段后立即给完整对象，再继续写正文。关系词、概念名、比较结论用正文或表格表达，不画互连文字框、卡片表格或文字步骤。提示阶段不揭晓答案。',
  '输出尽量精简：有联动的演示优先用带 controls 的 scene，函数用 plot，三维用 space，数据比较用 chart，这些都由本机渲染；只有它们表达不了时才用 kind:"html"，并把 HTML、CSS、JS 合计控制在约 3000 字符以内，不写外部库、框架式大段样式或装饰。',
  '示意图用 {"t":"view","kind":"scene","title":"图名","alt":"图中要观察什么","items":[{"type":"axes","x":320,"y":165,"w":400,"h":240},{"type":"line","x":150,"y":250,"x2":490,"y2":80,"color":"blue"},{"type":"text","x":490,"y":74,"text":"方向"}]}。默认640×340；形状axes/circle/rect/ellipse/line/arrow/path/polygon/text。用轮廓、比例、坐标和少量标签说明关系。items 按先坐标系或背景平面、再图形、最后文字标注的顺序输出，图会边生成边显示。颜色用 blue、orange、green、purple、red、gray 或六位色值，同一概念全文同色。透视平面用 polygon、fill 与 fillOpacity，虚线用 dashed:true。不能把示意当成实测或题给数据。也可用 kind:"draw" 加含 viewBox 的简短 svg。',
  '有联动的图优先用 scene。items 前给 controls:[{id:"a",label:"有效输入",min:-3,max:3,value:2.3}]。控件用 a、b、c、d，最多4个；图元 bind:{x:"160+40*a",y:"150-40*b"}，连线用 x2/y2 绑定终点，文字用 text:"Ax = " 和 bind:{value:["2*a","0"]} 显示坐标对，value 也可用单个表达式。输入输出各有空间时分别画坐标、色标和实时读数。每个控件对应一个真实的变量。',
  '三维立体、空间结构或旋转观察用 {"t":"view","kind":"space","title":"图名","alt":"观察目标","items":[{"type":"axes"},{"type":"vector","to":[1,0,0],"color":"blue","label":"v"},{"type":"polygon","points":[[0,0,0],[1,0,0],[1,1,0],[0,1,0]],"fill":"blue","fillOpacity":0.16,"label":"平面"},{"type":"segment","from":[0,0,0],"to":[0,0,1],"color":"purple","dashed":true}]}。x 向右、z 向上，可拖拽旋转；标签用 p:[x,y,z]，只写短名称；长说明放在正文。',
  '实物或地点用 {"t":"view","kind":"photo","title":"照片主题","alt":"观察重点","query":"公开英文实体名"}。只写公共名词，不发送私有材料、原句或模型编造的图片网址。',
  '动画用 scene 的 dx/dy/rotate 或 keyframes:[{at:0.5,dx:120,opacity:0.5}]。周期现象可指定 playback:"loop"。函数用 kind:"plot"，x 为横轴范围，curves:[{expr:"sin(a*x)",label:"波形"}]，controls:[{id:"a",label:"频率",min:0.5,max:3,value:1}]，表达式可用 x、a、b、c、d、pi、e。复杂互动才用 {"t":"view","kind":"html","title":"演示","alt":"观察任务","html":"简短自包含 HTML"}，不访问网络。给一个可以操作和观察的量。',
  '确需逐步对照原图可用 kind:"steps"，svg 为共享图形，steps:[{md:"说明"}]，用 data-step="2" 控制图中元素出现，用 data-visual-step="2" 将部位连到第二步。不同条件的数值比较用 kind:"chart"、xLabel、yLabel、points:[[0,1],[1,2]] 及 note；不要编造观测数据。',
].join('\n');

export function drawingInstruction(qa, brief = '', kind = '') {
  const required={
    drawing:'输出一张静态的示意图、几何图或数据图。用实际形状、坐标、方向或比例表达这里的关系；三维立体可用 kind:"space"。',
    photo:'输出 kind:"photo"。query 使用简短、准确的公开英文实体名，避免通用后缀、个人信息和材料原句。',
    animation:'本次必须是可播放和暂停的动画。用有实际位移、旋转或分时变化的 scene 或自包含 HTML。',
    interactive:'输出可操作演示。使用可调参数的 plot、含运动的 scene、可拖拽旋转的 space 或有控件的自包含 HTML。',
  };
  return [
    '根据学习问题及目前已有的解答绘制一张图或互动演示，只返回一个 JSON 对象。沿用该段的符号、数值和术语。直接开始输出，先给能渲染的主要形状，再补标注和交互细节。',
    required[kind],visualInstruction,
    '原问题：' + trim(qa.q, 1800),
    '现有回答：\n' + list(qa.blocks).filter(block=>block.t==='text').map(block=>block.md).join('\n').slice(0,3200),
    brief ? '绘图重点：' + trim(brief,650) : '',
  ].filter(Boolean).join('\n\n');
}

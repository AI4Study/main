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
    '【页面输出协议】直接按调用方指定的【讲解顺序】输出 {"t":"text","md":"…"}。第一段给有信息量的结论或实例，后续展开关键理由和条件。正常提问直接答全用户当轮的问题，循序渐进控制每轮主题的范围。只有学习者明确要求提示或想自己先答时，正文才保留答案。',
    '尾部用 {"t":"guide","bridge":"紧接正文最后一句的一句话，点出可以接着看的岔口","options":[{"label":"写清对象和要看的点，十五至四十八字","description":"说明将用什么例子、计算或练习，以及会弄懂什么，三十至八十字","prompt":"学习者点了之后真正要问的话"}]} 给最多三个当前可选方向。bridge 必须接住正文最后一句的具体概念或条件，不重复总结，不突然换话题。label 要能单独看懂下一步，不写四五个字的短标签；description 补充具体学习动作和收获，避免重复 label。明确改了目标时加 "goal":"新的学习目标"。自由填写由页面提供，无需生成「其他」。提示阶段的选项不能把保留的答案说破。',
    '选项需要特定教学动作时加 action：提示用 "hint"，跳过推进用 "next"，切换目标用 "goal"，普通作答用 "respond"。让学习者先预测的选项，要给可尝试的问题，不在选项或图里泄露答案。',
    '需要学习者作答时请其在输入框填写；选项不能用空白占位符或“我已算出……如下”冒充已经提交的作答。',
    inlineVisualInstruction,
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

export const inlineVisualInstruction=[
  '【配图】文字是主体，图只是辅助，好出就出：确实能帮助观察几何、结构、运动或参数变化时，才在相关段落后另起一行写 {"t":"visual","kind":"interactive","brief":"要画的量、初始条件、用户能改变什么、图中如何联动"}，写完立刻继续正文，不用等图。简单的静态示意图用 drawing，可播放的变化用 animation，可改变变量的演示用 interactive。一般概念、定义、推导和文字关系不配图，不必每轮都配，最多两处。不要在自己的回答里直接输出 {"t":"view",...}、SVG 或 HTML 代码画图，也不要输出配图数据；页面会在请求处出现占位并同时绘制。提示阶段不提前揭晓答案。',
  '实物照片直接输出 {"t":"view","kind":"photo","title":"照片主题","alt":"观察重点","query":"简短公开英文实体名"}。查询只用公开名词，不发送私有材料。',
].join('\n');

export const visualInstruction=[
  '【视觉输出】文字是主体，图只是辅助：只有一眼能看出的几何、结构、运动或数据关系才配图，容易讲清再画，不强行配图。有用的图首段后立即给完整对象，再继续写正文。关系词、概念名、比较结论用正文或表格表达，不画互连文字框、卡片表格或文字步骤。提示阶段不揭晓答案。',
  '输出尽量精简：有联动的演示优先用带 controls 的 scene，函数用 plot，三维用 space，数据比较用 chart，这些都由本机渲染；只有它们表达不了时才用 kind:"html"，并把 HTML、CSS、JS 合计控制在约 3000 字符以内，不写外部库、框架式大段样式或装饰。',
  '示意图用 {"t":"view","kind":"scene","title":"图名","alt":"图中要观察什么","items":[{"type":"axes","x":320,"y":165,"w":400,"h":240},{"type":"line","x":150,"y":250,"x2":490,"y2":80,"color":"blue"},{"type":"text","x":490,"y":74,"text":"方向"}]}。默认640×340；形状axes/circle/rect/ellipse/line/arrow/path/polygon/text。用轮廓、比例、坐标和少量标签说明关系。items 按先坐标系或背景平面、再图形、最后文字标注的顺序输出，图会边生成边显示。颜色用 blue、orange、green、purple、red、gray 或六位色值，同一概念全文同色。透视平面用 polygon、fill 与 fillOpacity，虚线用 dashed:true。不能把示意当成实测或题给数据。也可用 kind:"draw" 加含 viewBox 的简短 svg。',
  '有联动的图优先用 scene：在 items 前给 controls:[{id:"a",label:"有效输入",min:-2,max:2,value:0.9}]。控件可用 a、b、c、d，最多4个；图元用 bind:{x:"160+40*a",y:"150-40*b"}，连线用 x2/y2 绑定终点，文字用 bind:{value:"2*a"} 在 text 后显示实时数值。共享参数可联动多组坐标和读数。',
  '三维立体、空间结构或旋转观察用 {"t":"view","kind":"space","title":"图名","alt":"观察目标","items":[{"type":"axes"},{"type":"vector","to":[1,0,0],"color":"blue","label":"v"},{"type":"polygon","points":[[0,0,0],[1,0,0],[1,1,0],[0,1,0]],"fill":"blue","fillOpacity":0.16,"label":"平面"},{"type":"segment","from":[0,0,0],"to":[0,0,1],"color":"purple","dashed":true}]}。x 向右、z 向上，可拖拽旋转；项类型有 axes、point、vector、segment、polygon、label。',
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
    '根据学习问题及目前已有的解答绘制一张图或互动演示，只返回一个 JSON 对象。图的标注和相关讲解使用相同术语。直接输出最短可用的图，不做长篇思考；尽早输出可用图元。',
    required[kind],visualInstruction,
    '原问题：' + trim(qa.q, 1800),
    '现有回答：\n' + list(qa.blocks).filter(block=>block.t==='text').map(block=>block.md).join('\n').slice(0,3200),
    brief ? '绘图重点：' + trim(brief,650) : '',
  ].filter(Boolean).join('\n\n');
}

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

export const extensionAnswerQuality=[
  '【延伸正文】围绕这一问真正要弄清的事展开。先给有信息量的结论，或点明能统领下文的核心问题。简单问题简洁直答；需要系统讲解、比较或推导时，按提问的范围把必要内容讲完。',
  '从定义、原理、证据或给定材料出发，讲清概念之间的关系及其中的关键推导或论证。按题意交代适用条件、证据边界和容易混淆之处。用例子时，优先贯穿同一个例子，说明哪些事实或条件支撑结论；有实质帮助时再连接已学知识。',
  '按问题选用清楚的分段、公式或表格。正文应独立讲清，图用于帮助观察关系，追问用于继续探索。用户要提示、自己先试或做分步练习时，按所请求的引导程度推进，并为尝试留出空间。',
].join('\n');

export function guidedInstruction(action, goal, figure = '', question = goal) {
  const hint=withholdsLearningAnswer(action,question);
  const actions={
    start:'先确定当轮问题要解释的核心关系，按用户要求把这一问讲清。',
    respond:'先答最新问题。用户提交了尝试时，指出具体理解或误区；用户想重试时可以换一种解释并给一次可完成的重试。',
    hint:'只给一条能操作的提示，暂不揭晓结果或验证图，停下来让学习者尝试；提示只包含下一小步，不铺开整套解题流程。',
    next:'把已有结论与所选的下一方向接上，讲清当轮提出的问题。跳过不等于已经掌握。',
    goal:'按学习者的新目标回答当轮问题，沿用仍适用的已学内容。只更新当前学习分支的目标。',
  };
  return [
    '【循序渐进教学】当前目标：' + goal,
    '本轮动作：'+action,
    '【本轮教学动作】'+(hint?actions.hint:actions[action]||actions.respond),
    hint?'':extensionAnswerQuality,
    '【页面输出协议】按下面约定可先给首图意图，其后写一行 {"t":"foundation","solution":"本轮所据的结论提纲、必要依据和适用条件"}。提示轮只记录给出提示所需的依据。',
    '随后按调用方指定的【讲解顺序】组织一个或多个 {"t":"text","md":"…"}。第一段给有信息量的结论或实例，后续展开关键理由和条件。正常提问答全当轮问题，再给下一步选项。明确要求完整讲解时解除留白。',
    '尾部用 {"t":"guide","bridge":"紧接正文最后一句的一句话，点出可以接着看的岔口","options":[{"label":"写清对象和要看的点，十五至四十八字","description":"说明将用什么例子、计算或练习，以及会弄懂什么，三十至八十字","prompt":"学习者点了之后真正要问的话"}]} 给最多三个当前可选方向。bridge 必须接住正文最后一句的具体概念或条件，不重复总结，不突然换话题。label 要能单独看懂下一步，不写四五个字的短标签；description 补充具体学习动作和收获，避免重复 label。明确改了目标时加 "goal":"新的学习目标"。自由填写由页面提供，无需生成「其他」。提示阶段的选项不能把保留的答案说破。',
    '选项需要特定教学动作时加 action：提示用 "hint"，跳过推进用 "next"，切换目标用 "goal"，普通作答用 "respond"。让学习者先预测的选项，要给可尝试的问题，不在选项或图里泄露答案。',
    '需要学习者作答时请其在输入框填写；选项不能用空白占位符或“我已算出……如下”冒充已经提交的作答。',
    extensionVisualInstruction(question,action),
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

const visualRules=[
  '【正文穿插图解】正常提问也主动配图，仅在能解释空间、变化、外观或数据时使用。先讲清对象和例子，在相关段落之后另起一行直接输出短图形对象，随后继续解释。图须贴合正文数值，换例先说明；长讲解可分别用示意图解释结构、用动画或滑块验证变化，各放在相应段落。最多两幅，纯文字任务不画，提示时不泄题。',
  '优先输出本地可直接渲染的短参数，按题选择 @@{"t":"view","kind":"plot","curves":[{"expr":"函数表达式"}]}、scene（平面图、关键帧、共享滑块）、space（三维图，可旋转）或 chart（数据图）。场景使用 items，两个坐标或对照画面使用 panels:[{title,items},{title,items}]，函数使用 curves，变量用 controls 定义。跨面板共享变量和播放时间。图里的命名、坐标和单位沿用正文。',
  '其他图用 @@{"t":"visual","kind":"interactive","brief":"实际对象、数值和联动规律"}，静态示意用 drawing，动态过程用 animation。无需用户选图或等待，正文独立完整。',
  '只有外观有助于解释时才在相关段落后插入真实照片 @@{"t":"view","kind":"photo","title":"照片主题","alt":"观察重点","query":"简短公开英文实体名"}。查询仅用公开名词。',
];
export const inlineVisualInstruction=visualRules.join('\n');
export function visualInstructionFor(question){
  if(visualsDisabled('',question)||/^(?:请|帮我)?\s*(?:翻译|润色|校对|抄写|改写)/.test(question))return '';
  return inlineVisualInstruction;
}

export const visualInstruction=[
  '【视觉输出】文字是主体，图只是辅助：只有一眼能看出的几何、结构、运动或数据关系才配图，容易讲清再画，不强行配图。有用的图首段后立即给完整对象，再继续写正文。关系词、概念名、比较结论用正文或表格表达，不画互连文字框、卡片表格或文字步骤。提示阶段不揭晓答案。',
  '输出尽量精简：有联动的演示优先用带 controls 的 scene，函数用 plot，三维用 space，数据比较用 chart，这些都由本机渲染；只有它们表达不了时才用 kind:"html"，并把 HTML、CSS、JS 合计控制在约 3000 字符以内，不写外部库、框架式大段样式或装饰。两个对照画面用 panels:[{title,items},{title,items}]，各自写入轴和真实图元；两个面板共用 controls 和播放进度。',
  '示意图用 {"t":"view","kind":"scene","title":"图名","alt":"图中要观察什么","items":[{"type":"axes","x":320,"y":165,"w":400,"h":240},{"type":"line","x":150,"y":250,"x2":490,"y2":80,"color":"blue"},{"type":"text","x":490,"y":74,"text":"方向"}]}。默认640×340；形状axes/circle/rect/ellipse/line/arrow/path/polygon/text。用轮廓、比例、坐标和少量标签说明关系。items 按先坐标系或背景平面、再图形、最后文字标注的顺序输出，图会边生成边显示。颜色用 blue、orange、green、purple、red、gray 或六位色值，同一概念全文同色。透视平面用 polygon、fill 与 fillOpacity，虚线用 dashed:true。不能把示意当成实测或题给数据。也可用 kind:"draw" 加含 viewBox 的简短 svg。',
  '有联动的图优先用 scene。items 前给 controls:[{id:"a",label:"有效输入",min:-3,max:3,value:2.3}]。控件用 a、b、c、d，最多4个；图元 bind:{x:"160+40*a",y:"150-40*b"}，连线用 x2/y2 绑定终点，文字用 text:"Ax = " 和 bind:{value:["2*a","0"]} 显示坐标对，value 也可用单个表达式。输入输出各有空间时分别画坐标、色标和实时读数。每个控件对应一个真实的变量。',
  '三维立体、空间结构或旋转观察用 {"t":"view","kind":"space","title":"图名","alt":"观察目标","items":[{"type":"axes"},{"type":"vector","to":[1,0,0],"color":"blue","label":"v"},{"type":"polygon","points":[[0,0,0],[1,0,0],[1,1,0],[0,1,0]],"fill":"blue","fillOpacity":0.16,"label":"平面"},{"type":"segment","from":[0,0,0],"to":[0,0,1],"color":"purple","dashed":true}]}。x 向右、z 向上，可拖拽旋转；标签用 p:[x,y,z]，只写短名称；长说明放在正文。',
  '实物或地点用 {"t":"view","kind":"photo","title":"照片主题","alt":"观察重点","query":"公开英文实体名"}。只写公共名词，不发送私有材料、原句或模型编造的图片网址。',
  '动画用 scene 的 dx/dy/rotate 或 keyframes:[{at:0.5,dx:120,opacity:0.5}]。周期现象可指定 playback:"loop"。函数用 kind:"plot"，x 为横轴范围，curves:[{expr:"sin(a*x)",label:"波形"}]，controls:[{id:"a",label:"频率",min:0.5,max:3,value:1}]，表达式可用 x、a、b、c、d、pi、e。复杂互动才用 {"t":"view","kind":"html","title":"演示","alt":"观察任务","html":"简短自包含 HTML"}，不访问网络。给一个可以操作和观察的量。',
  '确需逐步对照原图可用 kind:"steps"，svg 为共享图形，steps:[{md:"说明"}]，用 data-step="2" 控制图中元素出现，用 data-visual-step="2" 将部位连到第二步。不同条件的数值比较用 kind:"chart"、xLabel、yLabel、points:[[0,1],[1,2]] 及 note；不要编造观测数据。',
].join('\n');

export function extensionVisualInstruction(question,action){
  if(visualsDisabled(action,question)||!visualInstructionFor(question))return '';
  return [
    '【延伸配图】由你根据教学价值决定要不要配图。纯文字已经能讲清就不发图。确实能帮助观察时再选形式：空间和机制可用示意图，变化用可播放动画，数量比较用数据图，实际外观可用公开照片。可只配一张，或为不同关系各画一张，最多两处。图沿用正文中的对象、术语、数值和条件，不用文字框代替对象，不改写或缩短正文。',
    '只有明确要配在首段的图，且对象和关键条件已确定，才可提前发完整 JSON 行。可作为首行 {"t":"visual","kind":"auto","early":true,"brief":"具体对象、与正文统一的公式或坐标、变化条件和观察目标"}。绘图可以在后台与正文并行，等首段完成，页面才在这段后显示图。给其他段落配图时，在对应段落后发普通 visual 行。约束尚未确定时，正文照常开始。无需为首图重发占位或等待绘制。',
    '能本机绘制时，把短数据规格放在首图行的 spec 里，不发绘图请求。例如 {"t":"visual","early":true,"kind":"auto","spec":{"kind":"plot","title":"曲线与参数","x":[-3,3],"curves":[{"expr":"a*x^2"}],"controls":[{"id":"a","label":"曲率系数","min":0.5,"max":2,"value":1}],"animate":"a"}}。仅需滑块时省略 animate；需要播放时填写已有控件的 id。向量和几何可用 space 的坐标、矢量、线段、平面顶点；双画面或位置联动可用 scene 的 panels、items、controls 和 keyframes。规格使用题设或正文明确说明的示意参数，不补造题中缺失的数据。',
    '复杂图用 brief，kind 可为 drawing、animation、interactive 或 auto；如 {"t":"visual","kind":"interactive","brief":"实际对象、已知关系和可调量"}。可在相关段落后直接输出受支持的 view。只画题意需要的图，同一图只发一次。用户明确只要图或动画时，可以直接输出 view 或一条明确的 visual 图意，无需补正文来占位。',
  ].join('\n');
}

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
    '优先本机绘制，不输出依赖 CDN、远程字体或第三方脚本的 HTML。多画面每个面板都必须包含在本面板坐标范围内的实质图形，标题和控件不能代替画面。动画第一帧就画出对象，播放后图形确实变化，且能暂停。',
    '原问题：' + trim(qa.q, 1800),
    '现有回答：\n' + list(qa.blocks).filter(block=>block.t==='text').map(block=>block.md).join('\n').slice(0,3200),
    brief ? '绘图重点：' + trim(brief,650) : '',
  ].filter(Boolean).join('\n\n');
}

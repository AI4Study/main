export const TECHNICAL_DISCIPLINE_CATEGORIES=['science','engineering'];
export const HUMANITIES_DISCIPLINE_CATEGORIES=['humanities','business','medicine'];

export const DISCIPLINE_PROMPTS=[
 {id:'discipline-humanities',name:'文科共同方法',category:'humanities',description:'未命中具体小学科时使用；概念、文本、历史语境、规范判断与证据边界'},
 {id:'discipline-business',name:'商科共同方法',category:'business',description:'未命中具体小学科时使用；决策、约束、激励、风险、模型与证据边界'},
 {id:'discipline-philosophy',name:'小学科 · 哲学',category:'humanities',roles:['humanities','polity'],keywords:['哲学','伦理','道德','形而上','认识论','逻辑学','自由意志','义务论','功利主义','美德伦理','人格同一性','记忆判据','强制与正当'],description:'概念判据与循环定义、论证与反例、强制和正当性、责任与规范判断'},
 {id:'discipline-literature',name:'小学科 · 文学',category:'humanities',roles:['humanities','society'],keywords:['文学','小说','诗歌','诗人','散文','戏剧','叙事','文本细读','文学批评','作者意图','换喻','语域','语体','译本','译法'],description:'文本细读与竞争阐释、文学史、语言修辞、语域与翻译取舍'},
 {id:'discipline-history',name:'小学科 · 历史学',category:'humanities',roles:['humanities','society'],keywords:['历史','史料','朝代','史学','古代','近代史','现代史','考古','出土','古dna'],description:'时序与历史语境、史料独立性、考古指标与材料边界、历史因果解释'},
 {id:'discipline-art',name:'小学科 · 艺术学',category:'humanities',roles:['humanities','society'],keywords:['艺术','绘画','音乐','美术','电影','影像','设计','审美','舞蹈','书法','音色','音区','音域','移调'],description:'媒介与形式、音乐参数与听感、艺术史语境与审美评价标准'},
 {id:'discipline-law',name:'小学科 · 法学',category:'humanities',roles:['humanities','polity'],keywords:['法学','法律','法条','立法','司法','执法','合同','侵权','刑法','民法','宪法','诉讼','合法','违法'],description:'法域与法律渊源、构成要件、程序救济和现行法边界'},
 {id:'discipline-politics',name:'小学科 · 政治学',category:'humanities',roles:['humanities','polity'],keywords:['政治学','政治','政府','国家','权力','制度','公共政策','治理','选举','民主','官僚','行政','政党'],description:'行动者、制度、权力、集体行动与比较证据'},
 {id:'discipline-sociology',name:'小学科 · 社会学',category:'humanities',roles:['humanities','society'],keywords:['社会学','社会文化','社会结构','社会分层','社会组织','社会网络','群体','社区','阶层','城市化','社会流动','越轨'],description:'微观中观宏观、关系网络、社会结构、抽样与因果边界'},
 {id:'discipline-ethnology',name:'小学科 · 民族学',category:'humanities',roles:['humanities','society'],keywords:['民族学','民族','族群','田野调查','亲属制度','部落','人类学','民族文化'],description:'族群边界、田野材料、文化语境、内部差异与反本质主义'},
 {id:'discipline-marxism',name:'小学科 · 马克思主义理论',category:'humanities',roles:['humanities','polity','economy','society'],keywords:['马克思','马克思主义','资本论','剩余价值','阶级斗争','生产方式','意识形态','异化','历史唯物主义','政治经济学'],description:'文本与历史语境、社会关系、矛盾机制及经典引用边界'},
 {id:'discipline-education',name:'小学科 · 教育学',category:'humanities',roles:['humanities','polity','society'],keywords:['教育学','教育','课程','教师','学生','学校','课堂教学','教学设计','教育政策','学习理论','教学法','形成性评价','小组作业','个体问责'],description:'学习目标、教学活动与反馈、评价公平、学习困难及干预机制'},
 {id:'discipline-psychology',name:'小学科 · 心理学',category:'humanities',roles:['humanities','society'],keywords:['心理学','心理','认知','情绪','人格','动机','记忆','注意','行为主义','精神分析','临床心理'],description:'心理构念、研究设计、测量、证据强度与非诊断边界'},
 {id:'discipline-geography',name:'小学科 · 地理学',category:'humanities',roles:['humanities','society'],keywords:['地理','地理学','人文地理','自然地理','城市地理','经济地理','人口地理','区域','空间','景观','地图','遥感','gis'],description:'空间尺度、人地关系、地图与空间数据、区域比较及反环境决定论'},
 {id:'discipline-economics',name:'小学科 · 经济学',category:'business',roles:['humanities','economy'],keywords:['经济学','经济','市场','价格','供给','需求','边际','弹性','通胀','失业','gdp','宏观','微观','福利','外部性','垄断','稀缺'],description:'稀缺与机会成本、边际分析、模型假设、因果和福利评价'},
 {id:'discipline-finance',name:'小学科 · 金融学',category:'business',roles:['humanities','economy'],keywords:['金融学','金融','货币','利率','债券','股票','投资','资产','风险溢价','银行','资本结构','衍生品'],description:'现金流、时间价值、风险收益、估值假设与不确定性'},
 {id:'discipline-public-finance',name:'小学科 · 财政学',category:'business',roles:['humanities','economy'],keywords:['财政学','财政','税收','税率','税基','预算','公共支出','政府债务','转移支付','社会保障','公共品'],description:'公共收支、税收归宿、预算约束、分配和代际影响'},
 {id:'discipline-international-trade',name:'小学科 · 国际经济与贸易',category:'business',roles:['humanities','economy'],keywords:['国际经济与贸易','国际贸易','贸易','关税','进出口','比较优势','汇率','国际收支','贸易壁垒','wto','全球价值链'],description:'比较优势、贸易政策、价值链、国际收支和分配后果'},
 {id:'discipline-mathematics',name:'小学科 · 数学',category:'science',roles:['science','principle','mechanism','making'],keywords:['数学','数理逻辑','证明论','递归论','模型论','集合论','数论','线性代数','代数','群论','域论','李群','李代数','环论','模论','范畴论','同调','几何','拓扑','微分','积分','级数','函数论','常微分','偏微分','动力系统','泛函分析','数值','优化','概率','随机过程','马尔可夫','统计','假设检验','回归','贝叶斯','时间序列','运筹','线性规划','非线性规划','动态规划','组合','排队论','博弈论','图论','决策论','离散数学','模糊数学','数值仿真','控制稳定性','传递函数'],description:'结构、证明、连续与离散模型、数值与统计方法'},
 {id:'discipline-physics',name:'小学科 · 物理',category:'science',roles:['science','principle','mechanism','making'],keywords:['物理','量子','统计物理','量子场论','弦论','引力','宇宙学','粒子','原子核','核反应','原子','分子光谱','冷原子','等离子体','聚变','凝聚态','超导','磁性','半导体','低维材料','表面与界面','软物质','拓扑物态','声学','超声','次声','光学','激光','光谱','电磁','微波','天线','电波','精密测量','纳米','电路','电阻','电容','电感','热学','热传导','热阻','散热','寄生电容','器件带宽'],description:'自然现象、尺度、守恒、相互作用与可测变量'},
 {id:'discipline-chemistry',name:'小学科 · 化学',category:'science',roles:['science','principle','mechanism','making'],keywords:['化学','无机','配位','固体无机','超分子','色谱','质谱','电化学','有机合成','金属有机','不对称催化','手性','催化','热力学','动力学','光化学','结构化学','高分子','聚合物','绿色化学','放射化学','腐蚀','电池','材料合成'],description:'组成与结构、反应机理、热力学、动力学和表征'},
 {id:'discipline-biology',name:'小学科 · 生物',category:'science',roles:['science','principle','mechanism','making'],keywords:['生物','植物','动物','生理','水生','微生物','病毒','神经','遗传','基因','表观遗传','发育','干细胞','细胞','蛋白质','酶','生物膜','生物信息','计算生物','进化','生物传感','生物相容性'],description:'分子、细胞、个体及群体层次，生理、调控与适应'},
 {id:'discipline-computing-engineering',name:'小学科 · 计算机与信息工程',category:'engineering',roles:['science','principle','mechanism','making'],keywords:['计算机与信息工程','计算机工程','软件工程','信息工程','通信协议','数据管线','存储系统','计算机网络','实时推理','算法复杂度','系统吞吐','端到端延迟','信道编码'],description:'算法与数据、软件与计算机系统、信息传输与网络，关注复杂度、延迟、吞吐和可靠性'},
 {id:'discipline-electronic-engineering',name:'小学科 · 电子与光电工程',category:'engineering',roles:['science','principle','mechanism','making'],keywords:['电子与光电工程','电子工程','光电工程','光电探测','信号链','放大电路','模拟电路','数字电路','器件带宽','寄生电容','光耦合','成像系统','功耗预算'],description:'电路、电子器件、光电器件、成像与测量，关注带宽、噪声、功耗、耦合和公差'},
 {id:'discipline-mechanical-engineering',name:'小学科 · 机械与控制工程',category:'engineering',roles:['science','principle','mechanism','making'],keywords:['机械与控制工程','机械工程','控制工程','机械设计','结构强度','反馈控制','控制器','闭环控制','执行器','热管理','散热片','换热器','机械加工','有限元仿真'],description:'结构与机构、热流体、动力与控制、机械制造，关注载荷、温升、稳定性、公差和工况'},
 {id:'discipline-materials-engineering',name:'小学科 · 材料与化工工程',category:'engineering',roles:['science','principle','mechanism','making'],keywords:['材料与化工工程','材料工程','化学工程','化工工程','热处理','界面失效','循环寿命','疲劳失效','反应器','工艺放大','传质系数','工艺窗口','材料选型','涂层寿命'],description:'材料选型、结构与性能、化工过程与放大，关注工艺窗口、传热传质、寿命和质量稳定性'},
 {id:'discipline-medicine',name:'小学科 · 医科',category:'medicine',roles:['medicine'],keywords:['医科','医学','临床','症状','疾病','诊断','治疗','用药','药物','药理','病理','解剖','免疫','感染','肿瘤','心血管','糖尿病','高血压','手术','流行病','公共卫生','营养学','精神医学','心理危机','自伤','自杀','急救','急诊','疫苗','抗生素','副作用','体检','化验','医学影像','康复医学'],description:'基础医学、临床医学、药学、诊断、预防、心理与行为健康及医学交叉；先声明 AI 生成内容不完全可信，再筛选细分学科给参考式建议'},
];

export function branchDisciplines(text='',category,limit=3){
 const source=String(text).toLowerCase();
 const categories=Array.isArray(category)?category:category?[category]:null;
 return DISCIPLINE_PROMPTS.map((discipline,index)=>{
  if(!discipline.roles||(categories&&!categories.includes(discipline.category)))return null;
  const hits=discipline.keywords.filter(keyword=>source.includes(keyword));
  if(!hits.length)return null;
  return {discipline,index,count:hits.length,longest:Math.max(...hits.map(keyword=>keyword.length))};
 }).filter(Boolean).sort((a,b)=>b.count-a.count||b.longest-a.longest||a.index-b.index).slice(0,limit).map(({discipline})=>discipline);
}

export function disciplinePromptIds(roleId,text=''){
 if(roleId==='medicine')return branchDisciplines(text,['medicine'],2).map(discipline=>discipline.id);
 const scienceRole=['science','principle','mechanism','making'].includes(roleId);
 if(scienceRole)return branchDisciplines(text,TECHNICAL_DISCIPLINE_CATEGORIES,2).map(discipline=>discipline.id);
 if(!['humanities','polity','economy','society'].includes(roleId))return [];
 const source=String(text).toLowerCase();
 const matches=DISCIPLINE_PROMPTS.filter(d=>d.roles?.includes(roleId)&&d.keywords.some(k=>source.includes(k))).slice(0,2);
 const categories=matches.length?[...new Set(matches.map(d=>d.category))]:[roleId==='economy'?'business':'humanities'];
 return [...categories.map(category=>'discipline-'+category),...matches.map(d=>d.id)];
}

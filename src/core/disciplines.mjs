export const DISCIPLINE_PROMPTS=[
 {id:'discipline-humanities',name:'文科共同方法',category:'humanities',description:'未命中具体小学科时使用；概念、文本、历史语境、规范判断与证据边界'},
 {id:'discipline-business',name:'商科共同方法',category:'business',description:'未命中具体小学科时使用；决策、约束、激励、风险、模型与证据边界'},
 {id:'discipline-philosophy',name:'小学科 · 哲学',category:'humanities',roles:['humanities','polity'],keywords:['哲学','伦理','道德','形而上','认识论','逻辑学','自由意志','义务论','功利主义','美德伦理'],description:'概念区分、论证重构、反例、规范标准与思想实验边界'},
 {id:'discipline-literature',name:'小学科 · 文学',category:'humanities',roles:['humanities','society'],keywords:['文学','小说','诗歌','诗人','散文','戏剧','叙事','文本细读','文学批评','作者意图'],description:'文本细读、叙述与形式、文学史语境及竞争解释'},
 {id:'discipline-history',name:'小学科 · 历史学',category:'humanities',roles:['humanities','society'],keywords:['历史','史料','朝代','史学','古代','近代史','现代史','考古'],description:'时序、史料批判、历史语境、因果解释与避免时代错置'},
 {id:'discipline-art',name:'小学科 · 艺术学',category:'humanities',roles:['humanities','society'],keywords:['艺术','绘画','音乐','美术','电影','影像','设计','审美','舞蹈','书法'],description:'媒介与形式、艺术史语境、接受和审美评价标准'},
 {id:'discipline-law',name:'小学科 · 法学',category:'humanities',roles:['humanities','polity'],keywords:['法学','法律','法条','立法','司法','执法','合同','侵权','刑法','民法','宪法','诉讼','合法','违法'],description:'法域与法律渊源、构成要件、程序救济和现行法边界'},
 {id:'discipline-politics',name:'小学科 · 政治学',category:'humanities',roles:['humanities','polity'],keywords:['政治学','政治','政府','国家','权力','制度','公共政策','治理','选举','民主','官僚','行政','政党'],description:'行动者、制度、权力、集体行动与比较证据'},
 {id:'discipline-sociology',name:'小学科 · 社会学',category:'humanities',roles:['humanities','society'],keywords:['社会学','社会文化','社会结构','社会分层','社会组织','社会网络','群体','社区','阶层','城市化','社会流动','越轨'],description:'微观中观宏观、关系网络、社会结构、抽样与因果边界'},
 {id:'discipline-ethnology',name:'小学科 · 民族学',category:'humanities',roles:['humanities','society'],keywords:['民族学','民族','族群','田野调查','亲属制度','部落','人类学','民族文化'],description:'族群边界、田野材料、文化语境、内部差异与反本质主义'},
 {id:'discipline-marxism',name:'小学科 · 马克思主义理论',category:'humanities',roles:['humanities','polity','economy','society'],keywords:['马克思','马克思主义','资本论','剩余价值','阶级斗争','生产方式','意识形态','异化','历史唯物主义','政治经济学'],description:'文本与历史语境、社会关系、矛盾机制及经典引用边界'},
 {id:'discipline-education',name:'小学科 · 教育学',category:'humanities',roles:['humanities','polity','society'],keywords:['教育学','教育','课程','教师','学生','学校','课堂教学','教学设计','教育政策','学习理论','教学法'],description:'学习目标、活动与反馈、评价、公平和教育研究证据'},
 {id:'discipline-psychology',name:'小学科 · 心理学',category:'humanities',roles:['humanities','society'],keywords:['心理学','心理','认知','情绪','人格','动机','记忆','注意','行为主义','精神分析','临床心理'],description:'心理构念、研究设计、测量、证据强度与非诊断边界'},
 {id:'discipline-geography',name:'小学科 · 地理学',category:'humanities',roles:['humanities','society'],keywords:['地理','地理学','人文地理','自然地理','城市地理','经济地理','人口地理','区域','空间','景观','地图','遥感','gis'],description:'空间尺度、人地关系、地图与空间数据、区域比较及反环境决定论'},
 {id:'discipline-economics',name:'小学科 · 经济学',category:'business',roles:['humanities','economy'],keywords:['经济学','经济','市场','价格','供给','需求','边际','弹性','通胀','失业','gdp','宏观','微观','福利','外部性','垄断','稀缺'],description:'稀缺与机会成本、边际分析、模型假设、因果和福利评价'},
 {id:'discipline-finance',name:'小学科 · 金融学',category:'business',roles:['humanities','economy'],keywords:['金融学','金融','货币','利率','债券','股票','投资','资产','风险溢价','银行','资本结构','衍生品'],description:'现金流、时间价值、风险收益、估值假设与不确定性'},
 {id:'discipline-public-finance',name:'小学科 · 财政学',category:'business',roles:['humanities','economy'],keywords:['财政学','财政','税收','税率','税基','预算','公共支出','政府债务','转移支付','社会保障','公共品'],description:'公共收支、税收归宿、预算约束、分配和代际影响'},
 {id:'discipline-international-trade',name:'小学科 · 国际经济与贸易',category:'business',roles:['humanities','economy'],keywords:['国际经济与贸易','国际贸易','贸易','关税','进出口','比较优势','汇率','国际收支','贸易壁垒','wto','全球价值链'],description:'比较优势、贸易政策、价值链、国际收支和分配后果'},
 {id:'discipline-mathematics',name:'小学科 · 数学',category:'science',roles:['science','principle','mechanism','making'],keywords:['数学','数理逻辑','证明论','递归论','模型论','集合论','数论','线性代数','代数','群论','域论','李群','李代数','环论','模论','范畴论','同调','几何','拓扑','微分','积分','级数','函数论','常微分','偏微分','动力系统','泛函分析','数值','优化','概率','随机过程','马尔可夫','统计','假设检验','回归','贝叶斯','时间序列','运筹','线性规划','非线性规划','动态规划','组合','排队论','博弈论','图论','决策论','离散数学','模糊数学'],description:'题目所给数学分支体系原文'},
 {id:'discipline-physics',name:'小学科 · 物理',category:'science',roles:['science','principle','mechanism','making'],keywords:['物理','量子','统计物理','量子场论','弦论','引力','宇宙学','粒子','原子核','核反应','原子','分子光谱','冷原子','等离子体','聚变','凝聚态','超导','磁性','半导体','低维材料','表面与界面','软物质','拓扑物态','声学','超声','次声','光学','激光','光谱','电磁','微波','天线','电波','精密测量','纳米','电路','电阻','电容','电感'],description:'题目所给物理分支体系原文'},
 {id:'discipline-chemistry',name:'小学科 · 化学',category:'science',roles:['science','principle','mechanism','making'],keywords:['化学','无机','配位','固体无机','超分子','色谱','质谱','电化学','有机合成','金属有机','不对称催化','手性','催化','热力学','动力学','光化学','结构化学','高分子','聚合物','绿色化学','放射化学'],description:'题目所给化学分支体系原文'},
 {id:'discipline-biology',name:'小学科 · 生物',category:'science',roles:['science','principle','mechanism','making'],keywords:['生物','植物','动物','生理','水生','微生物','病毒','神经','遗传','基因','表观遗传','发育','干细胞','细胞','蛋白质','酶','生物膜','生物信息','计算生物','进化'],description:'题目所给生物分支体系原文'},
];

export function branchDisciplines(text='',category,limit=3){
 const source=String(text).toLowerCase();
 return DISCIPLINE_PROMPTS.map((discipline,index)=>{
  if(!discipline.roles||(category&&discipline.category!==category))return null;
  const hits=discipline.keywords.filter(keyword=>source.includes(keyword));
  if(!hits.length)return null;
  return {discipline,index,count:hits.length,longest:Math.max(...hits.map(keyword=>keyword.length))};
 }).filter(Boolean).sort((a,b)=>b.count-a.count||b.longest-a.longest||a.index-b.index).slice(0,limit).map(({discipline})=>discipline);
}

export function disciplinePromptIds(roleId,text=''){
 const scienceRole=['science','principle','mechanism','making'].includes(roleId);
 if(!scienceRole&&!['humanities','polity','economy','society'].includes(roleId))return [];
 const source=String(text).toLowerCase();
 const matches=DISCIPLINE_PROMPTS.filter(d=>d.roles?.includes(roleId)&&d.keywords.some(k=>source.includes(k))).slice(0,2);
 if(scienceRole)return matches.map(d=>d.id);
 const categories=matches.length?[...new Set(matches.map(d=>d.category))]:[roleId==='economy'?'business':'humanities'];
 return [...categories.map(category=>'discipline-'+category),...matches.map(d=>d.id)];
}

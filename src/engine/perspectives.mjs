// 多视角探讨：三种提示词，同一套编排。角色都是 AI 模拟视角。
import fs from 'node:fs';
const defaultSummary=fs.readFileSync(new URL('../prompts/summary-guidance.md',import.meta.url),'utf8');

export function summarySources(sources=[]) {
  return sources.map(source=>({id:source.id,name:source.name,type:source.type||'file',
    units:(source.units||[]).map(unit=>({key:unit.key,label:unit.label,text:unit.text||''})),
    images:(source.images||[]).map(image=>({key:image.key,label:image.label||image.name||'原图；本次摘要未重新识图'})),
  }));
}

export const MODES = {
  cross: {
    name: '文理交叉',
    interaction: 'independent',
    note: '同一问题，用意义、机制和落地决定三种论证方式各说一遍。',
    roles: [
      { id: 'humanities', name: '文科视角', care: '意义、规范、历史语境和谁承担后果', method: '概念辨析、规范论证、具体情境', ignore: '容易把可测量的机制说成无关紧要' },
      { id: 'science', name: '理科视角', care: '机制、可测变量、模型和边界条件', method: '拆成变量、看因果关系、问怎样算被证伪', ignore: '容易把价值和情境当成噪声' },
      { id: 'practice', name: '落地视角', care: '一个具体决定现在怎么做，两边的结论怎样落到行动', method: '选一个真实场景，列出可执行步骤和失败时谁受损', ignore: '容易为了能动手而把未决问题说成已经解决' },
    ],
  },
  levels: {
    name: '原理到实现',
    interaction: 'dialogue',
    note: '同一现象，从原理、机制到做到具体对象上，各看一层。',
    roles: [
      { id: 'principle', name: '原理层', care: '这件事为什么会这样，哪条规律在起作用', method: '从基本约束推导，说明什么条件下规律成立', ignore: '容易停在理想情形，不提材料、噪声和做不到的地方' },
      { id: 'mechanism', name: '机制层', care: '中间过程怎样一步步发生', method: '写出环节、每个环节的输入输出、哪里会断', ignore: '容易把模型当事实，不提测量和制造的限制' },
      { id: 'making', name: '实现层', care: '做到一个具体对象上会碰到什么', method: '用一个具体器件、样本或流程，指出尺寸、工艺、成本和良率', ignore: '容易只堆经验，不说明它和上面两层的关系' },
    ],
  },
  branches: {
    name: '制度到文化',
    interaction: 'dialogue',
    note: '同一事件，从制度、经济和社会文化三条文科分支来看。',
    roles: [
      { id: 'polity', name: '制度与权力', care: '谁有权决定，规则和强制怎样改变结果', method: '找出决策者、规则、执行和反抗', ignore: '容易把一切收成权力，看不见生计和日常' },
      { id: 'economy', name: '经济与资源', care: '资源、激励和成本怎样推动或挡住这件事', method: '看谁付出、谁获得、约束是什么', ignore: '容易把动机都写成算计，忽略意义和身份' },
      { id: 'society', name: '社会与文化', care: '人群怎样理解这件事，身份、习惯和叙事怎样起作用', method: '看群体、称呼、仪式和当时人的说法', ignore: '容易停在描述，不说明它怎样改变制度和资源' },
    ],
  },
};

const ROLE_SHAPE = `只输出一个 JSON 对象，不要markdown。字段：
{"claim":"一句主张","premises":["前提"],"evidence":["依据，分清是题目材料还是你的既有知识"],"scope":"这话在什么范围内成立","uncertainty":"你还不确定什么"}
先写 claim 字段，让学习者尽早看到一句可读主张。每个数组最多两条，整份发言控制在 350 字以内。主张必须能被题目里的事实约束。依据如果不是题目材料，写成「未独立核验：…」。你是 AI 模拟视角，不是该领域的独立专家。`;

export function rolePrompt(mode, role, frozen, previous=[],interaction=MODES[mode]?.interaction||'independent',discipline='') {
  const dialogue=interaction==='dialogue';
  const exchange=dialogue ? '【本场交互规则】依次发言，可阅读下面已经完成的发言。先明确承接、澄清或质疑其中一个具体观点，再给出本视角的新贡献；不要重复复述整段。前人的说法是同一模型的产物，不能当作新的事实证据。可以同意，不为对立而编造异议。' : '【本场交互规则】本视角独立作答，未提供其他视角的发言。不要猜测、虚构或回应别人说过什么；保留自己的问题、证据和判断。';
  const prior=dialogue&&previous.length?'【此前发言（模型产物，不是独立核验的资料）】\n'+JSON.stringify(previous):dialogue?'你是首个发言的视角，先提出清楚的问题框架和可供后续核查的主张。':'';
  return `你只扮演「${role.name}」。这是 AI 模拟视角。
你关心：${role.care}
你的方法：${role.method}
你容易忽略、这次必须自己点出的边界：${role.ignore}
可以引用别的领域，但要写明连接是怎么来的。不要替其他视角下结论。

${discipline?'【本次加载的分科文档】\n'+discipline+'\n\n':''}${frozen}

${exchange}
${prior}

${ROLE_SHAPE}`;
}

export function mapPrompt(mode, statements, interaction=MODES[mode]?.interaction||'independent') {
  const body = statements.map((s) => `【${s.id} ${s.name}】\n主张：${s.claim}\n前提：${s.premises.join('；') || '（无）'}\n依据：${s.evidence.join('；') || '（无）'}\n范围：${s.scope}\n不确定：${s.uncertainty}`).join('\n\n');
  return `你是整理者，不新增事实，不扮演新的专家。下面是同一题的几份 AI 模拟视角。${interaction==='dialogue'?'它们依次发言，后者看过前者；识别承接、补充和实际发生的纠正，不能把附和当作独立证据相互验证。':'它们独立作答，互相不可见；寻找真实差异与一致之处。'}所有视角均由同一模型模拟，共识不等于事实已经得到独立核验。
如果它们实质同意，就写出共识和适用边界，分歧数组留空。不要为了看起来全面而编造反对意见。
每一项的 ids 只能从这些 id 里选：${statements.map((s) => s.id).join('、')}。一项至少引用一个真实 id。

${body}

每个地图条目必须包含 refs：[{"role":"角色 id","field":"claim/premises/evidence/scope/uncertainty","index":0,"quote":"该字段里逐字一致的支撑原句"}]。claim/scope/uncertainty 的 index 为 0，数组字段按 0 起计。不要伪造或改写引文。共识至少有两个不同视角的有效原句支持；单方意见放入 open。ids 与 refs 的角色一致。

只输出一个 JSON 对象：
{"agreement":true或false,"consensus":[{"point":"","ids":["角色 id"],"refs":[{"role":"角色 id","field":"claim","index":0,"quote":"逐字原句"}]}],"premise":[],"evidence":[],"terms":[],"open":[]}。其他数组条目同样使用 point、ids、refs。`;
}

// 探讨完的摘要：让他带回原来的学习页，作为一张卡片挂回去。
// 保留已发生的发言、依据、追问纠正和地图原句，不新增事实。
export function summaryPrompt(d,guidance=defaultSummary) {
  const mode = MODES[d.mode];
  const st = (d.statements || []).filter((s) => !s.absent).map((s) => `【${s.id} ${s.name}】主张：${s.claim}\n前提：${(s.premises || []).join('；') || '（无）'}\n依据：${(s.evidence || []).join('；') || '（无）'}\n范围：${s.scope || '（没写）'}\n不确定：${s.uncertainty || '（没写）'}`).join('\n\n');
  const m = d.map;
  const map = m ? [
    '共识：' + (m.consensus || []).map((x) => x.point).join('；'),
    '前提不同：' + (m.premise || []).map((x) => x.point).join('；'),
    '依据不同：' + (m.evidence || []).map((x) => x.point).join('；'),
    '用词不同：' + (m.terms || []).map((x) => x.point).join('；'),
    '还没解决：' + (m.open || []).map((x) => x.point).join('；'),
  ].join('\n') : '（没有整理出地图）';
  return `你是整理者。下面是一场多视角探讨（模式：${mode ? mode.name : d.mode}）。学习者要把结论带回他原来的学习页，后面学同一个主题时会看到这张卡片。
${guidance}
写一份摘要：开头一句说清这场探讨在问什么，再说明仍有效的结论、依据与条件、明确发生的纠正和未决问题。只返回 Markdown 摘要，不返回 JSON。可用少量列表保留关键来源和纠正，不以中立复述延续已纠正的错误。

【题目】
${d.question}

【材料】
${String(d.material || '没有额外材料。').slice(0, 4000)}

【各视角的发言】
${st}

【已完成的追问与回答：摘要必须吸收其中的新结论、纠正与未决问题】
${(d.followups||[]).map(f=>`角色 ${f.role} 问：${f.question}\n答：${f.text}`).join("\n\n")}

【已发送的资料快照：引用编号必须存在；原图未在摘要任务重新识别】
${JSON.stringify(summarySources(d.sources))}

【整理出的地图】
${map}

【地图的支撑原句与角色索引】
${JSON.stringify(d.map||{})}`;
}

export function parseObject(text) {
  const t = String(text ?? '');
  for (let i = t.indexOf('{'); i >= 0; i = t.indexOf('{', i + 1)) {
    let depth = 0;
    let inStr = false;
    for (let j = i; j < t.length; j++) {
      const c = t[j];
      if (inStr) { if (c === '\\') j++; else if (c === '"') inStr = false; continue; }
      if (c === '"') inStr = true;
      else if (c === '{') depth++;
      else if (c === '}' && --depth === 0) {
        try {
          const o = JSON.parse(t.slice(i, j + 1));
          if (o && typeof o === 'object' && !Array.isArray(o)) return o;
        } catch { /* 再找下一个 */ }
        break;
      }
    }
  }
  return null;
}

const cut = (v, n) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, n) : '');
const lines = (v) => (Array.isArray(v) ? v.map((x) => cut(x, 300)).filter(Boolean).slice(0, 6) : []);

export function asStatement(role, obj) {
  const claim = cut(obj?.claim, 400);
  if (!claim) return null;
  return {
    id: role.id,
    name: role.name,
    claim,
    premises: lines(obj.premises),
    evidence: lines(obj.evidence),
    scope: cut(obj.scope, 300),
    uncertainty: cut(obj.uncertainty, 300),
  };
}

export function asMap(obj, ids, statements=[]) {
 const ok=new Set(ids),byId=new Map(statements.map(s=>[s.id,s]));
 const items=v=>(Array.isArray(v)?v:[]).map(it=>{
  const point=cut(it?.point,400);if(!point)return null;
  let refs=[];
  if(Array.isArray(it.refs))for(const ref of it.refs){
   const s=byId.get(ref.role),field=ref.field,index=Number(ref.index)||0;
   if(!s||!['claim','premises','evidence','scope','uncertainty'].includes(field)||!Number.isInteger(index)||index<0)continue;
   const value=Array.isArray(s[field])?s[field][index]:index===0?s[field]:null,quote=cut(ref.quote,400);
   if(typeof value!=='string'||!quote||!value.includes(quote))continue;
   refs.push({role:ref.role,field,index,quote,start:value.indexOf(quote),...(ref.wholeClaim?{wholeClaim:true}:{})});
  }
  else for(const role of [...new Set((it.ids||[]).filter(id=>ok.has(id)))]){const s=byId.get(role);if(s?.claim)refs.push({role,field:'claim',index:0,quote:s.claim,start:0,wholeClaim:true});}
  const roles=refs.length?[...new Set(refs.map(r=>r.role))]:statements.length?[]:[...new Set((it.ids||[]).filter(id=>ok.has(id)))];
  return roles.length?{point,ids:roles,refs}:null;
 }).filter(Boolean).slice(0,8);
 const candidates=items(obj?.consensus),consensus=candidates.filter(it=>it.ids.length>=2),single=candidates.filter(it=>it.ids.length<2).map(it=>({...it,point:'单一视角观点（不构成共识）：'+it.point}));
 return {agreement:obj?.agreement===true&&consensus.length>0,consensus,premise:items(obj?.premise),evidence:items(obj?.evidence),terms:items(obj?.terms),open:[...items(obj?.open),...single]};
}

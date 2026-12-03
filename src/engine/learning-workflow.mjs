const list = value => Array.isArray(value) ? value : [];

export function answerExcerpt(qa, limit = 1200) {
  return list(qa?.blocks).map(block => {
    if (block.t === 'text') return block.md;
    if (block.t === 'view') {
      return [block.title, block.alt, ...list(block.steps).map(step => step.md || step.say)].filter(Boolean).join(' · ');
    }
    return '';
  }).filter(Boolean).join('\n').slice(0, limit);
}

export function retainedContext(qas, question, currentThread) {
  const heads = new Map();
  const byId = new Map(qas.map(qa => [qa.id, qa]));
  for (const qa of qas) if (qa.thread && !heads.has(qa.thread)) heads.set(qa.thread, qa);
  function eligible(qa) {
    if (!qa.thread || qa.retention === 'temporary') return qa.retention !== 'temporary';
    const checked = new Set();
    for (let thread = qa.thread; thread && !checked.has(thread);) {
      checked.add(thread);
      const head = heads.get(thread);
      if (!head || head.retention === 'temporary') return false;
      thread = byId.get(head.anchor?.qa || head.origin?.sourceQa)?.thread || head.origin?.sourceThread;
    }
    return true;
  }
  const terms = [...new Set(String(question).toLowerCase().match(/[a-z0-9]{2,}|[\u3400-\u9fff]/g) || [])];
  const memories = qas.flatMap(qa => {
    const summary = qa.kind === 'summary';
    if ((!eligible(qa) && !(summary && qa.retention==='kept')) || qa.generating || qa.interrupted || qa.lesson) return [];
    if (!summary && (!qa.thread || qa.thread === currentThread)) return [];
    const body = answerExcerpt(qa, summary ? 1200 : 550);
    if (!body) return [];
    const searchable = (qa.q + '\n' + body).toLowerCase();
    return [{ qa, body, summary, relevance: terms.filter(term => searchable.includes(term)).length }];
  });
  memories.sort((a, b) => Number(b.summary) - Number(a.summary) || b.relevance - a.relevance || String(b.qa.at).localeCompare(String(a.qa.at)));
  let left = 12000;
  const included = [];
  for (const item of memories) {
    const text = (item.summary ? '【已确认摘要】' : '【已保留分支问答】') + item.qa.q + '\n' + item.body;
    if (text.length + 2 > left) continue;
    included.push(text);
    left -= text.length + 2;
  }
  return included.length ? '【学习者保留供后续使用的成果】\n' + included.join('\n\n') : '';
}

const actions = {
  start: '先用一个小问题摸清学习者的起点。停下来等他回答，只给当前这一步必要的信息。',
  respond: '根据学习者的尝试指出具体卡点，调整难度。只推进一个可完成的小步骤，留一个需要他回应的检查点。',
  hint: '针对正在卡住的步骤给一条最小提示。保留答案，停下来让学习者再试一次。',
  next: '学习者选择跳过当前检查点。简短交代跳过处的要点，推进一个新步骤并停下来。',
  goal: '以学习者刚提出的目标为准，重选当前的第一个小步骤。先用一个简短的检查问题了解起点。',
};

export function guidedInstruction(action, goal) {
  if (!Object.hasOwn(actions, action)) return '';
  return '【循序渐进教学】当前目标：' + goal + '\n' + actions[action] +
    ' 只输出当前一步，依然使用回答格式的 JSON 行。文字简短，图解只用于当前一步。遇到练习时把完整解法留到学习者请求或作答之后。';
}

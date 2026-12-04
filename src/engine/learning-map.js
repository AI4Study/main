(() => {
  const list = value => Array.isArray(value) ? value : [];
  function build(answers, discussions) {
    const nodes = new Map();
    const incoming = new Map();
    const outgoing = new Map();
    const pairs = new Set();
    for (const answer of answers) {
      if (answer?.id) nodes.set('qa:'+answer.id,{key:'qa:'+answer.id,kind:'answer',answer,title:answer.q});
    }
    function discussion(record) {
      if (!record?.id) return '';
      const key = 'discussion:'+record.id;
      if (!nodes.has(key)) nodes.set(key,{key,kind:'discussion',discussion:record.id,title:record.question || '多视角讨论'});
      return key;
    }
    function link(from,to,label,note='') {
      if (!nodes.has(from) || !nodes.has(to) || from===to) return;
      const pair = from+'>'+to;
      if (pairs.has(pair)) return;
      pairs.add(pair);
      const relation = {from,to,label,note};
      if(!incoming.has(to))incoming.set(to,[]);
      if(!outgoing.has(from))outgoing.set(from,[]);
      incoming.get(to).push(relation);
      outgoing.get(from).push(relation);
    }
    const earlier = new Map();
    for (const rel of list(discussions)) {
      const point=discussion(rel);
      if(rel.qa)link('qa:'+rel.qa,point,'分叉成多视角讨论');
    }
    for (const qa of answers) {
      if (!qa?.id) continue;
      const key='qa:'+qa.id, page=qa.thread || '';
      const origin=qa.origin || {};
      const a=qa.anchor || {};
      const guide=qa.guideFigure;
      if(guide?.qa)link('qa:'+guide.qa,key,'从图解追问',guide.step ? '第 '+guide.step+' 步' : '');
      if(a.qa)link('qa:'+a.qa,key,'从选中的文字分支',a.text || '');
      if(qa.retell?.qa)link('qa:'+qa.retell.qa,key,'复述这条回答');
      if(origin.branchQa)link('qa:'+origin.branchQa,key,'把分支结论带回主线');
      if(origin.sourceQa)link('qa:'+origin.sourceQa,key,origin.quick?'从快速讲解继续':'从原问题分支',origin.quote || '');
      if(origin.discussionId)link(discussion({id:origin.discussionId,question:origin.quote}),key,qa.kind==='summary'?'把讨论摘要带回主线':'从讨论继续学');
      if(qa.near)link('qa:'+qa.near,key,'从课程笔记追问');
      if(earlier.has(page) && !qa.kind && !qa.lesson)link(earlier.get(page),key,'同一对话的下一问');
      if(!qa.generating && !qa.interrupted && !qa.kind && !qa.lesson)earlier.set(page,key);
    }
    return {nodes,incoming,outgoing};
  }
  window.LearningRelations = {build};
})();

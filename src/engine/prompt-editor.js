const teachingRules=new Map([
  ['guided-tutor','循序渐进教学'],
  ['answer-spec','图解讲解与复述'],
  ['cross-guidance','文理交叉探讨指导原则'],
  ['role-guidance','讨论视角规则'],
  ['moderator-guidance','主持人规则'],
  ['summary-guidance','摘要与纠错'],
]);
const disciplineGroups=[
  {label:'文科',categories:[['humanities','人文社科'],['business','商科']]},
  {label:'理科',category:'science'},
];

function section(title,className='settings-subsection') {
  const details=document.createElement('details');
  const summary=document.createElement('summary');
  details.className=className;
  summary.textContent=title;
  details.append(summary);
  return details;
}

async function request(body) {
  const response=await fetch('/api/desktop/prompts',body===undefined?{cache:'no-store'}:{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),
  });
  const data=await response.json();
  if(!response.ok||data.ok===false)throw Error(data.message||data.error||'规则操作未完成');
  return data.data;
}

function ruleEditor(prompt,title) {
  const rule=section(title,'settings-subsection settings-rule');
  rule.dataset.ruleId=prompt.id;
  if(prompt.id.startsWith('discipline-'))rule.dataset.disciplineId=prompt.id;
  const summary=rule.firstElementChild;
  const badge=document.createElement('small');
  badge.className='settings-rule-badge';
  badge.textContent='已定制';
  badge.hidden=!prompt.custom;
  summary.append(badge);

  rule.addEventListener('toggle',()=>{
    if(!rule.open||rule.querySelector('textarea'))return;
    const content=document.createElement('div');
    content.className='settings-rule-content';
    content.innerHTML='<p class="settings-rule-description"></p><label>规则内容<textarea rows="9"></textarea></label><div class="prompt-editor-actions"><button type="button" data-save>保存规则</button><button type="button" data-restore>恢复内置规则</button></div><p role="status"></p>';
    rule.append(content);
    const input=content.querySelector('textarea'),desc=content.querySelector('.settings-rule-description');
    const save=content.querySelector('[data-save]'),restore=content.querySelector('[data-restore]'),status=content.querySelector('[role="status"]');
    input.setAttribute('aria-label',title+'规则内容');
    input.value=prompt.content||'';
    desc.textContent=prompt.description||'';
    desc.hidden=!desc.textContent;
    input.addEventListener('input',()=>{status.textContent='有未保存的修改。';});
    async function persist(value) {
      input.disabled=save.disabled=restore.disabled=true;
      status.textContent='正在保存…';
      try{
        const saved=(await request({id:prompt.id,content:value})).find(item=>item.id===prompt.id);
        input.value=saved.content;
        badge.hidden=!saved.custom;
        status.textContent=value===null?'已恢复内置规则，下一次请求生效。':'已保存规则，下一次请求生效。';
      }catch(error){status.textContent=error.message;}
      finally{input.disabled=save.disabled=restore.disabled=false;}
    }
    save.addEventListener('click',()=>persist(input.value));
    restore.addEventListener('click',()=>persist(null));
  });
  return rule;
}

export function mountPromptEditor(host) {
  if(host.querySelector('[data-prompt-editor]'))return;
  const panel=section('学习与摘要规则','settings-section prompt-editor-settings');
  const disciplines=section('内置学科规则','settings-section prompt-editor-settings');
  panel.dataset.promptEditor='';
  disciplines.dataset.disciplineEditor='';
  const entries=[panel,disciplines].map(details=>{
    const body=document.createElement('div'),status=document.createElement('p');
    body.className='settings-rule-list';
    status.setAttribute('role','status');
    status.hidden=true;
    details.append(status,body);
    return {details,status,body};
  });
  host.append(panel,disciplines);

  function render(prompts) {
    const [teaching,discipline]=entries;
    teaching.body.replaceChildren(...prompts.filter(prompt=>teachingRules.has(prompt.id))
      .map(prompt=>ruleEditor(prompt,teachingRules.get(prompt.id))));
    const rules=category=>prompts.filter(prompt=>prompt.id.startsWith('discipline-')&&prompt.category===category)
      .map(prompt=>ruleEditor(prompt,prompt.name.replace('小学科 · ','')));
    discipline.body.replaceChildren(...disciplineGroups.map(group=>{
      const details=section(group.label);
      const list=document.createElement('div');
      list.className='settings-rule-list';
      if(group.categories)list.append(...group.categories.map(([category,label])=>{
        const child=section(label);
        const childList=document.createElement('div');
        childList.className='settings-rule-list';
        childList.append(...rules(category));
        child.append(childList);
        return child;
      }));
      else list.append(...rules(group.category));
      details.append(list);
      return details;
    }));
  }

  let loaded=false,loading=false;
  async function load() {
    if(loaded||loading)return;
    loading=true;
    for(const {status} of entries){status.hidden=false;status.textContent='正在读取规则…';}
    try{
      render(await request());
      loaded=true;
      for(const {status} of entries)status.hidden=true;
    }catch(error){
      for(const {status} of entries)status.textContent=error.message;
    }finally{loading=false;}
  }
  for(const {details} of entries)details.addEventListener('toggle',()=>{if(details.open)load();});
}

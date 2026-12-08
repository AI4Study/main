const teachingRules=new Map([
  ['learning-summary','学习与摘要规则'],
  ['response-presentation','正文表达与公式排版'],
  ['answer-spec','图解讲解与复述'],
  ['medical-safety','医科安全规则'],
]);
const disciplineGroups=[
  {label:'文科',category:'humanities'},
  {label:'商科',category:'business'},
  {label:'理科',category:'science'},
  {label:'工科',category:'engineering'},
  {label:'医科',category:'medicine'},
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
  badge.textContent=prompt.created?'自建':'已定制';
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
    if(prompt.readOnly){
      input.readOnly=true;
      content.querySelector('.prompt-editor-actions').remove();
      return;
    }
    if(prompt.created)restore.remove();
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
    if(!prompt.created)restore.addEventListener('click',()=>persist(null));
  });
  return rule;
}

export function mountPromptEditor(host) {
  if(host.querySelector('[data-prompt-editor]'))return;
  const panel=section('学习与摘要规则','settings-section prompt-editor-settings');
  const disciplines=section('内置学科规则','settings-section prompt-editor-settings');
  panel.dataset.promptEditor='';
  disciplines.dataset.disciplineEditor='';
  const disciplineNote=document.createElement('p');
  disciplineNote.className='settings-rule-description';
  disciplineNote.textContent='学科规则用于识别学科和子方向。模型怎样讲解、发言和摘要，可在「学习与摘要规则」里设置。';
  const createActions=document.createElement('div');
  createActions.className='prompt-editor-actions';
  const createButton=document.createElement('button');
  createButton.type='button';
  createButton.textContent='新建学科文档';
  createButton.disabled=true;
  createButton.setAttribute('aria-expanded','false');
  createActions.append(createButton);
  const createForm=document.createElement('form');
  createForm.className='settings-rule-content discipline-create-form';
  createForm.hidden=true;
  createForm.innerHTML=`<label>文档名称<input name="name" required maxlength="60"></label>
    <label>所属学科<select name="disciplineId" required></select></label>
    <label>适用主题<input name="topics" required maxlength="120" placeholder="用顿号分隔，例如 散热、热阻"></label>
    <label>分类说明<textarea name="content" required maxlength="40000" rows="6" placeholder="记录这个方向的范围，筛选根据名称和适用主题进行"></textarea></label>
    <div class="prompt-editor-actions"><button type="submit">创建文档</button><button type="button" data-cancel-create>取消</button></div>
    <p role="status"></p>`;
  const createStatus=document.createElement('p');
  createStatus.setAttribute('role','status');
  disciplines.append(disciplineNote,createActions,createForm,createStatus);
  const parentSelect=createForm.elements.namedItem('disciplineId');
  const catalogEntries=new Map();
  const displayName=prompt=>prompt.name.replace(/^小学科 · /,'');
  const categoryLabels=new Map(disciplineGroups.flatMap(group=>group.categories||[[group.category,group.label]]));
  function setFormOpen(open) {
    createForm.hidden=!open;
    createButton.setAttribute('aria-expanded',String(open));
    if(open){
      createStatus.textContent='';
      createForm.elements.namedItem('name').focus();
    }else createButton.focus();
  }
  createButton.addEventListener('click',()=>setFormOpen(createForm.hidden));
  createForm.querySelector('[data-cancel-create]').addEventListener('click',()=>setFormOpen(false));
  createForm.addEventListener('submit',async event=>{
    event.preventDefault();
    const values=Object.fromEntries(new FormData(createForm));
    const controls=[...createForm.elements];
    const status=createForm.querySelector('[role="status"]');
    controls.forEach(control=>{control.disabled=true;});
    createButton.disabled=true;
    status.textContent='正在创建…';
    try {
      const created=await request({action:'create-discipline',...values});
      const list=catalogEntries.get(created.disciplineId);
      const rule=ruleEditor(created,created.name);
      list.append(rule);
      for(let parent=list.parentElement;parent&&parent!==disciplines;parent=parent.parentElement){
        if(parent instanceof HTMLDetailsElement)parent.open=true;
      }
      createForm.reset();
      status.textContent='';
      setFormOpen(false);
      createStatus.textContent='已创建「'+created.name+'」。在讨论中点名可写《'+created.name+'》。';
      rule.open=true;
      rule.firstElementChild.focus();
    }catch(error){status.textContent=error.message;}
    finally{
      controls.forEach(control=>{control.disabled=false;});
      createButton.disabled=false;
    }
  });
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
    catalogEntries.clear();
    parentSelect.replaceChildren(new Option('选择所属学科',''));
    const optionGroups=new Map();
    for(const prompt of prompts.filter(item=>item.attachable)){
      if(!optionGroups.has(prompt.category)){
        const group=document.createElement('optgroup');
        group.label=categoryLabels.get(prompt.category);
        parentSelect.append(group);
        optionGroups.set(prompt.category,group);
      }
      optionGroups.get(prompt.category).append(new Option(displayName(prompt),prompt.id));
    }
    const rules=category=>prompts.filter(prompt=>!prompt.created&&prompt.id.startsWith('discipline-')&&prompt.category===category)
      .map(prompt=>{
        const editor=ruleEditor(prompt,displayName(prompt));
        if(!prompt.attachable)return editor;
        const holder=document.createElement('div');
        const list=document.createElement('div');
        list.className='custom-discipline-list';
        list.append(...prompts.filter(item=>item.created&&item.disciplineId===prompt.id)
          .map(item=>ruleEditor(item,item.name)));
        holder.append(editor,list);
        catalogEntries.set(prompt.id,list);
        return holder;
      });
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
    createButton.disabled=catalogEntries.size===0;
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

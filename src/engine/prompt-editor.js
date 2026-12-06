// Settings share the same editor across the workbench, learning and discussion.
// Keep document-generation protocols out of teaching settings. Their stored
// overrides stay compatible with the engine and are never deleted by this UI.
const teachingRules=new Map([
  ['guided-tutor','循序渐进教学'],
  ['answer-spec','图解讲解与复述'],
  ['role-guidance','讨论视角规则'],
  ['moderator-guidance','主持人规则'],
  ['summary-guidance','摘要与纠错'],
]);
export function mountPromptEditor(host) {
  if(host.querySelector('[data-prompt-editor]'))return;
  const panel=document.createElement('details');
  panel.className='prompt-editor-settings';panel.dataset.promptEditor='';
  panel.innerHTML=`<summary>学习与摘要规则</summary>
    <p>调整学习、讨论和总结的规则，保存后下一次请求生效。主线和学习分支共用教学规则。</p>
    <label>选择要修改的规则<select data-prompt-select aria-label="选择教学规则" disabled></select></label>
    <p data-prompt-description></p>
    <label>规则内容<textarea data-prompt-content aria-label="规则内容" rows="12" disabled></textarea></label>
    <div class="prompt-editor-actions"><button type="button" data-prompt-save disabled>保存规则</button><button type="button" data-prompt-restore disabled>恢复内置规则</button></div>
    <p data-prompt-status role="status"></p>`;
  host.append(panel);
  const select=panel.querySelector('[data-prompt-select]'),input=panel.querySelector('[data-prompt-content]');
  const save=panel.querySelector('[data-prompt-save]'),restore=panel.querySelector('[data-prompt-restore]');
  const status=panel.querySelector('[data-prompt-status]'),description=panel.querySelector('[data-prompt-description]');
  let prompts=[],id='guided-tutor',loaded=false,busy=false;
  const drafts=new Map();
  const lock=value=>{busy=value;for(const el of [select,input,save,restore])el.disabled=value||!loaded;};
  async function request(body){
    const response=await fetch('/api/desktop/prompts',body===undefined?{cache:'no-store'}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
    const data=await response.json();if(!response.ok||data.ok===false)throw Error(data.message||data.error||'规则未能保存');
    return [...teachingRules].flatMap(([id,name])=>{const prompt=data.data.find(p=>p.id===id);return prompt?[{...prompt,name}]:[];});
  }
  function render(){
    select.replaceChildren(...prompts.map(p=>{const option=document.createElement('option');option.value=p.id;option.textContent=p.name+(p.custom?' · 已定制':'');return option;}));
    if(!prompts.some(p=>p.id===id))id=prompts[0]?.id||'';
    select.value=id;const p=prompts.find(p=>p.id===id);
    description.textContent=p?.description||'';input.value=drafts.get(id)??p?.content??'';lock(false);
  }
  panel.addEventListener('toggle',async()=>{
    if(!panel.open||loaded||busy)return;lock(true);status.textContent='正在读取规则…';
    try{prompts=await request();loaded=true;render();status.textContent='修改保存在本机，不影响其他人的配置。';}
    catch(error){status.textContent=error.message;lock(false);}
  });
  input.addEventListener('input',()=>{drafts.set(id,input.value);status.textContent='有未保存的修改。';});
  select.addEventListener('change',()=>{id=select.value;render();status.textContent=drafts.has(id)?'有未保存的修改。':'';});
  async function persist(content){
    if(busy||!loaded)return;const target=id;lock(true);status.textContent='正在保存…';
    try{prompts=await request({id:target,content});drafts.delete(target);render();status.textContent=content===null?'已恢复内置规则，下一次请求生效。':'已保存规则，下一次请求生效。';}
    catch(error){status.textContent=error.message;lock(false);}
  }
  save.addEventListener('click',()=>persist(input.value));restore.addEventListener('click',()=>persist(null));
}

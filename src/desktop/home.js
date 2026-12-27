(() => {
  const $=id=>document.getElementById(id);
  const UI=window.VibeUI;
  const temporary=window.ChatHistory.temporaryMode($('temporary-toggle'),$('temporary-note'));
  window.ChatHistory.mountSide(document.querySelector('.sidebar'));
  const choices=[...document.querySelectorAll('[data-workspace]')];
  const forms=Object.fromEntries([...document.querySelectorAll('[data-home-mode]')].map(form=>[
    form.dataset.homeMode,{form,input:form.querySelector('textarea'),send:form.querySelector('button[type=submit]'),busy:false,error:''},
  ]));
  const modeDescriptions={
    discussion:'从多个视角比较前提、依据与结论。',
    learning:'围绕一个问题，逐步建立理解。',
  };
  const submodes=[...document.querySelectorAll('[data-learning-mode]')];
  const readingDrop=$('reading-drop'),readingPick=$('reading-pick');
  let current='discussion',learningMode='question',readingBusy=false,visibleSend=0,provider;
  const isReading=()=>current==='learning'&&learningMode==='reading';
  function status(message=''){
    window.ThinkingStatus.stop($('status'),message);
    $('status').hidden=!message;
  }
  const run=action=>async event=>{
    event?.preventDefault();
    try{await action();}catch(error){status(error.message);}
  };
  function updateInput(state){
    state.input.style.height='auto';
    state.input.style.height=Math.min(state.input.scrollHeight,180)+'px';
    state.input.readOnly=state.busy;
    state.send.disabled=state.busy||!state.input.value.trim();
  }
  function paint(){
    const state=forms[current];
    for(const mode of Object.keys(forms))$(mode+'-composer').hidden=mode!==current;
    forms.learning.form.hidden=isReading();
    readingDrop.hidden=!isReading();
    readingPick.disabled=readingBusy;
    $('temporary-toggle').disabled=state.busy||readingBusy;
    submodes.forEach(button=>{button.disabled=state.busy||readingBusy;});
    for(const button of choices.concat(submodes)){
      const active=button.dataset.workspace===current||button.dataset.learningMode===learningMode;
      button.setAttribute('aria-pressed',String(active));
    }
    $('workspace-mode-description').textContent=modeDescriptions[current];
    $('workspace-heading-emoji').textContent=current==='learning'?'🌱':'🌿';
    if(!isReading())window.FileUI?.setComposer(state.form,current);
    if(state.busy||readingBusy){
      $('status').hidden=false;
      window.ThinkingStatus.start($('status'),undefined,readingBusy?'正在打开文档':'正在提交问题');
    }else status(state.error);
    updateStyle();
    updateInput(state);
  }
  async function openReading(file){
    if(!file||readingBusy)return;
    readingBusy=true;paint();
    try{
      await window.ProjectUIReady;
      const params=new URLSearchParams({temporary:temporary.enabled?'1':'0',workspaceId:temporary.enabled?'':window.ProjectUI?.workspaceId||''});
      const response=await fetch('/api/reading?'+params,{method:'POST',headers:{'Content-Type':'application/octet-stream','X-File-Name':encodeURIComponent(file.name)},body:file});
      const result=await response.json();
      if(!response.ok)throw Error(result.message||'无法打开文档');
      location.assign('/'+encodeURIComponent(result.slug)+'/');
    }catch(error){readingBusy=false;paint();status(error.message);}
  }
  submodes.forEach(button => button.onclick = event => {
    if(readingBusy||forms.learning.busy||window.FileUI?.isUploading())return;
    learningMode=button.dataset.learningMode;
    status();
    paint();
    if (event.detail && learningMode === 'question') forms.learning.input.focus();
  });
  readingPick.onclick=()=>$('reading-file').click();
  $('reading-file').onchange=event=>{openReading(event.target.files[0]);event.target.value='';};
  readingDrop.ondragover=event=>{
    if(!Array.from(event.dataTransfer.types).includes('Files'))return;
    event.preventDefault();
    event.dataTransfer.dropEffect='copy';
    readingDrop.classList.add('is-dragging');
  };
  readingDrop.ondragleave=event=>{
    if(!readingDrop.contains(event.relatedTarget))readingDrop.classList.remove('is-dragging');
  };
  readingDrop.ondrop=event=>{
    event.preventDefault();event.stopPropagation();
    readingDrop.classList.remove('is-dragging');
    if(event.dataTransfer.files.length!==1){status('请选择一份文档。');return;}
    openReading(event.dataTransfer.files[0]);
  };

  function switchMode(next,focus=false){
    if(!Object.hasOwn(forms,next))next=window.ChatHistory.lastMode();
    if(readingBusy||window.FileUI?.isUploading()){status('请等当前操作完成后再切换。');return;}
    current=next;
    const url=new URL(location.href);
    url.searchParams.set('mode',next);
    if(url.href!==location.href)history.replaceState(history.state,'',url);
    window.ChatHistory.rememberMode(next);
    paint();
    if(focus)(isReading()?readingPick:forms[next].input).focus();
  }
  choices.forEach(button=>{button.onclick=()=>switchMode(button.dataset.workspace,true);});
  switchMode(new URLSearchParams(location.search).get('mode'));
  function updateStyle() {
    const discussionDescriptions = {cross:'文科与理科分别分析，由主持人整理。',levels:'从相关理科原理及工科设计与验证入手。',branches:'筛选相关学科，由各学科依次发言。'};
    const learningDescriptions = {
      concrete:'先看例子，再归纳规律，最后尝试应用。',
      abstract:'先建立概念框架，再用具体例子加深理解。',
      overview:'先看整体脉络，再逐项拆解并串联起来。',
    };
    $('workspace-style-description').textContent = current === 'discussion'
      ? discussionDescriptions[$('modes').value] : learningMode==='reading'?'在原文上选段，右键解释、追问或标记。':learningDescriptions[$('learning-order').value];
  }
  $('modes').addEventListener('change',updateStyle);
  $('learning-order').addEventListener('change',updateStyle);
  document.addEventListener('chat-new-draft',event=>switchMode(event.detail.mode,true));
  for(const [mode,state] of Object.entries(forms)){
    const {form,input,send}=state;
    input.addEventListener('input',()=>updateInput(state));
    input.addEventListener('keydown',event=>{
      if(event.key==='Enter'&&!event.shiftKey&&!event.isComposing&&event.keyCode!==229){
        event.preventDefault();
        if(!send.disabled)form.requestSubmit();
      }
    });
    form.onsubmit=async event=>{
      event.preventDefault();
      const q=input.value.trim();
      if(state.busy||!q)return;
      const sentAt=performance.timeOrigin+performance.now();
      const requestId=crypto.randomUUID();
      const sendNumber=++visibleSend;
      const selection=window.FileUI?.captureSelection();
      const isTemporary=temporary.enabled;
      const discussionMode=$('modes').value,order=$('learning-order').value;
      state.busy=true;
      state.error='';
      paint();
      try{
        const files=await selection?.refs()||[];
        await window.ProjectUIReady;
        if(!provider?.keySet){
          provider=await UI.request('/api/provider');
          if(!provider.keySet){
            if(current===mode&&sendNumber===visibleSend)await UI.settings();
            else state.error='请先连接模型，再发送这条问题。';
            return;
          }
        }
        const common={files,background:true,temporary:isTemporary,workspaceId:isTemporary?'':window.ProjectUI?.workspaceId,requestId};
        let target;
        if(mode==='discussion'){
          const result=await UI.request('/api/discuss',{...common,question:q,mode:discussionMode});
          target='/discuss/'+encodeURIComponent(result.id)+'/';
        }else{
          const result=await UI.request('/api/new',{...common,q,mode:'guided',order});
          const params=new URLSearchParams({task:result.taskId,request:requestId,sent:String(sentAt)});
          target='/'+encodeURIComponent(result.slug)+'/?'+params;
        }
        selection?.clear(files);
        input.value='';
        if(current===mode&&sendNumber===visibleSend)location.assign(target);
        else {
          document.dispatchEvent(new Event('chat-history-changed'));
        }
      }catch(error){
        state.error=error.message;
      }finally{
        state.busy=false;
        if(current===mode)paint();
      }
    };
  }

  $('settings-open').onclick = $('connection-state').onclick = run(() => UI.settings());

  let firstProviderLoad = true;
  async function load() {
    provider = await UI.request('/api/provider');
    const firstLoad = firstProviderLoad;
    firstProviderLoad = false;
    const connection = $('connection-state');
    connection.textContent = UI.connectionLabel(provider);
    connection.hidden = provider.keySet && provider.connection?.status !== 'error';
    connection.dataset.state = provider.connection?.status || (provider.keySet ? 'saved' : 'empty');
    if (firstLoad && !provider.keySet && !new URLSearchParams(location.search).has('settings')&&!new URLSearchParams(location.search).has('preview')) {
      let seen = false;
      try { seen = sessionStorage.getItem('api-setup-seen') === '1'; sessionStorage.setItem('api-setup-seen','1'); } catch {}
      if (!seen) { await window.AppOpening?.ready; await UI.settings({firstUse:true}); }
    }
  }

  addEventListener('pageshow',event => { if (event.persisted) { paint(); run(load)(); } });
  document.addEventListener('provider-saved',run(load));
  run(load)();
  const taskLabels={queued:'等待开始',running:'生成中',completed:'已完成',interrupted:'已中断',failed:'未完成',cancelled:'已停止'};
  const canResume=new Set(['ask','discuss','group-followup','quick','guide-diagram','inline-visual']);
  const retryStatuses=new Set(['interrupted','failed','cancelled']);
  if (new URLSearchParams(location.search).has('settings')) run(() => UI.settings())();
})();

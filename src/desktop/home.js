(() => {
  const $ = id => document.getElementById(id);
  const UI = window.VibeUI;
  const choices = [...document.querySelectorAll('[data-workspace]')];
  const input = $('workspace-question');
  const submit = $('workspace-send');
  const temporary = window.ChatHistory.temporaryMode($('temporary-toggle'),$('temporary-note'));
  window.ChatHistory.mountSide(document.querySelector('.sidebar'));
  const modes = {
    discussion: { name: '分枝', description:'从多个视角比较前提、依据与结论。', emoji:'🌿', heading: '今天，让什么生枝？', label: '想探讨的问题', placeholder: '输入一个想从不同视角理解的问题' },
    learning: { name: '延伸', description:'围绕一个问题，逐步建立理解。', emoji:'🌱', heading: '今天，让什么生枝？', label: '想一步步学懂的问题', placeholder: '输入一个问题，或说说你卡在哪一步' },
  };
  const drafts = {};
  let current = 'discussion';
  let starting = false;

  // Decorative workbench copy only; never included in a model request.
  const copyLibrary = {
    learning: [
      '沿着疑问的小径，看见知识的连接。',
      '追问一寸，理解便生长一寸。',
      '让好奇落地，让理解抽芽。',
      '从一个例子出发，慢慢读懂背后的规律。',
      '让陌生的概念，渐渐变得清晰。',
      '循着一个为什么，把理解再推进一步。',
      '先点亮眼前的一步，再走向更远的地方。',
      '在一问一答之间，让理解慢慢扎根。',
    ],
    discussion: [
      '让不同的目光，照见同一个问题。',
      '从一个问题，走向更多可能。',
      '一念初生，万枝可循。',
      '换一处站立，看见另一面的风景。',
      '让不同的答案，在这里相遇。',
      '把一个问题，放到不同的光下看。',
      '在观点的交汇处，看清各自的来路。',
      '让思考分枝，让判断更有依据。',
    ],
  };
  const lastCopy = {};
  let currentCopy = '';
  function changeCopy() {
    const candidates = copyLibrary[current].filter(text => text !== lastCopy[current]);
    currentCopy = candidates[Math.floor(Math.random() * candidates.length)];
    lastCopy[current] = currentCopy;
    $('workspace-copy').textContent = currentCopy;
  }

  function status(message = '') {
    window.ThinkingStatus.stop($('status'),message);
    $('status').hidden = !message;
  }
  const run = action => async event => {
    event?.preventDefault();
    try { await action(); }
    catch (error) { status(error.message); }
  };

  function updateInput() {
    input.style.height = 'auto';
    input.style.height = Math.min(input.scrollHeight, 180) + 'px';
    submit.disabled = starting || !input.value.trim();
  }

  function switchMode(next, focus = false) {
    if (starting) return;
    const modeChanged = next !== current;
    if (next !== current) {
      drafts[current] = input.value;
      current = next;
      input.value = drafts[next] || '';
    }
    const {name,description,heading,emoji,label,placeholder} = modes[current];
    $('workspace-mode-label').textContent = '新对话';
    $('workspace-mode-description').textContent=description;
    window.ChatHistory.rememberMode(current);
    updateStyle();
    $('workspace-heading-text').textContent = heading;
    $('workspace-heading-emoji').textContent=emoji;
    if (!currentCopy || modeChanged) changeCopy();
    $('discussion-style').hidden = current !== 'discussion';
    $('learning-style').hidden = current !== 'learning';
    input.setAttribute('aria-label', label);
    input.placeholder = placeholder;
    choices.forEach(button => {
      const active = button.dataset.workspace === current;
      button.classList.toggle('active',active);
      button.setAttribute('aria-pressed',String(active));
    });
    const url = new URL(location.href);
    if (current === 'learning') url.searchParams.set('mode','learning');
    else url.searchParams.set('mode','discussion');
    if (url.href !== location.href) history.replaceState(null,'',url);
    status();
    updateInput();
    if (focus) input.focus();
  }

  choices.forEach(button => { button.onclick = () => switchMode(button.dataset.workspace,true); });
  const requestedMode=new URLSearchParams(location.search).get('mode');
  switchMode(['learning','discussion'].includes(requestedMode)?requestedMode:window.ChatHistory.lastMode());
  function updateStyle() {
    const discussionDescriptions = {cross:'文理交叉：文科、理科分别提供有帮助的观点，主持人总结。',levels:'高低维（理科优化）：理科探究原理和层次，工科结合设计与验证，主持人综合整理。',branches:'多视角（文科优化）：检索相关学科，再以学科身份逐轮发言。'};
    const learningDescriptions = {
      concrete:'由特殊到一般：先看具体例子，再归纳规律，最后尝试迁移应用。',
      abstract:'由一般到特殊：先建立概念和整体框架，再用具体例子加深理解。',
      overview:'总分结合：先看整体脉络，再逐项拆解，最后串联成完整理解。',
    };
    $('workspace-style-description').textContent = current === 'discussion'
      ? discussionDescriptions[$('modes').value] : learningDescriptions[$('learning-order').value];
  }
  $('modes').addEventListener('change',updateStyle);
  $('learning-order').addEventListener('change',updateStyle);
  document.addEventListener('chat-new-draft',event=>{if(starting||window.FileUI?.isUploading()){status('请等当前操作完成后再新建对话。');return;}Object.keys(drafts).forEach(key=>delete drafts[key]);input.value='';window.FileUI?.clearSelection(window.FileUI.selection());switchMode(event.detail.mode,true);});
  input.addEventListener('input',updateInput);
  input.addEventListener('keydown',event => {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing && event.keyCode !== 229) {
      event.preventDefault();
      if (!submit.disabled) $('workspace-form').requestSubmit();
    }
  });

  $('workspace-form').onsubmit = run(async () => {
    const question = input.value.trim();
    if (starting || !question) return;
    starting = true;
    $('temporary-toggle').disabled = true;
    choices.forEach(button => { button.disabled = true; });
    input.readOnly = true;
    updateInput();
    $('status').hidden = false;
    window.ThinkingStatus.start($('status'),undefined,undefined,current==='learning'?'learning':'');
    let navigating = false;
    try {
      const provider = await UI.request('/api/provider');
      if (!provider.keySet) { status(); return await UI.settings(); }
      await window.ProjectUIReady;
      await window.FileUI?.ready;
      const files = window.FileUI?.selection() || [];
      let target;
      if (current === 'discussion') {
        const discussion = await UI.request('/api/discuss', {
          question, mode: $('modes').value, files, background: true, temporary: temporary.enabled,workspaceId:temporary.enabled?'':window.ProjectUI?.workspaceId,
        });
        target = '/discuss/' + encodeURIComponent(discussion.id) + '/';
      } else {
        const project = await UI.request('/api/new', {q:question,guided:true,order:$('learning-order').value,files,background:true,temporary:temporary.enabled,workspaceId:temporary.enabled?'':window.ProjectUI?.workspaceId});
        target = '/' + encodeURIComponent(project.slug) + '/';
      }
      window.FileUI?.clearSelection(files);
      input.value = '';
      location.assign(target);
      navigating = true;
    } finally {
      if (!navigating) unlockComposer();
    }
  });

  function unlockComposer() {
    starting = false;
    $('temporary-toggle').disabled = false;
    input.readOnly = false;
    choices.forEach(button => { button.disabled = false; });
    updateInput();
  }

  $('settings-open').onclick = $('connection-state').onclick = run(() => UI.settings());

  let firstProviderLoad = true;
  async function load() {
    const provider = await UI.request('/api/provider');
    const firstLoad = firstProviderLoad;
    firstProviderLoad = false;
    const connection = $('connection-state');
    connection.textContent = UI.connectionLabel(provider);
    connection.hidden = provider.keySet && provider.connection?.status !== 'error';
    connection.dataset.state = provider.connection?.status || (provider.keySet ? 'saved' : 'empty');
    if (firstLoad && !provider.keySet && !new URLSearchParams(location.search).has('settings')) {
      let seen = false;
      try { seen = sessionStorage.getItem('api-setup-seen') === '1'; sessionStorage.setItem('api-setup-seen','1'); } catch {}
      if (!seen) { await window.AppOpening?.ready; await UI.settings({firstUse:true}); }
    }
  }

  addEventListener('pageshow',event => { if (event.persisted) { status(); unlockComposer(); run(load)(); } });
  document.addEventListener('provider-saved',run(load));
  run(load)();
  if (new URLSearchParams(location.search).has('settings')) run(() => UI.settings())();
})();

(() => {
  const $ = id => document.getElementById(id);
  const UI = window.VibeUI;
  const choices = [...document.querySelectorAll('[data-workspace]')];
  const input = $('workspace-question');
  const submit = $('workspace-send');
  const modes = {
    discussion: { name: '交叉探讨', heading: '你想探讨什么？', label: '想探讨的问题', placeholder: '输入一个想从不同视角理解的问题' },
    learning: { name: '循序渐进学习', heading: '你想学懂什么？', label: '想一步步学懂的问题', placeholder: '输入一个问题，或说说你卡在哪一步' },
  };
  const drafts = {};
  let current = 'discussion';
  let starting = false;

  function status(message = '') {
    $('status').textContent = message;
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
    if (next !== current) {
      drafts[current] = input.value;
      current = next;
      input.value = drafts[next] || '';
    }
    const {name,heading,label,placeholder} = modes[current];
    $('workspace-mode-label').textContent = name;
    $('workspace-title').textContent = heading;
    $('discussion-style').hidden = current !== 'discussion';
    input.setAttribute('aria-label', label);
    input.placeholder = placeholder;
    choices.forEach(button => {
      const active = button.dataset.workspace === current;
      button.classList.toggle('active',active);
      button.setAttribute('aria-pressed',String(active));
    });
    const url = new URL(location.href);
    if (current === 'learning') url.searchParams.set('mode','learning');
    else url.searchParams.delete('mode');
    if (url.href !== location.href) history.replaceState(null,'',url);
    status();
    updateInput();
    if (focus) input.focus();
  }

  choices.forEach(button => { button.onclick = () => switchMode(button.dataset.workspace,true); });
  switchMode(new URLSearchParams(location.search).get('mode') === 'learning' ? 'learning' : 'discussion');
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
    choices.forEach(button => { button.disabled = true; });
    input.readOnly = true;
    updateInput();
    status(current === 'discussion' ? '正在开始探讨…' : '正在打开学习对话…');
    let navigating = false;
    try {
      const provider = await UI.request('/api/provider');
      if (!provider.keySet) { status(); return await UI.settings(); }
      await window.FileUI?.ready;
      const files = window.FileUI?.selection() || [];
      let target;
      if (current === 'discussion') {
        const discussion = await UI.request('/api/discuss', {
          question, mode: $('modes').value, files, background: true,
        });
        target = '/discuss/' + encodeURIComponent(discussion.id) + '/';
      } else {
        const project = await UI.request('/api/new', {q:question,guided:true,files});
        target = '/' + encodeURIComponent(project.slug) + '/?start=1';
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
    input.readOnly = false;
    choices.forEach(button => { button.disabled = false; });
    updateInput();
  }

  $('settings-open').onclick = run(() => UI.settings());
  $('quick-open').onclick = run(() => window.desktop ? UI.desktop('quick') : location.assign('/quick/'));
  $('prompts-open').onclick = run(() => window.desktop ? UI.desktop('prompts') : location.assign('/prompts/'));
  $('import').onclick = run(() => {
    if (window.desktop) return UI.desktop('import');
    status('请在 Electron 桌面版中选择项目文件夹导入。');
  });

  async function load() {
    const [home, provider] = await Promise.all([UI.request('/api/home'), UI.request('/api/provider')]);
    const connection = $('connection-state');
    connection.textContent = UI.connectionLabel(provider);
    connection.dataset.state = provider.connection?.status || (provider.keySet ? 'saved' : 'empty');
    const items = [
      ...(home.topics || []).map(topic => ({title:topic.title,url:'/'+encodeURIComponent(topic.slug)+'/',at:topic.at})),
      ...(home.discussions || []).map(discussion => ({title:discussion.question,url:'/discuss/'+encodeURIComponent(discussion.id)+'/',at:discussion.at})),
    ].sort((a,b) => (b.at || '').localeCompare(a.at || '')).slice(0,16);
    $('tree').hidden = !items.length;
    $('tree').innerHTML = items.length ? '<h2 class="side-label">最近对话</h2>' + items.map(item =>
      '<a class="treeitem action-link" href="' + UI.esc(item.url) + '" title="' + UI.esc(item.title) + '">' + UI.esc(item.title) + '</a>'
    ).join('') : '';
  }

  addEventListener('pageshow',event => { if (event.persisted) { status(); unlockComposer(); run(load)(); } });
  document.addEventListener('provider-saved',run(load));
  run(load)();
  if (new URLSearchParams(location.search).has('settings')) run(() => UI.settings())();
})();

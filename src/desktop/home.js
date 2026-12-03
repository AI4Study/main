(() => {
  const $ = id => document.getElementById(id);
  const UI = window.VibeUI;
  function status(message = '') {
    $('status').textContent = message;
    $('status').hidden = !message;
  }
  const run = action => async event => {
    event?.preventDefault();
    try { await action(); }
    catch (error) { status(error.message); }
  };

  let starting = false;
  function startFrom(form, questionId, buttonId, start) {
    $(form).onsubmit = run(async () => {
      if (starting) return;
      const input = $(questionId);
      const question = input.value.trim();
      if (!question) { input.focus(); return; }
      const button = $(buttonId);
      starting = true;
      button.disabled = true;
      status();
      try {
        await window.FileUI?.ready;
        await start(question);
      } finally {
        starting = false;
        button.disabled = false;
      }
    });
  }

  startFrom('discussion-form', 'discussion-question', 'start-discuss', async question => {
    const draft = await UI.request('/api/discussion-draft', {
      question, mode: $('modes').value, files: window.FileUI?.selection() || [], materialIds: [],
    });
    location.href = '/discuss/?draft=' + encodeURIComponent(draft.id);
  });

  startFrom('learning-form', 'learning-question', 'start-learn', async question => {
    const provider = await UI.request('/api/provider');
    if (!provider.keySet) return UI.settings();
    const project = await UI.request('/api/new', {
      q: question, order: $('order').value, files: window.FileUI?.selection() || [],
    });
    location.href = '/' + encodeURIComponent(project.slug) + '/?ask=' + encodeURIComponent(question);
  });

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
      ...(home.topics || []).slice(0, 6).map(topic => ({
        title: topic.title, description: topic.last || topic.scope, url: '/' + topic.slug + '/', type: '图解学习', at: topic.at,
      })),
      ...(home.discussions || []).slice(0, 6).map(discussion => ({
        title: discussion.question, description: '独立陈述与共识分歧地图',
        url: '/discuss/' + discussion.id + '/', type: '多视角探讨', at: discussion.at,
      })),
    ].sort((a, b) => (b.at || '').localeCompare(a.at || '')).slice(0, 6);
    const esc = UI.esc;
    $('recent').innerHTML = items.length ? items.map(item =>
      '<a class="recent-card" href="' + esc(item.url) + '"><span class="pill">' + esc(item.type) +
      '</span><strong>' + esc(item.title) + '</strong><p>' + esc(item.description || '') + '</p></a>'
    ).join('') : '<div class="empty">还没有学习或讨论记录。</div>';
    $('tree').innerHTML = items.map(item =>
      '<a class="treeitem action-link" href="' + esc(item.url) + '">' + esc(item.title) + '</a>'
    ).join('');
  }

  document.addEventListener('provider-saved', run(load));
  run(load)();
  if (new URLSearchParams(location.search).has('settings')) run(() => UI.settings())();
})();

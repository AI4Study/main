(() => {
  const $ = id => document.getElementById(id);
  const UI = window.VibeUI;
  const run = fn => async event => {
    event?.preventDefault();
    try { await fn(); }
    catch (error) { $('status').textContent = error.message; }
  };

  async function requireKey() {
    const provider = await UI.request('/api/provider');
    if (provider.keySet) return true;
    await UI.settings();
    return false;
  }

  $('discuss-form').onsubmit = run(async () => {
    const question = $('discuss-question').value.trim();
    if (!question) return $('discuss-question').focus();
    const draft = crypto.randomUUID();
    sessionStorage.setItem('discussion-draft:'+draft,question);
    const params = new URLSearchParams({draft,mode:$('modes').value});
    location.href = '/discuss/?'+params;
  });

  $('learn-form').onsubmit = run(async () => {
    const question = $('learn-question').value.trim();
    if (!question) return $('learn-question').focus();
    const button = $('start-learn');
    if (button.disabled) return;
    button.disabled = true;
    try {
      if (!await requireKey()) return;
      await window.FileUI?.ready;
      const project = await UI.request('/api/new', {
        q:question, order:$('order').value, guided:true, files:window.FileUI?.selection() || [],
      });
      location.href = '/'+encodeURIComponent(project.slug)+'/?start=1';
    } finally { button.disabled = false; }
  });

  $('settings-open').onclick = run(() => UI.settings());
  $('quick-open').onclick = run(() => window.desktop ? UI.desktop('quick') : location.assign('/quick/'));
  $('prompts-open').onclick = run(() => window.desktop ? UI.desktop('prompts') : location.assign('/prompts/'));
  $('import').onclick = run(() => {
    if (window.desktop) return UI.desktop('import');
    $('status').textContent = '请在 Electron 桌面版中选择项目文件夹导入。';
  });

  async function load() {
    const [home,provider] = await Promise.all([UI.request('/api/home'),UI.request('/api/provider')]);
    $('connection-state').textContent = UI.connectionLabel(provider);
    $('connection-state').dataset.state = provider.connection?.status || (provider.keySet ? 'saved' : 'empty');
    const entries = [
      ...(home.topics || []).map(t => ({title:t.title,desc:t.last || t.scope,url:'/'+t.slug+'/',type:'学习',at:t.at})),
      ...(home.discussions || []).map(d => ({title:d.question,desc:'独立陈述与共识分歧地图',url:'/discuss/'+d.id+'/',type:'探讨',at:d.at})),
    ].sort((a,b) => (b.at || '').localeCompare(a.at || '')).slice(0,6);
    const e = UI.esc;
    $('recent').innerHTML = entries.length ? entries.map(item =>
      '<a class="recent-card" href="'+e(item.url)+'"><span class="pill">'+e(item.type)+'</span><strong>'+e(item.title)+'</strong><p>'+e(item.desc || '')+'</p></a>'
    ).join('') : '<div class="empty">还没有学习或讨论记录。</div>';
  }

  document.addEventListener('provider-saved',run(load));
  run(load)();
  if (new URLSearchParams(location.search).has('settings')) run(() => UI.settings())();
})();

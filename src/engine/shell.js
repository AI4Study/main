(() => {
  'use strict';
  const path = location.pathname;
  document.body.classList.add('chat-app');
  const desktop = '__WORKBENCH_KIND__' === 'desktop';
  const side = document.createElement('aside');
  side.id = 'app-side';
  side.innerHTML = `<button type="button" class="set" id="app-open-settings">设置</button>
    <dialog class="chat-settings" aria-labelledby="app-settings-title">
    <header><h2 id="app-settings-title">设置</h2><button class="chat-icon-button" id="app-close-settings" type="button" aria-label="关闭设置">×</button></header>
    <p class="need" id="app-need" hidden>请填写模型接口后开始对话。</p>
    <details class="settings-section provider-settings"><summary>模型 API 配置</summary>
    <form class="form" id="app-settings">
      <label>接口地址 URL<input id="app-base" type="url" required placeholder="https://api.deepseek.com" autocomplete="off" spellcheck="false"><span class="hint">填写服务商提供的接口地址，例如 DeepSeek：https://api.deepseek.com；Kimi：https://api.moonshot.cn/v1。</span></label>
      <label>模型<select id="app-model" required><option value="">填写地址和密钥后自动列出</option></select></label>
      <label>API Key<input id="app-key" type="password" placeholder="留空表示不改已保存的密钥" autocomplete="off"></label>
      <details class="settings-subsection advanced"><summary>高级设置</summary>
        <label>协议<select id="app-protocol"><option value="chat">Chat Completions</option><option value="responses">Responses</option></select></label>
        <label>推理档位<select id="app-reasoning"><option value="">自动</option><option value="low">低（low，更快）</option><option value="medium">中（medium）</option><option value="high">高（high）</option><option value="max">最高（max，更深入）</option></select></label>
        <label>超时（秒）<input id="app-timeout" type="number" min="30" max="900" step="1" value="600"></label>
      </details>
      <button type="button" class="save" id="app-test">连接模型</button>
      <button type="submit" class="save test" id="app-save">仅保存</button>
      <button type="button" class="save test" id="app-clear" hidden>移除密钥</button>
      <p class="hint">密钥由系统加密保存在本机。Mac 首次使用或更新后可能要求钥匙串授权；Windows 通常无需额外输入电脑密码。电脑密码只在系统弹窗中输入，不要填入 API Key。</p><p class="note" id="app-note" role="status"></p>
    </form></details></dialog>`;
  document.body.prepend(side);
  document.body.classList.add('has-app-side');
  import('/prompt-editor.js').then(({mountPromptEditor})=>mountPromptEditor(side.querySelector('dialog'))).catch(()=>{
    const note=document.createElement('p');note.textContent='学习规则暂未加载，请重新打开页面。';side.querySelector('dialog').append(note);
  });
  const root = document.documentElement;
  const need = document.getElementById('app-need');
  const note = document.getElementById('app-note');
  const openBtn = document.getElementById('app-open-settings');
  const settings = side.querySelector('dialog');
  const showNeed = (missing) => {
    root.dataset.keyset = missing ? '0' : '1';
    need.hidden = !missing;
  };
  window.appOpenSettings = () => {
    if(settings.open)return;
    settings.querySelectorAll('details[open]').forEach(section=>{section.open=false;});
    settings.showModal();
    settings.querySelector('.provider-settings > summary').focus({preventScroll:true});
  };
  openBtn.addEventListener('click', window.appOpenSettings);
  document.getElementById('app-close-settings').addEventListener('click', () => settings.close());
  if (window.ChatHistory) window.ChatHistory.mountSide(side);
  else {
    const navigation = document.createElement('script');
    navigation.src = '/chat-history.js';
    navigation.onload = () => window.ChatHistory.mountSide(side);
    document.head.append(navigation);
  }
  window.appHasKey = () => new Promise((resolve) => {
    const done = () => resolve(root.dataset.keyset === '1');
    if (root.dataset.keyset === '0' || root.dataset.keyset === '1') return done();
    const timer = setInterval(() => {
      if (root.dataset.keyset === '0' || root.dataset.keyset === '1') { clearInterval(timer); done(); }
    }, 50);
    setTimeout(() => { clearInterval(timer); done(); }, 2000);
  });
  const script = document.createElement('script');
  script.src = '/desktop-assets/provider-form.js';
  script.onload = () => {
    const form = document.getElementById('app-settings');
    window.VibeConnection.mount({
      form, fields:{baseUrl:'app-base',model:'app-model',apiKey:'app-key',protocol:'app-protocol',reasoningEffort:'app-reasoning',timeoutSeconds:'app-timeout'},
      saveButton:document.getElementById('app-save'), connectButton:document.getElementById('app-test'), clearButton:document.getElementById('app-clear'), note,
      onChange:cfg => showNeed(!cfg.keySet), onSaved:()=>{ if(settings.open)settings.close(); openBtn.focus({preventScroll:true}); }
    }).load().catch(e => { note.textContent = e.message; });
  };
  script.onerror = () => { note.textContent = '模型设置组件未加载，请重新打开软件。'; };
  document.head.append(script);
})();

if (document.getElementById('home-data')) {
  const script = document.createElement('script');
  script.src = '/files-ui.js';
  document.head.append(script);
}

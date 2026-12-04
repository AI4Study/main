window.WAIT_LINES = [
  '正在等待模型响应',
  '正在接收模型生成的内容',
  '正在生成图解与说明'
];
window.waitLine = function (slot) {
  const lines = window.WAIT_LINES;
  const key = slot || 'wait';
  const store = window.waitLine.slots || (window.waitLine.slots = {});
  const bucket = Math.floor(Date.now() / 10000);
  const cur = store[key];
  if (!cur || cur.bucket !== bucket) {
    let index = Math.floor(Math.random() * lines.length);
    if (cur && lines.length > 1 && index === cur.index) index = (index + 1) % lines.length;
    store[key] = { bucket, index };
  }
  return lines[store[key].index];
};
(() => {
  'use strict';
  const path = location.pathname;
  document.body.classList.add('chat-app');
  const desktop = '__WORKBENCH_KIND__' === 'desktop';
  const side = document.createElement('aside');
  side.id = 'app-side';
  side.innerHTML = `
    <a class="brand" href="/">一问生枝</a>
    <a class="mode chat-new" href="/">新对话</a>
    ${!desktop && path === '/' ? '<a class="mode" href="/discuss/">交叉探讨</a>' : ''}
    <a class="mode history-link" href="/learn/">全部记录</a>
    <div data-chat-recent hidden>
      <div class="side-label">最近对话</div>
      <nav data-chat-items aria-label="最近对话"></nav>
    </div>
    <div class="chat-utility">
      <button type="button" class="set" id="app-open-settings">设置</button>
      <details class="chat-overflow">
        <summary aria-label="更多功能" title="更多功能">⋯</summary>
        <div class="chat-menu">
          <a class="mode" href="/quick/">快速讲解</a>
          <a class="mode" href="/library/">课程与收藏</a>
          <a class="mode" href="/prompts/">提示词</a>
        </div>
      </details>
    </div>
    <dialog class="chat-settings" aria-labelledby="app-settings-title">
    <header><h2 id="app-settings-title">模型设置</h2><button class="chat-icon-button" id="app-close-settings" type="button" aria-label="关闭模型设置">×</button></header>
    <p class="need" id="app-need" hidden>请填写模型接口后开始对话。</p>
    <form class="form" id="app-settings">
      <label>接口地址 URL<input id="app-base" type="url" required placeholder="https://api.moonshot.cn/v1" autocomplete="off" spellcheck="false"></label>
      <label>模型名<input id="app-model" required placeholder="例如 kimi-k3" autocomplete="off" spellcheck="false"></label>
      <label>API Key<input id="app-key" type="password" placeholder="留空表示不改已保存的密钥" autocomplete="off"></label>
      <details class="advanced"><summary>高级设置</summary>
        <label>协议<select id="app-protocol"><option value="chat">Chat Completions</option><option value="responses">Responses</option></select></label>
        <label>推理档位<select id="app-reasoning"><option value="">自动（Kimi 更快，其余默认）</option><option value="low">低（low，更快）</option><option value="medium">中（medium）</option><option value="high">高（high）</option><option value="max">最高（max，更深入）</option></select></label>
        <label>超时（秒）<input id="app-timeout" type="number" min="30" max="900" step="1" value="600"></label>
      </details>
      <button type="button" class="save" id="app-test">连接模型</button>
      <button type="submit" class="save test" id="app-save">仅保存</button>
      <button type="button" class="save test" id="app-clear" hidden>移除密钥</button>
      <p class="note" id="app-note" role="status"></p>
    </form></dialog>`;
  document.body.prepend(side);
  document.body.classList.add('has-app-side');
  const root = document.documentElement;
  const need = document.getElementById('app-need');
  const note = document.getElementById('app-note');
  const openBtn = document.getElementById('app-open-settings');
  const settings = side.querySelector('dialog');
  const showNeed = (missing) => {
    root.dataset.keyset = missing ? '0' : '1';
    need.hidden = !missing;
  };
  window.appOpenSettings = () => { if (!settings.open) settings.showModal(); };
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
      onChange:cfg => showNeed(!cfg.keySet)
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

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
  const desktop = '__WORKBENCH_KIND__' === 'desktop';
  const discussOn = path.startsWith('/discuss/');
  const learnOn = !discussOn && (path === '/' || path === '/learn/' || !!document.getElementById('ask-form'));
  const style = document.createElement('style');
  style.textContent = `
    #app-side { position: fixed; z-index: 50; left: 0; top: 0; bottom: 0; width: 208px; display: flex; flex-direction: column; gap: 4px; padding: 48px 12px 16px; background: var(--sheet, #fff); border-right: 1px solid var(--rule, #dce1e7); overflow: auto; }
    body.has-app-side { padding-left: 208px; }
    #app-side .brand { margin: 0 8px 12px; color: var(--ink, #16202b); font: 600 16px/1.3 var(--f-display, serif); text-decoration: none; }
    #app-side a.mode, #app-side button.set { display: block; width: 100%; text-align: left; border: 0; border-radius: 8px; background: transparent; padding: 8px 10px; color: var(--ink-2, #465363); font: inherit; font-size: 14px; text-decoration: none; cursor: pointer; }
    #app-side a.mode.on, #app-side button.set.on { background: var(--accent-soft, #e8ebfb); color: var(--ink, #16202b); font-weight: 650; }
    #app-side .spacer { flex: 1; min-height: 12px; }
    #app-side .need { margin: 8px 8px 0; color: var(--r-contrast, #b3261e); font-size: 12.5px; line-height: 1.45; }
    #app-side .form { display: none; margin-top: 8px; }
    #app-side.open-settings .form { display: block; }
    #app-side label { display: block; margin: 8px 4px 0; color: var(--ink-3, #7a8491); font-size: 12px; }
    #app-side input, #app-side select { width: 100%; margin-top: 4px; padding: 7px 8px; border: 1px solid var(--rule, #dce1e7); border-radius: 8px; background: var(--paper, #f2f4f7); color: var(--ink, #16202b); font: inherit; font-size: 13px; }
    #app-side .advanced { margin: 10px 4px 0; color: var(--ink-3, #7a8491); font-size: 12px; }
    #app-side .advanced summary { cursor: pointer; }
    #app-side .save { margin: 10px 4px 0; border: 0; border-radius: 8px; padding: 7px 12px; background: var(--accent, #2e44c6); color: var(--accent-ink, #fff); font: inherit; font-size: 13px; cursor: pointer; }
    #app-side .save.test { margin-top: 6px; background: transparent; border: 1px solid var(--rule, #dce1e7); color: var(--ink-2, #465363); }
    #app-side .note { margin: 8px 4px 0; color: var(--ink-3, #7a8491); font-size: 12px; }
    #app-side .brand { display: flex; align-items: center; gap: 9px; padding: 8px; border-radius: 10px; }
    #app-side .brand::before { content: '◈'; display: grid; place-items: center; width: 30px; height: 30px; border-radius: 10px; background: var(--accent, #5548b4); color: var(--accent-ink, #fff); font-size: 18px; }
    #app-side a.mode, #app-side button.set { padding: 10px; border-radius: 9px; }
    #app-side a.mode:hover, #app-side button.set:hover { background: color-mix(in srgb, var(--accent-soft, #ece9fa) 60%, transparent); }
    #app-side a.mode.on, #app-side button.set.on { box-shadow: inset 2px 0 0 var(--accent, #5548b4); }
    @media (max-width: 760px) {
      #app-side { position: relative; top: auto; bottom: auto; width: 100%; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); padding: 12px 16px; border-right: 0; border-bottom: 1px solid var(--rule, #dce1e7); }
      #app-side .brand, #app-side .form, #app-side .need { grid-column: 1 / -1; }
      #app-side .brand { margin: 0; }
      #app-side .spacer { display: none; }
      body.has-app-side { padding-left: 0; }
    }
  `;
  document.head.appendChild(style);
  const side = document.createElement('aside');
  side.id = 'app-side';
  side.innerHTML = `
    <a class="brand" href="/">一问生枝</a>
    <a class="mode ${discussOn ? 'on' : ''}" href="${desktop ? '/' : '/discuss/'}">交叉探讨</a>
    <a class="mode ${learnOn && path !== '/learn/' ? 'on' : ''}" href="${desktop ? '/?mode=learning' : '/learn/'}">循序渐进学习</a>
    <a class="mode ${path === '/learn/' ? 'on' : ''}" href="/learn/">全部记录</a>
    <a class="mode" href="/quick/">快速讲解</a><a class="mode" href="/prompts/">内置 Prompt 文档</a><div class="spacer"></div>
    <p class="need" id="app-need" hidden>还没填写模型接口。点下面的「设置」填好后再用。</p>
    <button type="button" class="set" id="app-open-settings">设置</button>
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
    </form>`;
  document.body.prepend(side);
  document.body.classList.add('has-app-side');
  const root = document.documentElement;
  const need = document.getElementById('app-need');
  const note = document.getElementById('app-note');
  const openBtn = document.getElementById('app-open-settings');
  const showNeed = (missing) => {
    root.dataset.keyset = missing ? '0' : '1';
    need.hidden = !missing;
    openBtn.classList.toggle('on', missing || side.classList.contains('open-settings'));
    if (missing) side.classList.add('open-settings');
  };
  openBtn.addEventListener('click', () => {
    side.classList.toggle('open-settings');
    openBtn.classList.toggle('on', side.classList.contains('open-settings') || root.dataset.keyset !== '1');
  });
  window.appOpenSettings = () => { side.classList.add('open-settings'); openBtn.classList.add('on'); };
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

{ const script=document.createElement('script');script.src='/tasks.js';document.head.append(script); }

{ const script=document.createElement('script');script.src='/files-ui.js';document.head.append(script); }

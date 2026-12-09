window.VibeUI = {
  connectionLabel: config => window.VibeConnection.label(config),
  esc: s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),
  async request(url, body, method = 'POST') {
    const res = await fetch(url, body === undefined ? { cache: 'no-store' } : { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const j = await res.json();
    if (!res.ok || j.ok === false) throw new Error(j.message || j.error || '请求失败');
    return j;
  },
  async desktop(method, payload) {
    if (!window.desktop) return null;
    const r = await window.desktop.invoke(method, payload);
    if (!r.ok) throw new Error(r.error);
    return r.data ?? r;
  },
  async saveHTML(html, title) {
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = title.replace(/[\\/:*?"<>|]/g, '').slice(0, 60) + '.html';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  },
  async settings({firstUse = false} = {}) {
    let overlay = document.getElementById('settings-panel');
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.id = 'settings-panel';
      document.body.append(overlay);
    }
    const cfg = await this.request('/api/provider');
    const esc = this.esc;
    const previousFocus = document.activeElement;
    overlay.className = 'settings-overlay';
    overlay.hidden = false;
    overlay.innerHTML = `<section class="settings-dialog" role="dialog" aria-modal="true" aria-label="设置">
      <div class="row spread"><h2 style="margin:0">${firstUse ? '欢迎使用一问生枝' : '设置'}</h2><button class="small ghost" id="close-settings" type="button">${firstUse ? '稍后设置' : '关闭'}</button></div>
      ${firstUse ? '<p>开始学习前，请先配置模型 API：填写 服务商提供的接口地址和 API Key，再从列出的模型里选择，然后点击「连接模型」。</p>' : ''}
      <details class="settings-section provider-settings" ${!cfg.keySet || firstUse ? 'open' : ''}><summary>模型 API 配置</summary>
      <form id="provider-form">
        <div class="field"><label for="base">接口地址 URL</label><input id="base" type="url" required value="${esc(cfg.baseUrl)}" placeholder="https://api.deepseek.com"><p>填写服务商提供的接口地址，例如 DeepSeek：https://api.deepseek.com；Kimi：https://api.moonshot.cn/v1。</p></div>
        <div class="field"><label for="model">模型</label><select id="model" required><option value="">填写地址和密钥后自动列出</option></select><p>填写地址和密钥后自动获取，在这里选择。</p></div>
        <div class="field"><label for="key">API Key ${cfg.keySet ? '· 已保存' : ''}</label><input id="key" type="password" autocomplete="off" placeholder="${cfg.keySet ? '留空保留当前密钥' : '输入密钥'}"></div>
        <details class="settings-subsection"><summary>高级设置</summary>
          <div class="field"><label for="protocol">协议</label><select id="protocol"><option value="chat">Chat Completions</option><option value="responses">Responses</option></select></div>
          <div class="field"><label for="reasoning">推理档位</label><select id="reasoning"><option value="">自动</option><option value="low">低（low，更快）</option><option value="medium">中（medium）</option><option value="high">高（high）</option><option value="max">最高（max，更深入）</option></select></div>
          <div class="field"><label for="timeout">超时时间（秒，30–900）</label><input id="timeout" type="number" min="30" max="900" step="1" required value="${esc(cfg.timeoutSeconds || 600)}"></div>
        </details>
        <p>${esc(cfg.keyStorage || '开发预览中密钥只保存在进程内存；请勿填写生产密钥用于自动测试。')}</p><p>电脑密码只在系统授权弹窗中输入，不要填入 API Key。授权后同一次运行会复用已读取的密钥。</p>
        <div class="toolbar"><button type="button" id="provider-test" class="primary">连接模型</button><button type="submit" id="provider-save">仅保存</button><button type="button" id="provider-clear" class="small danger" ${cfg.keySet ? '' : 'hidden'}>移除密钥</button></div>
        <p id="provider-note" role="status">填写接口地址和 API Key 后，选择列出的模型，再点击“连接模型”。</p>
      </form></details>
    </section>`;
    document.getElementById('protocol').value = cfg.protocol || 'chat';
    document.getElementById('reasoning').value = cfg.reasoningEffort || '';
    const close = () => { overlay.hidden = true; previousFocus?.focus(); };
    document.getElementById('close-settings').onclick = close;
    overlay.onkeydown = event => {
      if (event.key === 'Escape') { event.preventDefault(); close(); }
      if (event.key !== 'Tab') return;
      const controls = [...overlay.querySelectorAll('button, input, textarea, select, summary, a[href]')]
        .filter(element => !element.disabled && element.getClientRects().length);
      const first = controls[0], last = controls.at(-1);
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    };
    const form = document.getElementById('provider-form');
    const controller = window.VibeConnection.mount({
      form, fields:{baseUrl:'base',model:'model',apiKey:'key',protocol:'protocol',reasoningEffort:'reasoning',timeoutSeconds:'timeout'},
      saveButton:document.getElementById('provider-save'), connectButton:document.getElementById('provider-test'), clearButton:document.getElementById('provider-clear'), note:document.getElementById('provider-note'), onSaved:close
    });
    await controller.load();
    try{const {mountPromptEditor}=await import('/prompt-editor.js');mountPromptEditor(overlay.querySelector('.settings-dialog'));}
    catch{document.getElementById('provider-note').textContent+=' 学习规则暂未加载，请重新打开设置。';}
    if (!overlay.hidden) overlay.querySelector('.provider-settings > summary').focus({preventScroll:true});
  }
};

if (!window.FileUI) { const script=document.createElement('script');script.src='/files-ui.js';document.head.append(script); }

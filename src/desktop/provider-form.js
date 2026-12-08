/* Both the desktop dialog and learning sidebar use this controller. */
window.VibeConnection = {
  label(config) {
    if (!config.keySet) return '尚未配置模型';
    if (config.connection?.status === 'connected') return '已连接 · ' + config.model;
    if (config.connection?.status === 'failed') return '连接失败';
    return '已保存 · 尚未测试';
  },
  mount({form, fields, saveButton, connectButton, clearButton, note, onChange = () => {}, onSaved = () => {}}) {
    const get = name => form.querySelector('#' + fields[name]);
    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    let active = false, savedModel = '', keySaved = false, modelTimer = 0, modelTicket = 0;
    function paint(config, message) {
      if (!form.isConnected) return;
      keySaved = !!config.keySet;
      note.textContent = message || (config.connection?.message ? window.VibeConnection.label(config) + '。' + config.connection.message : window.VibeConnection.label(config));
      get('apiKey').required = !config.keySet;
      get('apiKey').placeholder = config.keySet ? '留空保留当前密钥' : '输入 API Key';
      clearButton.hidden = !config.keySet;
      onChange(config);
      document.dispatchEvent(new CustomEvent('provider-saved', { detail:config }));
    }
    async function request(url, payload) {
      const response = await fetch(url, payload === undefined ? {cache:'no-store'} : {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || data.error || '请求失败');
      return data;
    }
    function fillModels(models, preferred) {
      const select = get('model');
      const choices = preferred && !models.includes(preferred) ? [preferred, ...models] : models;
      select.innerHTML = choices.map(id => `<option value="${esc(id)}">${esc(id)}</option>`).join('');
      select.value = choices.includes(preferred) ? preferred : choices[0] || '';
    }
    async function refreshModels(preferred = get('model').value) {
      const baseUrl = get('baseUrl').value.trim();
      const apiKey = get('apiKey').value.trim();
      const select = get('model');
      const ticket = ++modelTicket;
      if (!baseUrl || (!apiKey && !keySaved)) {
        if (!preferred) select.innerHTML = '<option value="">填写地址和密钥后自动列出</option>';
        return;
      }
      try {
        const data = await request('/api/provider/models', { baseUrl, apiKey });
        if (ticket !== modelTicket || !form.isConnected) return;
        const models = data.models || [];
        if (!models.length) throw new Error('接口没有返回可选模型');
        fillModels(models, preferred || savedModel);
      } catch (error) {
        if (ticket !== modelTicket || !form.isConnected) return;
        if (preferred) fillModels([], preferred);
        else select.innerHTML = '<option value="">无法获取模型</option>';
        note.textContent = '无法获取模型：' + error.message;
      }
    }
    function scheduleModels() {
      clearTimeout(modelTimer);
      modelTimer = setTimeout(() => { refreshModels().catch(() => {}); }, 500);
    }
    function valid() {
      for (const el of [get('baseUrl'),get('model')]) el.value = el.value.trim();
      const invalid = [...form.elements].find(el => el.willValidate && !el.validity.valid);
      if (invalid) { const details = invalid.closest('details'); if (details) details.open = true; }
      return form.reportValidity();
    }
    function lock(busy) {
      active = busy;
      form.querySelectorAll('input,select,button').forEach(el => { el.disabled = busy; });
      connectButton.textContent = busy ? '正在连接…' : '连接模型';
    }
    const markUnsaved = () => {
      if (!active) note.textContent = '配置已修改，尚未保存或测试。';
    };
    form.addEventListener('input', markUnsaved);
    form.addEventListener('change', markUnsaved);
    get('baseUrl').addEventListener('input', scheduleModels);
    get('apiKey').addEventListener('input', scheduleModels);
    async function persist() {
      const payload = Object.fromEntries(Object.keys(fields).map(name => [name,get(name).value]));
      payload.timeoutSeconds = Number(payload.timeoutSeconds);
      const config = await request('/api/provider',payload);
      get('apiKey').value = '';
      paint(config);
      return config;
    }
    form.addEventListener('submit',async event => {
      event.preventDefault();
      if (active || !valid()) return;
      lock(true);
      try { const config=await persist(); if(config.keySet)onSaved(config); }
      catch (error) { note.textContent = error.message; }
      finally { lock(false); }
    });
    connectButton.addEventListener('click',async () => {
      if (active || !valid()) return;
      lock(true);
      try {
        await persist();
        note.textContent = '正在连接 URL 指定的模型…';
        const result = await request('/api/provider/test',{});
        const current = result.settings || await request('/api/provider');
        paint(current,result.ok ? '连接成功，模型已返回有效响应。' : '连接失败：' + result.message);
        if(result.ok&&current.keySet)onSaved(current);
      } catch (error) { note.textContent = '连接失败：' + error.message; }
      finally { lock(false); }
    });
    clearButton.addEventListener('click',async () => {
      if (active) return;
      lock(true);
      try { get('apiKey').value = ''; paint(await request('/api/provider',{clearKey:true}),'已移除 API Key，请重新配置模型。'); scheduleModels(); }
      catch (error) { note.textContent = error.message; }
      finally { lock(false); }
    });
    return { async load() {
      const config = await request('/api/provider');
      savedModel = config.model || '';
      for (const name of Object.keys(fields)) if (name !== 'apiKey' && name !== 'model') get(name).value = config[name] ?? (name === 'timeoutSeconds' ? 180 : '');
      paint(config);
      await refreshModels(savedModel);
      return config;
    }};
  }
};

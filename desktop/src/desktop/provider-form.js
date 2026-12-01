/* Both the desktop dialog and learning sidebar use this controller. */
window.VibeConnection = {
  label(config) {
    if (!config.keySet) return '尚未配置模型';
    if (config.connection?.status === 'connected') return '已连接 · ' + config.model;
    if (config.connection?.status === 'failed') return '连接失败';
    return '已保存 · 尚未测试';
  },
  mount({form, fields, saveButton, connectButton, clearButton, note, onChange = () => {}}) {
    const get = name => form.querySelector('#' + fields[name]);
    let active = false;
    function paint(config, message) {
      if (!form.isConnected) return;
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
      try { await persist(); }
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
      } catch (error) { note.textContent = '连接失败：' + error.message; }
      finally { lock(false); }
    });
    clearButton.addEventListener('click',async () => {
      if (active) return;
      lock(true);
      try { get('apiKey').value = ''; paint(await request('/api/provider',{clearKey:true}),'已移除 API Key，请重新配置模型。'); }
      catch (error) { note.textContent = error.message; }
      finally { lock(false); }
    });
    return { async load() {
      const config = await request('/api/provider');
      for (const name of Object.keys(fields)) if (name !== 'apiKey') get(name).value = config[name] ?? (name === 'timeoutSeconds' ? 180 : '');
      paint(config);
      return config;
    }};
  }
};

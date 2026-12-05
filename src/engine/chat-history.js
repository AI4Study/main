(() => {
  const icons = {
    new: '<path d="M12 5v14M5 12h14"/>',
    history: '<path d="M9 7h10M9 12h10M9 17h10M5 7h.01M5 12h.01M5 17h.01"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2.5v3m0 13v3m9.5-9.5h-3m-13 0h-3m16.2-6.7-2.1 2.1m-9.2 9.2-2.1 2.1m0-13.4 2.1 2.1m9.2 9.2 2.1 2.1"/>',
    panel: '<rect x="3.5" y="5" width="17" height="14" rx="2"/><path d="M9 5v14"/>',
  };
  const glyph = name => '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+icons[name]+'</svg>';
  function withIcon(element, name) {
    if (!element) return;
    const label = document.createElement('span');
    label.className = 'chat-nav-label';
    label.textContent = element.textContent.trim();
    element.title = label.textContent;
    element.setAttribute('aria-label',label.textContent);
    element.innerHTML = glyph(name);
    element.append(label);
  }
  const modes = {learning:'循序渐进学习', cross:'文理交叉', levels:'高低层次', branches:'学科分支'};
  const formatDate = new Intl.DateTimeFormat('zh-CN',{month:'long',day:'numeric'});
  const fullDate = new Intl.DateTimeFormat('zh-CN',{year:'numeric',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'});
  const $ = id => document.getElementById(id);
  const page = $('history-results');
  let active = new Set();

  function node(tag, className, label) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (label) element.textContent = label;
    return element;
  }

  async function fetchHistory(params) {
    const response = await fetch('/api/chat-history?' + new URLSearchParams(params),{cache:'no-store'});
    if (!response.ok) throw new Error('读取记录失败，请重试。');
    return response.json();
  }

  function markActive(row) {
    row.querySelector('.chat-spin').hidden = !active.has(row.getAttribute('href'));
  }

  function rowOf(item, full = false) {
    const row = node('a', 'chat-record');
    row.href = item.url;
    row.title = item.title;
    if (row.pathname === location.pathname) row.setAttribute('aria-current','page');
    const title = node('span','chat-record-title',item.title);
    const spin = node('span','chat-spin');
    spin.setAttribute('role','img');
    spin.setAttribute('aria-label','正在生成');
    spin.title = '正在生成';
    row.append(title,spin);
    if (full) {
      const mode = item.mode === 'learning' ? modes.learning : (modes[item.mode] || '交叉探讨');
      const date = new Date(item.at);
      const time = node('time','history-date',Number.isNaN(+date) ? '' : formatDate.format(date));
      if (!Number.isNaN(+date)) {
        time.dateTime = date.toISOString();
        time.title = fullDate.format(date);
      }
      row.append(node('span','history-mode',mode),time);
    }
    markActive(row);
    return row;
  }

  function updateActive(urls) {
    active = new Set(urls || []);
    document.querySelectorAll('.chat-record').forEach(markActive);
  }

  let aside, lastItems, lastRead = 0, reading = false;
  async function loadRecent() {
    const recent = aside.querySelector('[data-chat-recent]');
    const items = aside.querySelector('[data-chat-items]');
    const data = await fetchHistory({limit:18});
    updateActive(data.active);
    lastRead = Date.now();
    const next = JSON.stringify(data.records);
    if (next !== lastItems) {
      lastItems = next;
      items.replaceChildren(...data.records.map(item => rowOf(item)));
      recent.hidden = data.records.length === 0;
    }
  }

  async function refresh() {
    if (document.hidden || reading) return;
    reading = true;
    try {
      if (Date.now() - lastRead > 30000) await loadRecent();
      else updateActive((await fetchHistory({status:'1'})).active);
    } catch {
      if (lastItems === undefined) aside.querySelector('[data-chat-recent]').hidden = true;
    } finally {
      reading = false;
    }
  }

  function mountSide(side) {
    if (!side || aside) return;
    aside = side;
    aside.classList.add('chat-sidebar');
    aside.id ||= 'chat-sidebar';
    const brand = aside.querySelector('.brand');
    const brandText = document.createElement('span');
    brandText.textContent = brand.textContent.trim();
    brand.innerHTML = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21v-8M12 16c0-5 3.6-8 8-8 0 4.5-3.4 8-8 8M12 13c0-5-3.5-8-8-8 0 4.5 3.5 8 8 8"/></svg>';
    brand.append(brandText);
    const logo = node('div','chat-logo-row');
    brand.before(logo);
    logo.append(brand);
    const newLink = aside.querySelector('.chat-new');
    withIcon(newLink,'new');
    withIcon(aside.querySelector('.history-link'),'history');
    withIcon(aside.querySelector('#settings-open, #app-open-settings'),'settings');
    const toolsMenu = aside.querySelector('.chat-utility .chat-menu');
    if (window.desktop?.invoke && toolsMenu) {
      const feedback = node('p','side-label');
      feedback.setAttribute('role','status');
      feedback.hidden = true;
      toolsMenu.closest('.chat-utility').after(feedback);
      const button = node('button','navitem','导入学习项目');
      button.type = 'button';
      button.addEventListener('click',async () => {
        feedback.hidden = true;
        button.disabled = true;
        toolsMenu.previousElementSibling.focus();
        try {
          const result = await window.desktop.invoke('import');
          if (!result.ok) throw new Error(result.error);
        } catch (error) {
          feedback.hidden = false;
          feedback.textContent = '导入学习项目失败：'+error.message;
        } finally {
          button.disabled = false;
        }
      });
      toolsMenu.append(button);
    }
    document.querySelector('.desktop-home .chat-new')?.addEventListener('click',event => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      $('workspace-question').focus();
    });
    const header = node('div','chat-mobile-bar');
    const toggle = node('button','chat-icon-button chat-mobile-toggle');
    toggle.type = 'button';
    toggle.title = '打开对话侧栏';
    toggle.setAttribute('aria-label','打开对话侧栏');
    toggle.setAttribute('aria-expanded','false');
    toggle.setAttribute('aria-controls',aside.id);
    toggle.innerHTML = glyph('panel');
    const collapse = toggle.cloneNode(true);
    collapse.classList.replace('chat-mobile-toggle','chat-collapse');
    logo.append(collapse);
    const desktopSize = matchMedia('(min-width:768px)');
    const wide = matchMedia('(min-width:1024px)');
    let expanded = wide.matches;
    const shade = node('button','chat-sidebar-shade');
    shade.type = 'button';
    shade.tabIndex = -1;
    shade.setAttribute('aria-label','关闭对话侧栏');
    const host = document.querySelector('.chat-page-header, .desktop-home .topbar, #app > .top, .discussion-hero, .legacy-head');
    if (host) host.prepend(toggle);
    else { header.append(toggle); aside.after(header); }
    aside.before(shade);
    const drawerOpen = () => document.body.classList.contains('chat-sidebar-open');
    function open(value, focus = true) {
      if (desktopSize.matches) {
        expanded = value;
        document.body.classList.toggle('chat-sidebar-collapsed',!value);
        collapse.setAttribute('aria-expanded',String(value));
        const label = value ? '收起对话侧栏' : '展开对话侧栏';
        collapse.setAttribute('aria-label',label);
        collapse.title = label;
      } else {
        document.body.classList.toggle('chat-sidebar-open',value);
        toggle.setAttribute('aria-expanded',String(value));
        if (focus) (value ? collapse : toggle).focus();
      }
    }
    function resize() {
      document.body.classList.remove('chat-sidebar-open');
      toggle.setAttribute('aria-expanded','false');
      if (desktopSize.matches) open(wide.matches,false);
      else {
        document.body.classList.remove('chat-sidebar-collapsed');
        collapse.setAttribute('aria-expanded','true');
        collapse.setAttribute('aria-label','关闭对话侧栏');
        collapse.title = '关闭对话侧栏';
      }
    }
    wide.addEventListener('change',resize);
    desktopSize.addEventListener('change',resize);
    resize();
    toggle.addEventListener('click',() => open(!drawerOpen()));
    collapse.addEventListener('click',() => open(desktopSize.matches ? !expanded : false));
    shade.addEventListener('click',() => open(false));
    aside.addEventListener('click',event => {
      if (event.target.closest('[data-workspace],a[href]') && drawerOpen()) open(false,false);
    });
    document.addEventListener('keydown',event => {
      if (document.querySelector('dialog[open],.settings-overlay:not([hidden]),.modal:not([hidden])')) return;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'b' && !event.target.closest('input,textarea,[contenteditable]')) {
        event.preventDefault();
        open(desktopSize.matches ? !expanded : !drawerOpen());
      }
      if (!drawerOpen()) return;
      if (event.key === 'Escape') { open(false); return; }
      if (event.key === 'Tab') {
        const controls = [...aside.querySelectorAll('a[href],button,summary')].filter(item => item.getClientRects().length);
        const first = controls[0], last = controls.at(-1);
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
        if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      }
    });
    document.addEventListener('click',event => {
      document.querySelectorAll('.chat-overflow[open]').forEach(menu => {
        if (!menu.contains(event.target) || event.target.closest('.chat-menu a,.chat-menu button')) menu.open = false;
      });
    });
    document.addEventListener('keydown',event => {
      if (event.key !== 'Escape') return;
      const menu = document.querySelector('.chat-overflow[open]');
      if (menu?.contains(document.activeElement)) {
        menu.open = false;
        menu.querySelector('summary').focus();
      }
    });
    const historyLink = aside.querySelector('a[href="/learn/"]');
    if (location.pathname === '/learn/') historyLink?.setAttribute('aria-current','page');
    const tree = side.querySelector('[data-chat-items]');
    function highlight() {
      tree.querySelectorAll('.chat-record').forEach(row => {
        if (row.pathname === location.pathname) row.setAttribute('aria-current','page');
        else row.removeAttribute('aria-current');
      });
    }
    window.ChatHistory.refresh = () => { lastRead = 0; highlight(); return refresh(); };
    addEventListener('pageshow',event => { if (event.persisted) window.ChatHistory.refresh(); });
    document.addEventListener('visibilitychange',() => { if (!document.hidden) window.ChatHistory.refresh(); });
    setInterval(refresh,2200);
    refresh();
  }

  function temporaryMode(button, note, {locked=false, record=false}={}) {
    let enabled = locked || new URLSearchParams(location.search).has('temporary');
    const privateScope = 'tempfiles-' + crypto.randomUUID().replaceAll('-','');
    const apply = () => {
      button.setAttribute('aria-pressed',String(enabled));
      note.hidden = !enabled;
      document.body.classList.toggle('temporary-chat',enabled);
      if (!record) window.FileUI?.useDraftScope(enabled ? privateScope : null);
    };
    button.disabled = locked;
    button.addEventListener('click',() => {
      if (button.disabled) return;
      if (window.FileUI?.isUploading()) {
        note.textContent = '请等附件上传完成后再切换。';
        note.hidden = false;
        return;
      }
      enabled = !enabled;
      note.textContent = '这次对话不会出现在历史记录中，退出应用后清除。';
      const url = new URL(location.href);
      if (enabled) url.searchParams.set('temporary','1'); else url.searchParams.delete('temporary');
      history.replaceState(history.state,'',url);
      apply();
    });
    apply();
    return {get enabled(){return enabled;}};
  }
  const sideNarrow = matchMedia('(max-width:767px)');
  const background = '#app-side,#app,.discussion-header,main.page';
  function updateSideInert() {
    const cover = sideNarrow.matches && document.body.classList.contains('has-side-answer');
    for (const region of document.querySelectorAll(background)) {
      if (cover && !region.inert) {
        region.dataset.sideCovered = '';
        region.inert = true;
      } else if (!cover && Object.hasOwn(region.dataset,'sideCovered')) {
        region.inert = false;
        delete region.dataset.sideCovered;
      }
    }
  }
  sideNarrow.addEventListener('change',updateSideInert);
  function showSideAnswer(panel,open) {
    panel.hidden = !open;
    document.body.classList.toggle('has-side-answer',open);
    updateSideInert();
  }
  window.ChatHistory = {mountSide,temporaryMode,showSideAnswer};
  if (page) {
    const search = $('history-search');
    const status = $('history-message');
    const pagination = $('history-pagination');
    const prev = $('history-prev');
    const next = $('history-next');
    let currentPage = 1, timer = 0, version = 0;
    const urlState = () => new URLSearchParams(location.search);
    search.value = urlState().get('q') || '';

    async function render(number) {
      const request = ++version;
      const q = search.value.trim();
      status.textContent = '正在读取记录…';
      try {
        const data = await fetchHistory({q,page:number});
        if (request !== version) return;
        active = new Set(data.active);
        currentPage = data.page;
        const url = new URL(location.href);
        if (q) url.searchParams.set('q',q); else url.searchParams.delete('q');
        if (data.page > 1) url.searchParams.set('page',data.page); else url.searchParams.delete('page');
        history.replaceState(null,'',url);
        page.replaceChildren();
        if (data.records.length) {
          const sections = new Map();
          const now = new Date();
          const today = new Date(now.getFullYear(),now.getMonth(),now.getDate());
          for (const record of data.records) {
            const date = new Date(record.at);
            const day = new Date(date.getFullYear(),date.getMonth(),date.getDate());
            const age = (today-day)/86400000;
            const label = !Number.isFinite(age) ? '日期未知' : age < 1 ? '今天' : age < 2 ? '昨天' : age < 8 ? '最近 7 天' : '更早';
            if (!sections.has(label)) sections.set(label,[]);
            sections.get(label).push(record);
          }
          for (const [label, records] of sections) {
            const section = node('section','history-group');
            section.append(node('h2',null,label),...records.map(item => rowOf(item,true)));
            page.append(section);
          }
        }
        updateActive(data.active);
        status.textContent = data.total ? '' : q ? '没有找到匹配的记录。' : '还没有对话记录。';
        pagination.hidden = data.pages <= 1;
        prev.disabled = data.page <= 1;
        next.disabled = data.page >= data.pages;
        $('history-count').textContent = data.page + ' / ' + data.pages;
      } catch (error) {
        if (request !== version) return;
        const retry = node('button',null,'重试');
        retry.type = 'button';
        retry.addEventListener('click',() => render(number),{once:true});
        status.replaceChildren(document.createTextNode(error.message + ' '),retry);
      }
    }

    search.addEventListener('input',() => {
      version++;
      clearTimeout(timer);
      timer = setTimeout(() => render(1),180);
    });
    prev.addEventListener('click',() => render(currentPage-1));
    next.addEventListener('click',() => render(currentPage+1));
    addEventListener('pageshow',event => { if (event.persisted) render(currentPage); });
    render(urlState().get('page') || 1);
  }
})();

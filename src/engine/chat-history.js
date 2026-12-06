(() => {
  const icons = {
    new: '<path d="M12 5v14M5 12h14"/>',
    library: '<path d="M4 4h6v16H4zM13 4h6v16h-6M7 8h.01M16 8h.01"/>',
    history: '<path d="M9 7h10M9 12h10M9 17h10M5 7h.01M5 12h.01M5 17h.01"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2.5v3m0 13v3m9.5-9.5h-3m-13 0h-3m16.2-6.7-2.1 2.1m-9.2 9.2-2.1 2.1m0-13.4 2.1 2.1m9.2 9.2 2.1 2.1"/>',
    panel: '<rect x="3.5" y="5" width="17" height="14" rx="2"/><path d="M9 5v14"/>',
    more: '<path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="3"/>',
    pin: '<path d="m15 3 6 6-3 1-3 4v3H7v-3l4-7 1-3M12 17v4"/>',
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
  const modes = {learning:'延伸（循序渐进）', cross:'文理互补', levels:'高低维（理科优化）', branches:'多视角（文科优化）'};
  const formatDate = new Intl.DateTimeFormat('zh-CN',{month:'long',day:'numeric'});
  const fullDate = new Intl.DateTimeFormat('zh-CN',{year:'numeric',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'});
  const $ = id => document.getElementById(id);
  const page = $('history-results');
  let active = new Set();
  let selectionEnabled=false,refreshHistoryPage=()=>{};
  const selectedRecords=new Map(),recordItems=new Map(),selectionToolbars=[];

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

  const focusSearch = () => { const input=$('history-search');input?.focus();input?.select(); };
  document.addEventListener('keydown',event=>{
    if(!(event.ctrlKey||event.metaKey)||event.altKey||event.shiftKey||event.key.toLowerCase()!=='k')return;
    if(document.querySelector('dialog[open],.settings-overlay:not([hidden]),.modal:not([hidden])'))return;
    event.preventDefault();
    if(page)focusSearch();
    else location.assign('/learn/#history-search');
  });

  let recordMenu, recordDialog, menuButton, noticeTimer;
  function button(label,className) {
    const element=node('button',className,label);
    element.type='button';
    return element;
  }
  const recordKey=item=>item.kind+':'+item.id;
  function updateSelectionUI() {
    for(const row of document.querySelectorAll('.chat-record-row[data-record-key]')){
      const item=recordItems.get(row.dataset.recordKey),canSelect=selectionEnabled&&item?.canDelete&&row.dataset.deleted!=='true';
      let checkbox=row.querySelector('.chat-record-select');
      if(canSelect&&!checkbox){checkbox=document.createElement('input');checkbox.type='checkbox';checkbox.className='chat-record-select';checkbox.addEventListener('click',event=>event.stopPropagation());checkbox.addEventListener('change',event=>{const item=recordItems.get(row.dataset.recordKey);if(!item?.canDelete)return;const key=recordKey(item);if(event.currentTarget.checked)selectedRecords.set(key,item);else selectedRecords.delete(key);updateSelectionUI();});row.prepend(checkbox);}
      if(!canSelect){checkbox?.remove();row.classList.remove('is-selecting');continue;}
      row.classList.add('is-selecting');checkbox.checked=selectedRecords.has(row.dataset.recordKey);checkbox.setAttribute('aria-label','选择「'+item.title+'」');
    }
    for(const toolbar of selectionToolbars){
      const disabled=toolbar.dataset.deleted==='true';toolbar.hidden=disabled;
      const toggle=toolbar.querySelector('[data-selection-toggle]'),all=toolbar.querySelector('[data-selection-all]'),pin=toolbar.querySelector('[data-selection-pin]'),project=toolbar.querySelector('[data-selection-project]'),remove=toolbar.querySelector('[data-selection-delete]'),cancel=toolbar.querySelector('[data-selection-cancel]'),count=toolbar.querySelector('[data-selection-count]');
      toggle.hidden=selectionEnabled;all.hidden=pin.hidden=project.hidden=remove.hidden=cancel.hidden=count.hidden=!selectionEnabled;
      const selected=[...selectedRecords.values()];
      all.disabled=selectedRecords.size===0;pin.disabled=project.disabled=remove.disabled=selectedRecords.size===0;
      pin.textContent=selected.length&&selected.every(item=>item.pinnedAt)?'取消置顶所选':'置顶所选';
      const root=toolbar.dataset.scope==='history'?page:aside?.querySelector('[data-chat-items]');
      const records=[...(root?.querySelectorAll('.chat-record-row[data-can-delete="true"]')||[])].map(row=>recordItems.get(row.dataset.recordKey)).filter(Boolean);
      all.textContent=records.length&&records.every(item=>selectedRecords.has(recordKey(item)))?'取消本页':'全选本页';count.textContent='已选 '+selectedRecords.size+' 条';
    }
  }
  function setSelectionMode(enabled){selectionEnabled=enabled;if(!enabled)selectedRecords.clear();updateSelectionUI();}
  function toggleSelected(item){if(!item?.canDelete)return;const key=recordKey(item);if(selectedRecords.has(key))selectedRecords.delete(key);else selectedRecords.set(key,item);updateSelectionUI();}
  function selectionToolbar(scope){
    const toolbar=node('div','chat-selection-toolbar');toolbar.dataset.scope=scope;
    const toggle=button('多选','chat-selection-toggle');toggle.dataset.selectionToggle='';
    const all=button('全选本页','chat-selection-all');all.dataset.selectionAll='';all.hidden=true;
    const pin=button('置顶所选','chat-selection-pin');pin.dataset.selectionPin='';pin.hidden=true;pin.disabled=true;
    const project=button('加入项目','chat-selection-project');project.dataset.selectionProject='';project.hidden=true;project.disabled=true;
    const remove=button('删除所选','chat-selection-delete');remove.dataset.selectionDelete='';remove.hidden=true;remove.disabled=true;
    const cancel=button('取消','chat-selection-cancel');cancel.dataset.selectionCancel='';cancel.hidden=true;
    const count=node('span','chat-selection-count','已选 0 条');count.dataset.selectionCount='';count.hidden=true;
    toolbar.append(toggle,all,pin,project,remove,cancel,count);selectionToolbars.push(toolbar);
    toggle.addEventListener('click',()=>setSelectionMode(true));cancel.addEventListener('click',()=>setSelectionMode(false));
    all.addEventListener('click',()=>{
      const root=scope==='history'?page:aside?.querySelector('[data-chat-items]');
      const items=[...(root?.querySelectorAll('.chat-record-row[data-can-delete="true"]')||[])].map(row=>recordItems.get(row.dataset.recordKey)).filter(Boolean);
      const complete=items.length&&items.every(item=>selectedRecords.has(recordKey(item)));
      for(const item of items){const key=recordKey(item);if(complete)selectedRecords.delete(key);else selectedRecords.set(key,item);}updateSelectionUI();
    });
    pin.addEventListener('click',()=>bulkPin([...selectedRecords.values()],pin));
    project.addEventListener('click',()=>askBulkProject([...selectedRecords.values()],project));
    remove.addEventListener('click',()=>askBulkDelete([...selectedRecords.values()],remove));return toolbar;
  }
  function announce(message) {
    let notice=$('chat-action-notice');
    if(!notice){
      notice=node('div','chat-action-notice');
      notice.id='chat-action-notice';
      notice.setAttribute('role','status');
      document.body.append(notice);
    }
    notice.textContent=message;
    notice.hidden=false;
    clearTimeout(noticeTimer);
    noticeTimer=setTimeout(()=>{notice.hidden=true;},4200);
  }
  async function changeRecord(item,action,title) {
    const params=new URLSearchParams({kind:item.kind,id:item.id});
    const method={delete:'DELETE',restore:'POST',rename:'PATCH',pin:'PATCH'}[action];
    const body=action==='rename'?{title}:action==='pin'?{pinned:!item.pinnedAt}:{};
    if(action==='restore')params.set('action','restore');
    const response=await fetch('/api/chat-history?'+params,{
      method,headers:{'Content-Type':'application/json'},...(method==='DELETE'?{}:{body:JSON.stringify(body)}),
    });
    const result=await response.json();
    if(!response.ok)throw new Error(result.message || '操作失败，请重试。');
    if(action==='delete'&&location.pathname===item.url){
      location.replace(item.kind==='learning'?'/?mode=learning':'/');
      return;
    }
    if(action==='rename'){
      document.dispatchEvent(new CustomEvent('chat-renamed',{detail:{url:item.url,title}}));
    }
    document.dispatchEvent(new Event('chat-history-changed'));
    announce({delete:'对话已移至「已删除」',restore:'对话已恢复',rename:'名称已更新',pin:item.pinnedAt?'已取消置顶':'已置顶'}[action]);
  }
  function askRecordAction(item,action,trigger) {
    if(!recordDialog){
      recordDialog=node('dialog','chat-settings chat-record-dialog');
      recordDialog.setAttribute('aria-labelledby','chat-record-dialog-title');
      document.body.append(recordDialog);
    }
    const deleting=action==='delete';
    const heading=node('h2',null,deleting?'删除对话？':'重命名对话');
    heading.id='chat-record-dialog-title';
    const form=node('form');
    const label=node('label',null,'对话标题');
    const input=node('input');
    input.required=true;
    input.maxLength=80;
    input.value=item.title;
    label.append(input);
    const description=node('p','chat-record-description','「'+item.title+'」将从历史列表移出，可在「全部记录 → 已删除」恢复。'+(active.has(item.url)?'正在生成的回答会停止。':''));
    const error=node('p','chat-record-error');
    error.setAttribute('role','alert');
    const footer=node('div','chat-record-dialog-actions');
    const cancel=button('取消','chat-action-button');
    const confirm=button(deleting?'删除':'保存','chat-action-button '+(deleting?'is-danger':'is-primary'));
    confirm.type='submit';
    footer.append(cancel,confirm);
    form.append(deleting?description:label,error,footer);
    recordDialog.replaceChildren(heading,form);
    cancel.addEventListener('click',()=>recordDialog.close());
    recordDialog.onclose=()=>{if(trigger.isConnected)trigger.focus();};
    recordDialog.oncancel=event=>{if(confirm.disabled)event.preventDefault();};
    form.addEventListener('submit',async event=>{
      event.preventDefault();
      if(confirm.disabled)return;
      if(!deleting&&!input.value.trim()){error.textContent='请输入对话标题。';input.focus();return;}
      confirm.disabled=cancel.disabled=true;
      input.disabled=true;
      error.textContent='';
      try{
        await changeRecord(item,action,input.value.trim());
        recordDialog.close();
      }catch(problem){
        error.textContent=problem.message;
        confirm.disabled=cancel.disabled=input.disabled=false;
      }
    });
    recordDialog.showModal();
    if(deleting)cancel.focus();else{input.focus();input.select();}
  }

  function askBulkDelete(items,trigger){
    if(!items.length)return;
    if(!recordDialog){recordDialog=node('dialog','chat-settings chat-record-dialog');recordDialog.setAttribute('aria-labelledby','chat-record-dialog-title');document.body.append(recordDialog);}
    const heading=node('h2',null,'删除 '+items.length+' 条对话？');heading.id='chat-record-dialog-title';
    const form=node('form'),description=node('p','chat-record-description','所选对话会移到「已删除」，之后可以恢复。'+items.slice(0,3).map(item=>'\n· '+item.title).join('')+(items.length>3?'\n还有 '+(items.length-3)+' 条':''));
    const error=node('p','chat-record-error');error.setAttribute('role','status');
    const footer=node('div','chat-record-dialog-actions'),cancel=button('取消','chat-action-button'),confirm=button('删除所选','chat-action-button is-danger');confirm.type='submit';footer.append(cancel,confirm);form.append(description,error,footer);recordDialog.replaceChildren(heading,form);
    cancel.addEventListener('click',()=>recordDialog.close());recordDialog.onclose=()=>{if(trigger.isConnected)trigger.focus();};recordDialog.oncancel=event=>{if(confirm.disabled)event.preventDefault();};
    recordDialog.showModal();confirm.focus();
    form.addEventListener('submit',async event=>{
      event.preventDefault();if(confirm.disabled)return;confirm.disabled=cancel.disabled=true;error.textContent='正在删除…';
      const results=await Promise.allSettled(items.map(async item=>{
        const params=new URLSearchParams({kind:item.kind,id:item.id}),response=await fetch('/api/chat-history?'+params,{method:'DELETE',headers:{'Content-Type':'application/json'}}),result=await response.json();
        if(!response.ok)throw Error(result.message||'删除失败');return item;
      }));
      const removed=results.filter(result=>result.status==='fulfilled').map(result=>result.value);
      for(const item of removed)selectedRecords.delete(recordKey(item));
      const failures=results.filter(result=>result.status==='rejected');recordDialog.close();document.dispatchEvent(new Event('chat-history-changed'));
      if(!failures.length)setSelectionMode(false);else{selectionEnabled=true;updateSelectionUI();announce('已删除 '+removed.length+' 条，'+failures.length+' 条失败，失败项仍保留在选择中。');}
      const current=removed.find(item=>location.pathname===item.url);
      if(current)location.replace(current.kind==='learning'?newURL('learning'):'/');
      else if(page)await refreshHistoryPage();
    });
  }

  async function bulkPin(items,control){
    if(!items.length||control.disabled)return;
    const pinned=items.every(item=>item.pinnedAt);
    control.disabled=true;
    const results=await Promise.allSettled(items.map(async item=>{
      const params=new URLSearchParams({kind:item.kind,id:item.id}),response=await fetch('/api/chat-history?'+params,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({pinned:!pinned})}),result=await response.json();
      if(!response.ok)throw Error(result.message||'置顶操作失败');
      return item;
    }));
    const changed=results.filter(result=>result.status==='fulfilled').map(result=>result.value),failed=results.length-changed.length,at=pinned?'':new Date().toISOString();
    for(const item of changed){const updated={...item,pinnedAt:at};selectedRecords.set(recordKey(item),updated);recordItems.set(recordKey(item),updated);}
    updateSelectionUI();document.dispatchEvent(new Event('chat-history-changed'));
    announce((pinned?'已取消置顶 ':'已置顶 ')+changed.length+' 条'+(failed?'，'+failed+' 条操作失败':'')+'。');
    if(page)await refreshHistoryPage();
  }

  async function askBulkProject(items,trigger){
    if(!items.length||trigger.disabled)return;
    trigger.disabled=true;
    try{
      const response=await fetch('/api/workspaces?view=active',{cache:'no-store'}),data=await response.json();
      if(!response.ok)throw Error(data.message||'读取项目失败');
      if(!data.workspaces?.length)throw Error('还没有可加入的项目，请先创建项目。');
      const form=node('form'),label=node('label','chat-record-project-label','加入项目'),select=node('select','chat-record-project-select');
      select.setAttribute('aria-label','选择要加入的项目');label.append(select);
      for(const workspace of data.workspaces){const option=node('option',null,workspace.title);option.value=workspace.id;select.append(option);}
      const status=node('p','chat-record-error');status.setAttribute('role','status');
      const footer=node('div','chat-record-dialog-actions'),cancel=button('取消','chat-action-button'),confirm=button('加入项目','chat-action-button is-primary');confirm.type='submit';footer.append(cancel,confirm);form.append(label,status,footer);
      if(!recordDialog){recordDialog=node('dialog','chat-settings chat-record-dialog');recordDialog.setAttribute('aria-labelledby','chat-record-dialog-title');document.body.append(recordDialog);}
      const heading=node('h2',null,'批量加入项目');heading.id='chat-record-dialog-title';recordDialog.replaceChildren(heading,form);
      cancel.addEventListener('click',()=>recordDialog.close());recordDialog.onclose=()=>{if(trigger.isConnected)trigger.focus();};recordDialog.oncancel=event=>{if(confirm.disabled)event.preventDefault();};
      recordDialog.showModal();select.focus();
      form.addEventListener('submit',async event=>{
        event.preventDefault();if(confirm.disabled)return;confirm.disabled=cancel.disabled=select.disabled=true;status.textContent='正在加入项目…';
        let joined=0,failed=0;
        for(const [index,item] of items.entries()){
          status.textContent='正在加入项目 '+(index+1)+' / '+items.length+'…';
          try{
            const result=await fetch('/api/workspaces/'+encodeURIComponent(select.value)+'/members',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind:item.kind,id:item.id})}),body=await result.json();
            if(!result.ok)throw Error(body.message||'加入项目失败');joined++;
          }catch{failed++;}
        }
        recordDialog.close();document.dispatchEvent(new Event('chat-history-changed'));
        announce('已将 '+joined+' 条对话加入项目'+(failed?'，'+failed+' 条操作失败':'')+'。');
        if(page)await refreshHistoryPage();
      });
    }catch(error){announce(error.message);}
    finally{trigger.disabled=false;}
  }

  function showRecordMenu(item,trigger) {
    if(!recordMenu){
      recordMenu=node('div','chat-record-menu');
      recordMenu.id='chat-record-menu';
      recordMenu.setAttribute('popover','auto');
      recordMenu.addEventListener('beforetoggle',event=>{
        if(event.newState==='closed')menuButton?.setAttribute('aria-expanded','false');
      });
      document.body.append(recordMenu);
      const dismiss=()=>{if(recordMenu.matches(':popover-open'))recordMenu.hidePopover();};
      document.addEventListener('scroll',dismiss,{capture:true,passive:true});
      window.addEventListener('resize',dismiss);
    }
    if(recordMenu.matches(':popover-open')){
      recordMenu.hidePopover();
      if(menuButton===trigger)return;
    }
    menuButton=trigger;
    const actions=[['重命名','rename'],[item.pinnedAt?'取消置顶':'置顶','pin'],['移到项目','workspace']];
    if(item.canDelete)actions.push(['删除','delete']);
    recordMenu.replaceChildren(...actions.map(([label,action])=>{
      const control=button(label,action==='delete'?'is-danger':null);
      control.addEventListener('click',()=>{
        recordMenu.hidePopover();
        if(action==='workspace'){
          window.ProjectUI?.chooseFor(item).catch(problem=>announce(problem.message));
        }else if(action==='pin'){
          trigger.focus();
          changeRecord(item,action).catch(problem=>announce(problem.message));
        }else askRecordAction(item,action,trigger);
      });
      return control;
    }));
    trigger.setAttribute('aria-expanded','true');
    recordMenu.showPopover();
    const anchor=trigger.getBoundingClientRect();
    const {width,height}=recordMenu.getBoundingClientRect();
    const left=Math.max(8,Math.min(innerWidth-width-8,anchor.right-width));
    const top=anchor.bottom+5+height<innerHeight ? anchor.bottom+5 : Math.max(8,anchor.top-height-5);
    recordMenu.style.left=left+'px';
    recordMenu.style.top=top+'px';
    recordMenu.firstElementChild.focus({preventScroll:true});
  }

  function markActive(row) {
    row.querySelector('.chat-spin').hidden = !active.has(row.getAttribute('href'));
  }

  function rowOf(item, full=false, deleted=false) {
    const wrap=node('div','chat-record-row');
    if(!deleted){const key=recordKey(item);wrap.dataset.recordKey=key;wrap.dataset.canDelete=String(!!item.canDelete);wrap.dataset.deleted='false';recordItems.set(key,item);}
    const row = node(deleted?'div':'a', 'chat-record');
    if(!deleted)row.href = item.url;
    if(!deleted)row.addEventListener('click',event=>{if(!selectionEnabled)return;event.preventDefault();toggleSelected(item);});
    row.title = item.title;
    if (row.pathname === location.pathname) row.setAttribute('aria-current','page');
    const title = node('span','chat-record-title');
    title.append(node('span','chat-record-title-text',item.title));
    const spin = node('span','chat-spin');
    spin.setAttribute('role','img');
    spin.setAttribute('aria-label','正在生成');
    spin.title = '正在生成';
    if(item.pinnedAt){
      const pin=node('span','chat-record-pin');
      pin.innerHTML=glyph('pin');
      pin.title='已置顶';
      pin.setAttribute('aria-label','已置顶');
      title.prepend(pin);
    }
    row.append(title,spin);
    if (full) {
      const mode = item.mode === 'learning' ? modes.learning : (modes[item.mode] || '分枝（多角度分析）');
      const date = new Date(item.at);
      const time = node('time','history-date',Number.isNaN(+date) ? '' : formatDate.format(date));
      if (!Number.isNaN(+date)) {
        time.dateTime = date.toISOString();
        time.title = fullDate.format(date);
      }
      row.append(node('span','history-mode',mode),time);
    }
    markActive(row);
    const more=button(deleted?'恢复':'','chat-record-action');
    if(deleted){
      more.setAttribute('aria-label','恢复 '+item.title);
      more.addEventListener('click',()=>{
        more.disabled=true;
        changeRecord(item,'restore').catch(problem=>announce(problem.message)).finally(()=>{more.disabled=false;});
      });
    }else{
      more.innerHTML=glyph('more');
      more.title='对话操作';
      more.setAttribute('aria-label','对话操作 '+item.title);
      more.setAttribute('aria-controls','chat-record-menu');
      more.setAttribute('aria-expanded','false');
      more.addEventListener('click',()=>showRecordMenu(item,more));
      wrap.addEventListener('contextmenu',event=>{event.preventDefault();showRecordMenu(item,more);});
    }
    wrap.append(row,more);
    return wrap;
  }

  function updateActive(urls) {
    active = new Set(urls || []);
    document.querySelectorAll('.chat-record').forEach(markActive);
  }

  let aside, lastItems, lastRead=0, recentVersion=0, reading=false;
  async function loadRecent() {
    const recent = aside.querySelector('[data-chat-recent]');
    const items = aside.querySelector('[data-chat-items]');
    const revision=++recentVersion;
    const data = await fetchHistory({limit:18});
    if(revision!==recentVersion)return;
    updateActive(data.active);
    lastRead = Date.now();
    const next = JSON.stringify(data.records);
    if (next !== lastItems) {
      lastItems = next;
      if(recordMenu?.matches(':popover-open')&&items.contains(menuButton))recordMenu.hidePopover();
      items.replaceChildren(...data.records.map(item => rowOf(item)));
      recent.hidden=false;
      if(!data.records.length)items.append(node('p','side-label','还没有对话。先提出一个问题。'));
      updateSelectionUI();
    }
  }

  async function refresh() {
    if (document.hidden || reading) return;
    reading = true;
    try {
      if (Date.now() - lastRead > 30000) await loadRecent();
      else updateActive((await fetchHistory({status:'1'})).active);
    } catch {
      if(lastItems===undefined){const items=aside.querySelector('[data-chat-items]'),retry=node('button','chat-text-button','重试');retry.onclick=()=>loadRecent().catch(()=>{});items.replaceChildren(node('p','side-label','记录暂时无法读取。'),retry);aside.querySelector('[data-chat-recent]').hidden=false;}
    } finally {
      reading = false;
    }
  }

  function lastMode(){try{const value=localStorage.getItem('last-learning-mode');if(['learning','discussion'].includes(value))return value;}catch{}return 'discussion';}
  function newURL(mode=lastMode(),workspace=''){const query=new URLSearchParams({mode});if(workspace)query.set('workspace',workspace);return '/?'+query;}
  function updateNewLinks(){if(!aside)return;const workspace=window.ProjectUI?.workspaceId||'';aside.querySelector('.chat-new').href=newURL(lastMode(),workspace);}
  function rememberMode(mode){if(!['learning','discussion'].includes(mode))return;try{localStorage.setItem('last-learning-mode',mode);}catch{}updateNewLinks();}
  function selectSideTab(value,focus=false){
    if(!aside)return;aside.dataset.sideTab=value;try{localStorage.setItem('chat-side-tab',value);}catch{}
    const tabs=[...aside.querySelectorAll('[data-side-tab]')];tabs.forEach(tab=>{const active=tab.dataset.sideTab===value;tab.setAttribute('aria-selected',String(active));tab.tabIndex=active?0:-1;if(active&&focus)tab.focus();});
    aside.querySelectorAll('[data-side-panel]').forEach(panel=>panel.hidden=panel.dataset.sidePanel!==value);
  }
  function sharedSide(side){
    const settings=side.querySelector('#settings-open,#app-open-settings'),dialogs=[...side.querySelectorAll('dialog')];
    side.replaceChildren();side.innerHTML=`<a class="brand" href="/">一问生枝</a>
    <div class="chat-new-row"><a class="chat-new" href="/">新对话</a></div>
    <div class="chat-side-browser"><div class="chat-side-tabs" role="tablist" aria-label="侧栏内容"><button id="side-recent-tab" role="tab" aria-controls="side-recent-panel" data-side-tab="recent">最近</button><button id="side-projects-tab" role="tab" aria-controls="side-projects-panel" data-side-tab="projects">项目</button></div>
    <section id="side-recent-panel" role="tabpanel" aria-labelledby="side-recent-tab" data-side-panel="recent"><div data-chat-recent><nav data-chat-items aria-label="最近对话"></nav></div></section>
    <section id="side-projects-panel" role="tabpanel" aria-labelledby="side-projects-tab" data-side-panel="projects" hidden></section></div>
    <nav class="chat-global-nav" aria-label="全局导航"><a class="mode history-link" href="/learn/">全部记录</a><a class="mode library-link" href="/library/">课程与收藏</a></nav>
    <div class="chat-utility"><details class="chat-overflow"><summary aria-label="更多功能" title="更多功能">⋯</summary><div class="chat-menu"></div></details></div>`;
    if(settings)side.querySelector('.chat-utility').prepend(settings);dialogs.forEach(dialog=>side.append(dialog));
    side.querySelector('[data-chat-recent]').prepend(selectionToolbar('recent'));
    const tabs=[...side.querySelectorAll('[data-side-tab]')];tabs.forEach((tab,index)=>{tab.onclick=()=>selectSideTab(tab.dataset.sideTab);tab.onkeydown=event=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;event.preventDefault();const next=event.key==='Home'?0:event.key==='End'?tabs.length-1:(index+(event.key==='ArrowRight'?1:-1)+tabs.length)%tabs.length;selectSideTab(tabs[next].dataset.sideTab,true);};});
    let initial=location.pathname==='/projects/'?'projects':'recent';try{initial=localStorage.getItem('chat-side-tab')||initial;}catch{}selectSideTab(initial==='projects'?'projects':'recent');
  }
  function mountSide(side) {
    if (!side || aside) return;
    aside = side;
    aside.classList.add('chat-sidebar');
    aside.id ||= 'chat-sidebar';
    sharedSide(aside);
    updateNewLinks();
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
    withIcon(aside.querySelector('.library-link'),'library');
    if(location.pathname==='/library/')aside.querySelector('.library-link').setAttribute('aria-current','page');
    withIcon(aside.querySelector('#settings-open, #app-open-settings'),'settings');
    const toolsMenu = aside.querySelector('.chat-utility .chat-menu');
    if(!window.desktop?.invoke)toolsMenu.closest('details').hidden=true;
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
    newLink.addEventListener('click',event=>{
      if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
      const mode=lastMode();rememberMode(mode);
      if(document.body.classList.contains('desktop-home')){event.preventDefault();document.dispatchEvent(new CustomEvent('chat-new-draft',{detail:{mode}}));}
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
      if (document.querySelector('dialog[open],.settings-overlay:not([hidden]),.modal:not([hidden])') || recordMenu?.matches(':popover-open')) return;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'b' && !event.target.closest('input,textarea,[contenteditable]')) {
        event.preventDefault();
        open(desktopSize.matches ? !expanded : !drawerOpen());
      }
      if (!drawerOpen()) return;
      if (event.key === 'Escape') { open(false); return; }
      if (event.key === 'Tab') {
        const controls = [...aside.querySelectorAll('a[href],button,summary,input,select,textarea')].filter(item => item.getClientRects().length);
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
    document.addEventListener('chat-history-changed',()=>loadRecent().catch(problem=>announce(problem.message)));
    addEventListener('pageshow',event => { if (event.persisted) window.ChatHistory.refresh(); });
    document.addEventListener('visibilitychange',() => { if (!document.hidden) window.ChatHistory.refresh(); });
    setInterval(refresh,2200);
    refresh();
    if(!document.getElementById('projects-script')){
      const script=document.createElement('script');script.id='projects-script';script.src='/projects.js';
      window.ProjectUIReady=new Promise((resolve,reject)=>{script.onload=()=>resolve(window.ProjectUI?.ready);script.onerror=()=>reject(Error('项目入口未能加载，请刷新页面'));});
      window.ProjectUIReady.catch(()=>{});document.body.append(script);
    }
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
  window.ChatHistory = {mountSide,temporaryMode,showSideAnswer,lastMode,newURL,rememberMode,selectSideTab,updateNewLinks};
  if (page) {
    const search = $('history-search');
    const status = $('history-message');
    const trash = $('history-trash');
    const pagination = $('history-pagination');
    const prev = $('history-prev');
    const next = $('history-next');
    let currentPage = 1, timer = 0, version = 0;
    const bulkToolbar=selectionToolbar('history');page.before(bulkToolbar);
    const urlState = () => new URLSearchParams(location.search);
    search.value = urlState().get('q') || '';
    let deleted=urlState().get('view')==='deleted';

    async function render(number) {
      const request = ++version;
      const q = search.value.trim();
      status.textContent = '正在读取记录…';
      try {
        trash.setAttribute('aria-pressed',String(deleted));
        bulkToolbar.dataset.deleted=String(deleted);
        if(deleted&&selectionEnabled)setSelectionMode(false);else updateSelectionUI();
        search.placeholder=deleted?'搜索已删除对话':'搜索对话';
        const data = await fetchHistory({q,page:number,view:deleted?'deleted':'all'});
        if (request !== version) return;
        active = new Set(data.active);
        currentPage = data.page;
        const url = new URL(location.href);
        if (q) url.searchParams.set('q',q); else url.searchParams.delete('q');
        if (data.page > 1) url.searchParams.set('page',data.page); else url.searchParams.delete('page');
        if(deleted)url.searchParams.set('view','deleted');else url.searchParams.delete('view');
        history.replaceState(null,'',url);
        if(recordMenu?.matches(':popover-open')&&page.contains(menuButton))recordMenu.hidePopover();
        page.replaceChildren();
        if (data.records.length) {
          const sections = new Map();
          const now = new Date();
          const today = new Date(now.getFullYear(),now.getMonth(),now.getDate());
          for (const record of data.records) {
            const date = new Date(record.at);
            const day = new Date(date.getFullYear(),date.getMonth(),date.getDate());
            const age = (today-day)/86400000;
            const label = record.pinnedAt ? '已置顶' : !Number.isFinite(age) ? '日期未知' : age < 1 ? '今天' : age < 2 ? '昨天' : age < 8 ? '最近 7 天' : '更早';
            if (!sections.has(label)) sections.set(label,[]);
            sections.get(label).push(record);
          }
          for (const [label, records] of sections) {
            const section = node('section','history-group');
            section.append(node('h2',null,label),...records.map(item => rowOf(item,true,deleted)));
            page.append(section);
          }
        }
        updateActive(data.active);
        updateSelectionUI();
        status.textContent = data.total ? '' : q ? '没有找到匹配的记录。' : deleted ? '还没有已删除的对话。' : '还没有对话记录。';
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
    refreshHistoryPage=()=>render(currentPage);

    search.addEventListener('input',() => {
      version++;
      clearTimeout(timer);
      timer = setTimeout(() => render(1),180);
    });
    trash.addEventListener('click',()=>{deleted=!deleted;clearTimeout(timer);render(1);});
    document.addEventListener('chat-history-changed',()=>{clearTimeout(timer);render(currentPage);});
    prev.addEventListener('click',() => render(currentPage-1));
    next.addEventListener('click',() => render(currentPage+1));
    addEventListener('pageshow',event => { if (event.persisted) render(currentPage); });
    render(urlState().get('page') || 1);
    if(location.hash==='#history-search')focusSearch();
  }
})();

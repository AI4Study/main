(()=>{
  const UI=window.VibeUI,$=id=>document.getElementById(id);let turns=[],html='',ctrl,busy=false,transfers=new Map();
  const run=fn=>async()=>{try{await fn();}catch(e){$('status').textContent=e.name==='AbortError'?'已停止，之前的讲解仍保留。':e.message;}};
  function controls(){
    $('generate').disabled=busy;$('new').disabled=busy;$('stop').hidden=!busy;
    $('attach').disabled=busy||!turns.length||$('integration').value==='independent';
    $('generate').textContent=turns.length?'继续追问':'讲懂这个';
  }
  async function parents(){
    const project=$('project').value;$('parent').innerHTML='<option value="">主对话</option>';
    $('include-context').disabled=!project;if(!project)$('include-context').checked=false;
    if(project){const {pages}=await UI.request('/api/tree?slug='+encodeURIComponent(project));for(const p of pages||[])if(p.id&&p.retention!=='temporary')$('parent').add(new Option(p.title,p.id));}
  }
  $('generate').onclick=run(async()=>{
    if(busy)return;
    const question=$('question').value.trim();if(!question)throw Error('先输入想弄懂的问题');
    if(turns.length>=24)throw Error('这段对话已满24轮，请先保存，再开始新对话。');
    busy=true;controls();
    try{
      const cfg=await UI.request('/api/provider');if(!cfg.keySet)return UI.settings();
      ctrl=new AbortController();$('live').textContent='';$('live').hidden=false;
      const j=await window.VibeStream.quick({question,history:turns,slug:$('project').value,sourceThread:$('parent').value,includeContext:$('include-context').checked,fast:$('fast').checked},
        {signal:ctrl.signal,onProgress:p=>{$('live').textContent=p.text;$('status').textContent=p.status+' · 已等待 '+Math.floor(p.elapsedMs/1000)+' 秒'+(p.firstTextMs!==null?' · 首段 '+(p.firstTextMs/1000).toFixed(1)+' 秒':'');}});
      turns.push({question,blocks:j.blocks});if($('question').value.trim()===question)$('question').value='';$('attached').textContent='';
      const preview=await UI.request('/api/desktop/render',{turns});html=preview.html;$('preview').src=preview.url;
      $('result').hidden=false;$('actions').hidden=false;$('live').hidden=true;
      $('status').textContent='第 '+turns.length+' 轮已完成，可继续追问。'+(j.firstTextMs!==null?'首段 '+(j.firstTextMs/1000).toFixed(1)+' 秒。':'');
    }finally{busy=false;controls();}
  });
  $('stop').onclick=()=>ctrl?.abort();$('settings').onclick=run(()=>UI.settings());
  $('new').onclick=()=>{turns=[];html='';transfers.clear();$('result').hidden=true;$('actions').hidden=true;$('live').hidden=true;$('attached').textContent='';$('question').value='';$('status').textContent='已开始独立的新对话。';controls();};
  $('save').onclick=run(()=>UI.saveHTML(html,turns[0]?.question||'快速讲解'));
  $('integration').onchange=controls;$('project').onchange=run(parents);
  $('attach').onclick=run(async()=>{
    if(!turns.length||$('integration').value==='independent')return;
    $('attach').disabled=true;
    try{const target=[$('project').value,$('parent').value,$('integration').value].join('|');if(!transfers.has(target))transfers.set(target,crypto.randomUUID());const j=await UI.request('/api/quicklearn/carry',{transferId:transfers.get(target),turns,slug:$('project').value,sourceThread:$('parent').value,mode:$('integration').value});
      $('attached').innerHTML='<a href="/'+encodeURIComponent(j.slug)+'/#t='+encodeURIComponent(j.thread)+'">已保存，打开学习树</a>';
    }finally{controls();}
  });
  UI.request('/api/projects').then(async({topics})=>{for(const t of topics||[])$('project').add(new Option(t.title,t.slug));const params=new URLSearchParams(location.search);if(params.get('slug'))$('project').value=params.get('slug');await parents();if(params.get('thread'))$('parent').value=params.get('thread');}).catch(e=>$('status').textContent=e.message);
  controls();
})();

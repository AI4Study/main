(() => {
  const $=id=>document.getElementById(id);
  let topic, host, scroll, menu, selectionTools, status, sections=[], pdf, pdfjs, observer, revision=0;
  let scale=1, active=1, selected=null, regionMode=false, readyIndex=false, callbacks;
  let scaleMode='width',firstSize=null,layoutFrame=0,drag=null;
  const pageSizes=new Map(),rendering=new Map();
  let outlines=[], matches=[], matchIndex=0, searchTicket=0;
  const el=(tag,cls,text)=>{const node=document.createElement(tag);if(cls)node.className=cls;if(text)node.textContent=text;return node;};
  let readingState={},stateLoaded=false,saveTimer,translation,translationRequest,translationPoint;
  let navigationNotes='',pendingLocation=null;
  const translations=new Map();
  const stateRoute=()=>'/api/reading-state?slug='+encodeURIComponent(topic.slug);
  async function saveState(){
    clearTimeout(saveTimer);
    saveTimer=null;
    if(!stateLoaded){
      showError(Error('未能读取已有笔记，已暂停保存。请重新打开文档后再标记。'));
      return;
    }
    const body=JSON.stringify(readingState);
    try{
      const response=await fetch(stateRoute(),{method:'PUT',headers:{'Content-Type':'application/json'},body,keepalive:new Blob([body]).size<64000});
      if(!response.ok)throw Error();
    }catch{showError(Error('阅读位置和笔记未能保存，请先复制新笔记再离开。'));}
  }
  const storage={
    get(key,fallback){return readingState[key]??fallback;},
    set(key,value){readingState[key]=value;clearTimeout(saveTimer);saveTimer=setTimeout(saveState,300);}
  };
  const route=()=>'/api/files/'+encodeURIComponent(topic.reading.id)+'?scope='+encodeURIComponent(topic.slug);
  const asset=name=>'/api/files/'+encodeURIComponent(topic.reading.id)+'/asset?'+new URLSearchParams({scope:topic.slug,name});
  async function request(url){const response=await fetch(url,{cache:'no-store'});if(!response.ok)throw Error('读取文档失败');return response;}
  function button(text,action){const b=el('button','reader-button',text);b.type='button';b.onclick=action;return b;}
  function locate(context,offset=0){
    if(!context)return;
    const target=sections[context.page-1];
    if(!target){pendingLocation=context;return;}
    pendingLocation=null;
    active=context.page;
    const bounds=target.getBoundingClientRect();
    scroll.scrollTop+=bounds.top-scroll.getBoundingClientRect().top+(offset>0?bounds.height*offset:-12);
    clearSelection();
    selected=context.quote||context.region?context:null;
    updatePosition();
    updateSelectedLabel();
    const reveal=()=>{if(selected===context)revealSource(target,context);};
    if(selected)highlight(target,context,true);
    if(pdf)renderPage(context.page).then(reveal).catch(showError);
    else reveal();
  }
  function restorePosition(saved){
    const linked=Number(new URLSearchParams(location.search).get('readingPage'));
    const requested=pendingLocation;
    const hasLink=Number.isSafeInteger(linked)&&linked>0;
    const page=hasLink?linked:saved.page;
    const target=Math.min(sections.length,Math.max(1,Number.isSafeInteger(page)?page:1));
    const offset=!requested&&!hasLink&&Number.isFinite(saved.offset)?Math.min(1,saved.offset):0;
    locate(requested||{page:target,quote:''},offset);
  }
  function updatePosition(){
    $('reader-page-number').value=active;
    $('reader-page-total').textContent='/ '+sections.length;
    const bounds=sections[active-1]?.getBoundingClientRect();
    const top=scroll.getBoundingClientRect().top;
    const offset=bounds?Math.min(1,Math.max(0,(top-bounds.top)/bounds.height)):0;
    storage.set('position',{page:active,scale,mode:scaleMode,offset});
    $('reader-navigation').querySelectorAll('[data-reader-page]').forEach(button=>{
      button.setAttribute('aria-current',Number(button.dataset.readerPage)===active?'page':'false');
    });
  }
  function setLegacyChat(open){
    document.body.classList.toggle('reader-legacy-chat',Boolean(open));
  }
  function context(){return selected||{page:active,quote:''};}
  function sourceLabel(page){return topic.reading.ext==='pdf'?'第 '+page+' 页':'位置 '+page;}
  function updateSelectedLabel(){
    $('reader-selection').textContent=sourceLabel(context().page)+(context().quote?' · 已选中原文':context().region?' · 已框选区域':'');
    $('reader-clear-selection').hidden=!selected;
  }
  function showError(error){status.textContent=error?.message||String(error);}
  function clearSelection(){
    selected=null;
    globalThis.CSS?.highlights?.delete('reader-source');
    scroll?.querySelectorAll('.reader-region-selection').forEach(mark=>mark.remove());
    scroll?.querySelectorAll('.reader-transient-mark,.reader-transient-page').forEach(mark=>mark.classList.remove('reader-transient-mark','reader-transient-page'));
  }
  function addMark(){
    const choice=context(), list=storage.get('marks',[]);
    if(!list.some(item=>JSON.stringify(item)===JSON.stringify(choice)))list.push(choice);
    storage.set('marks',list);
    highlight(sections[choice.page-1],choice);
    refreshNavigation();
  }
  function addNote(){
    const choice={...context()};
    const dialog=el('dialog','reader-note-dialog');
    const field=el('textarea');field.rows=5;field.placeholder='写下这一处的理解或疑问';
    const save=button('保存',()=>{
      if(!field.value.trim())return;
      const list=storage.get('marks',[]);
      list.push({...choice,note:field.value.trim().slice(0,2000)});
      storage.set('marks',list);highlight(sections[choice.page-1],choice);
      refreshNavigation();dialog.close();
    });
    dialog.append(el('h3','',sourceLabel(choice.page)+' · 笔记'),field,save,button('取消',()=>dialog.close()));
    dialog.onclose=()=>dialog.remove();document.body.append(dialog);dialog.showModal();field.focus();
  }
  function quoteRange(section,choice){
    if(!choice.quote)return null;
    const root=section.querySelector('.textLayer')||section;
    const source=root.textContent||'';
    const quote=(choice.locationQuote||choice.quote).trim();
    if(!quote||!source)return null;
    const lowercase=source.toLowerCase();
    const fold=lowercase.length===source.length?value=>value.toLowerCase():value=>value;
    const searchable=fold(source),compact=fold(quote.replace(/\s/g,''));
    if(!compact)return null;
    function matchingEnd(offset){
      if(offset<0||offset>=searchable.length||searchable[offset]!==compact[0])return -1;
      let end=offset;
      for(let i=0;i<compact.length;i++){
        while(end<searchable.length&&/\s/.test(searchable[end]))end++;
        if(searchable[end]!==compact[i])return -1;
        end++;
      }
      return end;
    }
    const normalize=text=>String(text||'').toLowerCase().replace(/\s/g,'');
    const before=normalize(choice.before).slice(-64);
    const after=choice.locationQuote?'':normalize(choice.after).slice(0,64);
    const surroundingMatches=(start,end)=>
      (!before||normalize(searchable.slice(Math.max(0,start-256),start)).endsWith(before))&&
      (!after||normalize(searchable.slice(end,end+256)).startsWith(after));
    let offset=Number.isSafeInteger(choice.offset)?choice.offset:-1;
    let end=matchingEnd(offset);
    if(end<0||!surroundingMatches(offset,end)){
      let single=null,contextual=null,count=0,matches=0;
      for(let start=searchable.indexOf(compact[0]);start>=0;start=searchable.indexOf(compact[0],start+1)){
        const stop=matchingEnd(start);
        if(stop<0)continue;
        if(++count===1)single=[start,stop];
        if(surroundingMatches(start,stop)){
          contextual=[start,stop];
          if(++matches>1)return null;
        }
      }
      const found=count===1?single:matches===1?contextual:null;
      if(!found)return null;
      [offset,end]=found;
    }
    const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
    const range=document.createRange();
    let startSet=false,length=0;
    for(let node=walker.nextNode();node;node=walker.nextNode()){
      const next=length+node.length;
      if(!startSet&&offset<next){range.setStart(node,offset-length);startSet=true;}
      if(startSet&&end<=next){range.setEnd(node,end-length);return range;}
      length=next;
    }
    return null;
  }
  function revealSource(section,choice){
    const bounds=scroll.getBoundingClientRect();
    const region=choice.region?section.querySelector('.reader-region-selection'):null;
    const anchor=region?.getBoundingClientRect()||quoteRange(section,choice)?.getBoundingClientRect();
    if(!anchor?.width||!anchor.height)return;
    if(anchor.top<bounds.top+16||anchor.bottom>bounds.bottom-16)
      scroll.scrollTop+=anchor.top-bounds.top-Math.min(90,bounds.height/4);
    if(anchor.left<bounds.left+12||anchor.right>bounds.right-12)
      scroll.scrollLeft+=anchor.left-bounds.left-20;
  }
  function highlight(section,choice,transient=false){
    if(!section)return;
    if(choice.region){
      const box=choice.region.split(',').map(Number);
      if(box.length!==4||box.some(value=>!Number.isFinite(value)))return;
      const mark=el('div',transient?'reader-region-mark reader-region-selection':'reader-region-mark');
      Object.assign(mark.style,{left:box[0]*100+'%',top:box[1]*100+'%',width:box[2]*100+'%',height:box[3]*100+'%'});
      section.append(mark);
    }else{
      section.classList.add(transient?'reader-transient-page':'reader-marked');
      section.title=choice.quote||sourceLabel(choice.page);
      if(choice.quote){
        const range=quoteRange(section,choice);
        if(!range)return;
        if(transient&&globalThis.CSS?.highlights&&typeof Highlight==='function'){
          CSS.highlights.set('reader-source',new Highlight(range));
          return;
        }
        const spans=section.querySelectorAll('.textLayer span:not(.markedContent)');
        for(const span of spans)if(range.intersectsNode(span))span.classList.add(transient?'reader-transient-mark':'reader-text-mark');
      }
    }
  }
  function action(text,choice=context()){
    if(selected!==choice){
      clearSelection();
      selected=choice;
      highlight(sections[choice.page-1],choice,true);
    }
    updateSelectedLabel();
    callbacks.open(choice,text);
  }
  async function discussSelection(){
    if(!readyIndex){status.textContent='请等文档索引完成。';return;}
    const reading=context();
    const files=[{scope:topic.slug,id:topic.reading.id,units:topic.reading.ext==='pdf'?[reading.page]:[],vision:!!reading.region,...(reading.region?{region:{page:reading.page,box:reading.region}}:{})}];
    const response=await fetch('/api/discussion-draft',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
      origin:{slug:topic.slug,project:topic.title,reading,quote:reading.quote},
      question:'请从相关视角分析'+sourceLabel(reading.page)+(reading.quote?'的这段内容：'+reading.quote.slice(0,1000):'选定的内容'),files
    })});
    const result=await response.json();
    if(!response.ok||!result.id)throw Error(result.message||'无法打开讨论');
    location.assign('/discuss/?draft='+encodeURIComponent(result.id));
  }
  async function copyRegion(choice){
    await renderPage(choice.page);
    const canvas=sections[choice.page-1]?.querySelector('canvas');
    if(!canvas||!choice.region)throw Error('请等页面渲染完成。');
    const [x,y,w,h]=choice.region.split(',').map(Number);
    const result=document.createElement('canvas');
    result.width=Math.max(1,Math.round(w*canvas.width));result.height=Math.max(1,Math.round(h*canvas.height));
    result.getContext('2d').drawImage(canvas,x*canvas.width,y*canvas.height,w*canvas.width,h*canvas.height,0,0,result.width,result.height);
    const blob=await new Promise(resolve=>result.toBlob(resolve,'image/png'));
    if(!blob)throw Error('不能复制此区域。');
    await navigator.clipboard.write([new ClipboardItem({'image/png':blob})]);
    status.textContent='已复制框选图像';
  }
  function hideTranslation(){
    translationRequest?.abort();translationRequest=null;
    if(translation)translation.hidden=true;
  }
  function placeTranslation(){
    if(!translation||translation.hidden||!translationPoint)return;
    const {x,y}=translationPoint;
    const top=y+12+translation.offsetHeight<=innerHeight-8?y+12:y-translation.offsetHeight-12;
    translation.style.left=Math.max(8,Math.min(innerWidth-translation.offsetWidth-8,x))+'px';
    translation.style.top=Math.max(8,Math.min(innerHeight-translation.offsetHeight-8,top))+'px';
  }
  async function translateSelection(choice,point){
    const text=choice.quote;
    if(!text)return;
    const key=JSON.stringify([choice.page,choice.offset,text,choice.before,choice.after]);
    hideTranslation();
    translationPoint=point;
    if(!translation){
      translation=el('section','reader-translation');
      translation.setAttribute('aria-label','划词翻译');
      translation.setAttribute('role','region');
      document.body.append(translation);
    }
    const header=el('header','reader-translation-header');
    const copy=button('复制',()=>navigator.clipboard.writeText(result.textContent).then(()=>{
      copy.textContent='已复制';
    }).catch(showError));
    copy.disabled=true;
    const close=button('×',hideTranslation);
    close.setAttribute('aria-label','关闭翻译');
    header.append(el('strong','','翻译'),copy,close);
    const original=el('div','reader-translation-original',text);
    const result=el('div','reader-translation-result','正在翻译…');
    result.setAttribute('aria-live','polite');
    translation.replaceChildren(header,original,result);
    translation.hidden=false;
    placeTranslation();
    if(translations.has(key)){
      result.textContent=translations.get(key);copy.disabled=false;placeTranslation();return;
    }
    const controller=new AbortController();
    translationRequest=controller;
    let translated='',finished=false;
    try{
      const response=await fetch('/api/reading-translate',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({slug:topic.slug,text,page:choice.page,before:choice.before,after:choice.after}),signal:controller.signal});
      if(!response.ok||!response.body){
        const error=await response.json().catch(()=>({}));
        throw Error(error.message||'暂时无法翻译');
      }
      const stream=response.body.getReader(),decoder=new TextDecoder();
      let buffer='';
      while(true){
        const {value,done}=await stream.read();
        if(done)break;
        buffer+=decoder.decode(value,{stream:true});
        let newline;
        while((newline=buffer.indexOf('\n'))>=0){
          const message=JSON.parse(buffer.slice(0,newline));
          buffer=buffer.slice(newline+1);
          if(message.error)throw Error(message.message||'翻译失败');
          if(typeof message.delta==='string'){
            translated+=message.delta;
            result.textContent=translated;
            placeTranslation();
          }
          if(message.done)finished=true;
        }
      }
      if(!finished||!translated.trim())throw Error('翻译未完成，请重试');
      translations.set(key,translated);
      if(translations.size>40)translations.delete(translations.keys().next().value);
      copy.disabled=false;
    }catch(error){
      if(!controller.signal.aborted)result.textContent=error.message||'翻译失败，请重试';
    }finally{
      if(translationRequest===controller)translationRequest=null;
      if(!controller.signal.aborted)placeTranslation();
    }
  }
  function textSelection(){
    const selection=getSelection(),range=selection?.rangeCount?selection.getRangeAt(0):null;
    if(!range||range.collapsed||!scroll.contains(range.commonAncestorContainer))return null;
    const pageOf=node=>(node.nodeType===1?node:node.parentElement)?.closest('.reader-page');
    const page=pageOf(range.startContainer),endPage=pageOf(range.endContainer);
    const selectedText=range.toString();
    const original=(selection.toString()||selectedText).trim();
    if(!page||!endPage||!original)return null;
    const prefix=document.createRange(),suffix=document.createRange();
    const start=page.querySelector('.textLayer')||page,end=endPage.querySelector('.textLayer')||endPage;
    prefix.selectNodeContents(start);prefix.setEnd(range.startContainer,range.startOffset);
    suffix.selectNodeContents(end);suffix.setStart(range.endContainer,range.endOffset);
    const offset=prefix.toString().length+(selectedText.match(/^\s*/)?.[0].length||0);
    function contextText(range,pdfText){
      if(!pdfText)return range.toString();
      const fragment=range.cloneContents();
      const walker=document.createTreeWalker(fragment,NodeFilter.SHOW_TEXT);
      const parts=[];
      for(let node=walker.nextNode();node;node=walker.nextNode())parts.push(node.textContent);
      return parts.join(' ');
    }
    const before=contextText(prefix,start!==page).slice(-900);
    const after=contextText(suffix,end!==endPage).slice(0,900);
    let locationQuote;
    if(page!==endPage){
      const firstPage=document.createRange();
      firstPage.selectNodeContents(start);
      firstPage.setStart(range.startContainer,range.startOffset);
      locationQuote=firstPage.toString().trim().slice(0,6000);
    }
    return {choice:{page:Number(page.dataset.page),quote:original.slice(0,6000),offset,before,after,
      ...(locationQuote?{locationQuote,endPage:Number(endPage.dataset.page)}:{})},rect:range.getBoundingClientRect()};
  }
  function showSelectionTools(){
    const info=textSelection();
    selectionTools.hidden=true;
    if(!info||!info.rect.width||!menu.hidden||drag)return;
    const {choice,rect}=info;
    const launch=run=>()=>{selectionTools.hidden=true;run();};
    selectionTools.replaceChildren(
      button('侧边追问',launch(()=>action('',choice))),
      button('翻译',launch(()=>translateSelection(choice,{x:rect.left,y:rect.bottom})))
    );
    selectionTools.hidden=false;
    const bounds=selectionTools.getBoundingClientRect();
    selectionTools.style.left=Math.max(8,Math.min(innerWidth-bounds.width-8,rect.left))+'px';
    const above=rect.top-bounds.height-7;
    selectionTools.style.top=Math.max(8,Math.min(innerHeight-bounds.height-8,above>=8?above:rect.bottom+7))+'px';
  }
  function openMenu(event,choice){
    event.preventDefault();
    selectionTools.hidden=true;
    clearSelection();
    selected=choice;active=choice.page;updateSelectedLabel();updatePosition();
    if(choice.region)highlight(sections[choice.page-1],choice,true);
    menu.replaceChildren();
    const rect=!choice.region&&choice.quote&&getSelection()?.rangeCount?getSelection().getRangeAt(0).getBoundingClientRect():null;
    const translationAnchor=rect&&rect.width?{x:rect.left,y:rect.bottom}:{x:event.clientX,y:event.clientY};
    const items=[
      ['侧边追问',()=>action('')],
      [choice.region?'解读框选内容':'解释选段',()=>action(choice.region?'请解读框选图像中的内容，结合本页上下文。':'请解释所选原文，结合相关上下文。')],
      [choice.region?'复制图像':'复制文本',()=>choice.region?copyRegion(choice).catch(showError):navigator.clipboard.writeText(choice.quote||'').catch(showError)],
      [choice.region?'识别图中文字':'翻译选段',()=>choice.region?action('请识别框选图像中的文字、公式及图例。'):translateSelection(choice,translationAnchor)],
      ['逐步推导',()=>action('请解释所选内容中的公式，并逐步推导。')],
      ['分枝分析',()=>discussSelection().catch(error=>status.textContent=error.message)],
      ['生成互动演示',()=>action('请结合所选内容生成一个简洁的可操作演示。')],
      ['标记',addMark],
      ['添加笔记',addNote],
      ['学习地图',()=>{$('btn-map').click();}],
    ];
    for(const [index,[label,run]] of items.entries()){
      if(index===2||index===7)menu.append(el('hr','reader-menu-separator'));
      const b=button(label,()=>{menu.hidden=true;run();});
      if(index===0)b.classList.add('reader-menu-primary');
      if(['复制文本','翻译选段'].includes(label)&&!choice.quote)b.disabled=true;
      menu.append(b);
    }
    menu.hidden=false;
    menu.style.left=Math.max(4,Math.min(event.clientX,innerWidth-menu.offsetWidth-8))+'px';
    menu.style.top=Math.max(4,Math.min(event.clientY,innerHeight-menu.offsetHeight-8))+'px';
  }
  function pageSection(index){
    const page=el('article','reader-page');page.dataset.page=String(index);
    page.setAttribute('aria-label',sourceLabel(index));return page;
  }
  function setSections(list){
    sections=list;scroll.replaceChildren(...list);
    observer?.disconnect();
    observer=new IntersectionObserver(entries=>{
      for(const entry of entries)if(entry.isIntersecting&&pdf)renderPage(Number(entry.target.dataset.page)).catch(showError);
    },{root:scroll,rootMargin:'350px'});
    sections.forEach(section=>observer.observe(section));
  }
  function sizeSection(section,size){
    section.style.width=Math.round(size.width*scale)+'px';
    section.style.height=Math.round(size.height*scale)+'px';
  }
  function renderPage(index){
    const section=sections[index-1];
    if(!section||!pdf)return Promise.resolve();
    if(rendering.has(index))return rendering.get(index).promise;
    if(section.dataset.render===String(revision))return Promise.resolve();
    const job={revision,task:null,layer:null};
    const run=async()=>{
    const page=await pdf.getPage(index);if(job.revision!==revision)return;
    const base=page.getViewport({scale:1});
    pageSizes.set(index,{width:base.width,height:base.height});
    const viewport=page.getViewport({scale});
    section.style.width=viewport.width+'px';section.style.height=viewport.height+'px';
    section.style.setProperty('--total-scale-factor',String(viewport.scale));
    section.style.setProperty('--scale-round-x','1px');section.style.setProperty('--scale-round-y','1px');
    const canvas=el('canvas','reader-canvas'),layer=el('div','textLayer');
    const pixel=Math.min(devicePixelRatio||1,2,Math.sqrt(12500000/(viewport.width*viewport.height)));
    canvas.width=Math.ceil(viewport.width*pixel);canvas.height=Math.ceil(viewport.height*pixel);
    canvas.style.width=viewport.width+'px';canvas.style.height=viewport.height+'px';
    section.replaceChildren(canvas,layer);
    job.task=page.render({canvasContext:canvas.getContext('2d'),viewport,transform:pixel===1?null:[pixel,0,0,pixel,0,0]});
    job.layer=new pdfjs.TextLayer({textContentSource:page.streamTextContent(),container:layer,viewport});
    await Promise.all([job.task.promise,job.layer.render()]);
    if(job.revision!==revision)return;
    section.dataset.render=String(revision);
    storage.get('marks',[]).filter(mark=>mark.page===index).forEach(mark=>highlight(section,mark));
    if(selected?.page===index)highlight(section,selected,true);
    paintThreadMarks(section,callbacks.notes().filter(note=>markedThread(note.t)));
    };
    job.promise=run().catch(error=>{if(job.revision===revision&&error.name!=='RenderingCancelledException')throw error;}).finally(()=>{
      if(rendering.get(index)===job)rendering.delete(index);
    });
    rendering.set(index,job);
    return job.promise;
  }
  function renderVisible(){
    if(!pdf||!sections.length)return;
    const bounds=scroll.getBoundingClientRect();
    for(const section of sections){
      const rect=section.getBoundingClientRect(),index=Number(section.dataset.page);
      if(rect.bottom>=bounds.top-350&&rect.top<=bounds.bottom+350)renderPage(index).catch(showError);
      else if(rect.bottom<bounds.top-1800||rect.top>bounds.bottom+1800){
        if(!rendering.has(index)&&section.dataset.render!==undefined){
          section.replaceChildren();
          delete section.dataset.render;
        }
      }
    }
  }
  async function loadPdf(){
    pdfjs=await import('/_pdf/build/pdf.min.mjs');
    pdfjs.GlobalWorkerOptions.workerSrc='/_pdf/build/pdf.worker.min.mjs';
    const data=await (await request(asset('original'))).arrayBuffer();
    pdf=await pdfjs.getDocument({data,isEvalSupported:false,useSystemFonts:true,cMapUrl:'/_pdf/cmaps/',cMapPacked:true,standardFontDataUrl:'/_pdf/standard_fonts/',wasmUrl:'/_pdf/wasm/'}).promise;
    const page=await pdf.getPage(1);
    const saved=storage.get('position',{}),base=page.getViewport({scale:1});
    firstSize={width:base.width,height:base.height};
    pageSizes.set(1,firstSize);
    scaleMode=['width','page','manual'].includes(saved.mode)?saved.mode:(saved.scale?'manual':'width');
    scale=scaleMode==='manual'?Math.min(5,Math.max(.25,Number(saved.scale)||1)):fitScale(scaleMode);
    const first=page.getViewport({scale});
    setSections(Array.from({length:pdf.numPages},(_,i)=>{
      const s=pageSection(i+1);s.classList.add('reader-pdf-page');
      s.style.width=first.width+'px';s.style.height=first.height+'px';return s;
    }));
    updateZoomControls();
    restorePosition(saved);
    renderVisible();
    const outline=await pdf.getOutline().catch(()=>null);
    const walk=items=>{for(const item of items||[]){if(item.dest)outlines.push({text:item.title,dest:item.dest});walk(item.items);}};
    walk(outline);refreshNavigation();
  }
  async function readText(response){
    const bytes=await response.arrayBuffer();
    // Match the file indexer's fallback for legacy Chinese text files.
    try{return new TextDecoder('utf-8',{fatal:true}).decode(bytes);}
    catch{return new TextDecoder('gb18030').decode(bytes);}
  }
  function renderText(record,raw){
    const units=record?.parsed?.units||[];
    const list=units.length?units:[{index:1,label:'正文',text:raw||''}];
    const nodes=list.map((unit,i)=>{
      const section=pageSection(i+1);section.classList.add('reader-text-page');
      if(record?.ext==='md'||topic.reading.ext==='md'){
        section.innerHTML=DOMPurify.sanitize(StudyMath.markdown(raw??unit.text),{FORBID_TAGS:['img','iframe','object','form']});
      }else{
        section.append(el('small','reader-unit-label',unit.label));
        if(/^表格\s/.test(unit.label||'')){
          const table=el('table','reader-table');
          for(const row of unit.text.split('\n')){
            const tr=el('tr');for(const cell of row.split(' | '))tr.append(el('td','',cell));
            table.append(tr);
          }
          section.append(table);
        }else section.append(el('div','reader-paragraph',unit.text));
        for(const image of record?.parsed?.images||[])if(image.unit===unit.index||image.page===unit.index){
          const img=el('img','reader-document-image');img.src=asset(image.name);img.alt=image.label||'';section.append(img);
        }
      }
      return section;
    });
    const saved=storage.get('position',{});
    scale=Math.min(5,Math.max(.25,Number(saved.scale)||1));
    scroll.style.setProperty('--reader-scale',String(scale));
    updateZoomControls();
    // Markdown keeps the original document as one continuous reading surface.
    setSections(topic.reading.ext==='md'?[nodes[0]]:nodes);
    storage.get('marks',[]).forEach(mark=>highlight(sections[mark.page-1],mark));
    for(const section of sections)paintThreadMarks(section,callbacks.notes().filter(note=>markedThread(note.t)));
    restorePosition(saved);
  }
  async function waitIndex(){
    for(;;){
      const record=await (await request(route())).json();
      if(record.status==='ready'){
        readyIndex=true;status.textContent='';
        if(!['pdf','md','txt'].includes(topic.reading.ext))renderText(record);
        return;
      }
      if(record.status==='failed'){status.textContent=record.error||'文档解析失败';return;}
      status.textContent='正在建立文档索引…';
      await new Promise(resolve=>setTimeout(resolve,900));
    }
  }
  function fitScale(mode){
    const size=pageSizes.get(active)||firstSize;
    if(!size)return 1;
    const width=Math.max(100,scroll.clientWidth-40)/size.width;
    const height=Math.max(100,scroll.clientHeight-40)/size.height;
    return Math.min(5,Math.max(.25,mode==='page'?Math.min(width,height):width));
  }
  function updateZoomControls(){
    const percent=Math.round(scale*100)+'%';
    const fixed=[.5,.75,1,1.25,1.5,2,3,4].find(value=>Math.abs(value-scale)<.001);
    $('reader-zoom').value=scaleMode==='manual'?(fixed!==undefined?String(fixed).replace(/^0\./,'.'):'custom'):scaleMode;
    $('reader-zoom-current').textContent=percent;
    $('reader-zoom-current').hidden=scaleMode==='manual';
    $('reader-zoom').querySelector('[value="custom"]').textContent=percent;
    $('reader-zoom').querySelector('[value="custom"]').hidden=fixed!==undefined;
    $('reader-zoom').title=percent;
  }
  function zoom(next,mode='manual',point=null){
    if(!Number.isFinite(next))return;
    const previous=scale;
    scaleMode=mode;
    scale=Math.min(5,Math.max(.25,next));
    updateZoomControls();
    if(!pdf){scroll.style.setProperty('--reader-scale',String(scale));updatePosition();return;}
    if(Math.abs(previous-scale)<.001){updatePosition();return;}
    const bounds=scroll.getBoundingClientRect();
    const x=point?.x??(bounds.left+bounds.width/2);
    const y=point?.y??(bounds.top+Math.min(bounds.height/2,180));
    const section=document.elementFromPoint(x,y)?.closest('.reader-pdf-page')||sections[active-1];
    const before=section?.getBoundingClientRect();
    const anchor=before?{x:Math.min(1,Math.max(0,(x-before.left)/before.width)),y:Math.min(1,Math.max(0,(y-before.top)/before.height))}:null;
    revision++;
    for(const job of rendering.values()){job.task?.cancel();job.layer?.cancel();}
    rendering.clear();
    for(const page of sections){
      page.replaceChildren();delete page.dataset.render;
      sizeSection(page,pageSizes.get(Number(page.dataset.page))||firstSize);
    }
    if(section&&anchor){
      const after=section.getBoundingClientRect();
      scroll.scrollLeft+=after.left+anchor.x*after.width-x;
      scroll.scrollTop+=after.top+anchor.y*after.height-y;
    }
    if(selected?.region)highlight(sections[selected.page-1],selected,true);
    renderVisible();
    updatePosition();
  }
  async function find(){
    const query=$('reader-search').value.trim().toLowerCase(),ticket=++searchTicket;
    matches=[];matchIndex=0;if(!query)return;
    for(let i=0;i<sections.length;i++){
      if(ticket!==searchTicket)return;
      const text=pdf?(await (await pdf.getPage(i+1)).getTextContent()).items.map(item=>item.str||'').join(' '):sections[i].textContent;
      if(text.toLowerCase().includes(query)){
        matches.push(i+1);
        if(matches.length===1){locate({page:matches[0],quote:query});$('reader-search-count').textContent='搜索中…';}
      }
    }
    $('reader-search-count').textContent=matches.length?'1 / '+matches.length:'无匹配';
  }
  function nextMatch(direction=1){if(!matches.length)return;matchIndex=(matchIndex+direction+matches.length)%matches.length;locate({page:matches[matchIndex],quote:$('reader-search').value});$('reader-search-count').textContent=(matchIndex+1)+' / '+matches.length;}
  async function gotoOutline(dest){
    if(typeof dest==='string')dest=await pdf.getDestination(dest);
    if(Array.isArray(dest))locate({page:typeof dest[0]==='number'?dest[0]+1:await pdf.getPageIndex(dest[0])+1,quote:''});
  }
  const markedThread=t=>storage.get('sideThreadMarks',[]).includes(t);
  function toggleThreadMark(t){
    if(!stateLoaded||!callbacks.notes().some(note=>note.t===t&&note.reading.quote))return;
    const marked=storage.get('sideThreadMarks',[]);
    storage.set('sideThreadMarks',marked.includes(t)?marked.filter(thread=>thread!==t):[...marked,t]);
    refreshNavigation();
  }
  function paintThreadMarks(section,notes){
    section.querySelectorAll('[data-reader-thread-marker]').forEach(mark=>mark.remove());
    const page=section.getBoundingClientRect();
    for(const note of notes){
      if(note.reading.page!==Number(section.dataset.page))continue;
      const rect=Array.from(quoteRange(section,note.reading)?.getClientRects()||[]).find(box=>box.width&&box.height);
      if(!rect)continue;
      const mark=button('↪',()=>callbacks.openThread(note.t));
      mark.className='reader-thread-marker';
      mark.dataset.readerThreadMarker=note.t;
      mark.setAttribute('aria-label','打开标注的侧边追问：'+note.label);
      mark.title=note.label;
      mark.style.left=Math.min(page.width-24,Math.max(0,rect.left-page.left-24))+'px';
      mark.style.top=Math.max(0,rect.top-page.top)+'px';
      section.append(mark);
    }
  }
  function refreshNavigation(onlyChanged=false){
    const nav=$('reader-navigation');
    if(!nav||!callbacks)return;
    const notes=callbacks.notes().filter(note=>markedThread(note.t)),previous=callbacks.previous();
    const signature=JSON.stringify([notes.map(note=>[note.t,note.label,note.temporary,note.active]),previous]);
    if(onlyChanged&&signature===navigationNotes)return;
    navigationNotes=signature;
    for(const section of sections)if(!pdf||section.dataset.render!==undefined)paintThreadMarks(section,notes);
    nav.replaceChildren();
    if(outlines.length){
      nav.append(el('h3','reader-nav-heading','目录'));
      for(const item of outlines)nav.append(button(item.text,()=>gotoOutline(item.dest)));
    }else if(pdf&&sections.length){
      nav.append(el('h3','reader-nav-heading','页面'));
      const list=el('div','reader-page-links');
      for(let page=1;page<=sections.length;page++){
        const entry=button(String(page),()=>locate({page,quote:''}));
        entry.dataset.readerPage=String(page);
        entry.setAttribute('aria-current',page===active?'page':'false');
        list.append(entry);
      }
      nav.append(list);
    }
    if(storage.get('marks',[]).length)nav.append(el('h3','reader-nav-heading','标记与笔记'));
    for(const item of storage.get('marks',[])){
      const entry=button('★ '+sourceLabel(item.page)+' '+(item.note||item.quote||'标记').slice(0,36),()=>{locate(item);if(item.note)status.textContent=item.note;});
      entry.title=item.note||item.quote||'';nav.append(entry);
    }
    if(notes.length||previous)nav.append(el('h3','reader-nav-heading','侧边追问'));
    for(const note of notes){
      const entry=button(note.label,()=>callbacks.openThread(note.t));
      entry.classList.add('reader-note-link');
      entry.setAttribute('aria-current',String(note.active));
      entry.title=note.reading.quote||note.label;
      nav.append(entry);
    }
    if(previous)nav.append(button('此前问答',callbacks.openPrevious));
    if(!nav.childElementCount)nav.append(el('p','','暂无目录或标记。'));
  }
  function mount(info,handlers){
    topic=info;callbacks=handlers;host=$('reader-host');host.hidden=false;
    document.body.classList.add('reading-topic');
    host.innerHTML=`<div class="reader-toolbar">
      <div class="reader-tool-group"><button type="button" id="reader-outline" title="目录与标记">目录</button>
      <button type="button" id="reader-prev" title="上一页" aria-label="上一页">‹</button><input id="reader-page-number" type="number" min="1" value="1" aria-label="页码"><span id="reader-page-total"></span><button type="button" id="reader-next" title="下一页" aria-label="下一页">›</button></div>
      <div class="reader-tool-group reader-zoom-group"><button type="button" id="reader-minus" aria-label="缩小" title="缩小">−</button><select id="reader-zoom" aria-label="显示比例"><option value="custom">100%</option><option value="width">适合宽度</option><option value="page">适合页面</option><option value=".5">50%</option><option value=".75">75%</option><option value="1">100%</option><option value="1.25">125%</option><option value="1.5">150%</option><option value="2">200%</option><option value="3">300%</option><option value="4">400%</option></select><button type="button" id="reader-plus" aria-label="放大" title="放大">＋</button><span id="reader-zoom-current" aria-hidden="true"></span></div>
      <div class="reader-tool-group reader-search-group"><input id="reader-search" type="search" placeholder="搜索原文" aria-label="搜索原文"><button type="button" id="reader-find" title="搜索">搜索</button><button type="button" id="reader-find-prev" title="上一处" aria-label="上一处">↑</button><button type="button" id="reader-find-next" title="下一处" aria-label="下一处">↓</button><span id="reader-search-count"></span></div>
      <div class="reader-tool-group reader-action-group"><button type="button" id="reader-region" aria-pressed="false" title="点击后拖动鼠标，框选图像、公式或表格（Alt + 拖动）"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5"/><path d="M8 8h8v8H8z" stroke-dasharray="2 2"/></svg> 框选</button></div>
      </div><div class="reader-layout"><nav id="reader-navigation" hidden></nav><div id="reader-scroll" class="reader-scroll"></div></div><div class="reader-footer"><span id="reader-state" role="status"></span><span id="reader-selection"></span></div>`;
    scroll=$('reader-scroll');status=$('reader-state');
    const clear=button('清除选区',()=>{clearSelection();updateSelectedLabel();});clear.id='reader-clear-selection';clear.hidden=true;
    $('reader-selection').after(clear);
    menu=el('div','reader-context-menu');menu.hidden=true;
    selectionTools=el('div','reader-selection-tools');selectionTools.hidden=true;
    selectionTools.setAttribute('aria-label','选中文本操作');
    selectionTools.addEventListener('pointerdown',event=>event.preventDefault());
    document.body.append(menu,selectionTools);
    $('reader-outline').onclick=()=>{const nav=$('reader-navigation');nav.hidden=!nav.hidden;};
    $('reader-prev').onclick=()=>locate({page:Math.max(1,active-1),quote:''});
    $('reader-next').onclick=()=>locate({page:Math.min(sections.length,active+1),quote:''});
    $('reader-page-number').onchange=event=>locate({page:Math.max(1,Math.min(sections.length,Number(event.target.value)||1)),quote:''});
    $('reader-minus').onclick=()=>zoom(scale/1.2);$('reader-plus').onclick=()=>zoom(scale*1.2);
    $('reader-zoom').onchange=event=>{
      const mode=event.target.value;
      if(mode==='width'||mode==='page')zoom(pdf?fitScale(mode):1,mode);
      else if(mode!=='custom')zoom(Number(mode));
    };
    if(topic.reading.ext!=='pdf'){
      $('reader-zoom').querySelector('[value="width"]').hidden=true;
      $('reader-zoom').querySelector('[value="page"]').hidden=true;
      scaleMode='manual';updateZoomControls();
    }
    scroll.addEventListener('wheel',event=>{
      if(!(event.ctrlKey||event.metaKey))return;
      event.preventDefault();
      zoom(scale*Math.exp(-event.deltaY*.002),'manual',{x:event.clientX,y:event.clientY});
    },{passive:false});
    new ResizeObserver(()=>{
      if(!pdf||!firstSize||scaleMode==='manual'||!sections.length)return;
      const next=fitScale(scaleMode);
      if(Math.abs(next-scale)>.01)zoom(next,scaleMode);
    }).observe(scroll);
    $('reader-find').onclick=()=>find().catch(showError);$('reader-find-next').onclick=()=>nextMatch(1);$('reader-find-prev').onclick=()=>nextMatch(-1);
    $('reader-search').onkeydown=event=>{if(event.key==='Enter')$('reader-find').click();};
    $('reader-region').hidden=topic.reading.ext!=='pdf';
    function setRegionMode(enabled){
      regionMode=enabled;scroll.classList.toggle('reader-select-region',enabled);
      $('reader-region').setAttribute('aria-pressed',String(enabled));
      if(enabled)status.textContent='在页面上按住鼠标左键拖动，框选所需区域';
      else if(status.textContent.startsWith('在页面上按住'))status.textContent='';
    }
    $('reader-region').onclick=()=>setRegionMode(!regionMode);
    const clamp=n=>Math.min(1,Math.max(0,n));
    function dragBox(event){
      const rect=drag.page.getBoundingClientRect();
      const endX=clamp((event.clientX-rect.left)/rect.width),endY=clamp((event.clientY-rect.top)/rect.height);
      return [Math.min(drag.x,endX),Math.min(drag.y,endY),Math.abs(drag.x-endX),Math.abs(drag.y-endY)];
    }
    function paintDrag(box){
      Object.assign(drag.mark.style,{left:box[0]*100+'%',top:box[1]*100+'%',width:box[2]*100+'%',height:box[3]*100+'%'});
    }
    function cancelDrag(){
      if(!drag)return;
      drag.mark.remove();drag=null;
    }
    scroll.addEventListener('pointerdown',event=>{
      const page=event.target.closest('.reader-pdf-page');
      if((!regionMode&&!event.altKey)||!page||event.button!==0||!pdf)return;
      event.preventDefault();
      getSelection()?.removeAllRanges();
      clearSelection();cancelDrag();updateSelectedLabel();
      const rect=page.getBoundingClientRect();
      const mark=el('div','reader-region-mark reader-region-drag');
      page.append(mark);
      drag={page,mark,x:clamp((event.clientX-rect.left)/rect.width),y:clamp((event.clientY-rect.top)/rect.height)};
      scroll.setPointerCapture(event.pointerId);
      paintDrag([drag.x,drag.y,0,0]);
    });
    scroll.addEventListener('pointermove',event=>{if(drag)paintDrag(dragBox(event));});
    scroll.addEventListener('pointerup',event=>{
      if(!drag){if(event.button===0)requestAnimationFrame(showSelectionTools);return;}
      const page=drag.page,box=dragBox(event);
      cancelDrag();
      if(box[2]<.005||box[3]<.005)return;
      const choice={page:Number(page.dataset.page),quote:'',region:box.map(n=>n.toFixed(5)).join(',')};
      setRegionMode(false);openMenu(event,choice);
    });
    scroll.addEventListener('pointercancel',cancelDrag);
    scroll.addEventListener('lostpointercapture',cancelDrag);
    scroll.addEventListener('contextmenu',event=>{
      const page=event.target.closest('[data-page]');if(!page)return;
      const info=textSelection();
      if(info){openMenu(event,info.choice);return;}
      if(selected?.region&&selected.page===Number(page.dataset.page)){
        const rect=page.getBoundingClientRect(),[x,y,w,h]=selected.region.split(',').map(Number),px=(event.clientX-rect.left)/rect.width,py=(event.clientY-rect.top)/rect.height;
        if(px>=x&&px<=x+w&&py>=y&&py<=y+h){openMenu(event,{...selected});return;}
      }
      openMenu(event,{page:Number(page.dataset.page),quote:''});
    });
    scroll.addEventListener('scroll',()=>{
      selectionTools.hidden=true;
      const top=scroll.getBoundingClientRect().top+30;
      const page=sections.find(section=>section.getBoundingClientRect().bottom>top);
      if(page){const number=Number(page.dataset.page);if(number!==active){active=number;updateSelectedLabel();}updatePosition();}
      if(!layoutFrame)layoutFrame=requestAnimationFrame(()=>{layoutFrame=0;renderVisible();});
    },{passive:true});
    document.addEventListener('pointerdown',event=>{
      if(!menu.contains(event.target))menu.hidden=true;
      if(!selectionTools.contains(event.target))selectionTools.hidden=true;
      if(translation&&!translation.contains(event.target)&&!translation.hidden)hideTranslation();
    });
    document.addEventListener('keydown',event=>{
      if(event.key==='Escape'){menu.hidden=true;selectionTools.hidden=true;hideTranslation();cancelDrag();setRegionMode(false);}
    });
    addEventListener('resize',placeTranslation);
    addEventListener('pagehide',()=>{if(saveTimer)saveState();});
    (async()=>{
      try{
        const state=await (await request(stateRoute())).json();
        if(state&&typeof state==='object'&&!Array.isArray(state)){
          readingState=state;
          stateLoaded=true;
        }
      }catch{ /* Never overwrite unread notes with a fresh scroll position. */ }
      refreshNavigation();
      const build=topic.reading.ext==='pdf'?loadPdf():['md','txt'].includes(topic.reading.ext)?request(asset('original')).then(readText).then(raw=>renderText(null,raw)):Promise.resolve();
      build.catch(error=>status.textContent=error.message);
      waitIndex().catch(error=>status.textContent=error.message);
    })();
  }
  window.ReadingWorkspace={mount,setLegacyChat,locate,context,markedThread,toggleThreadMark,
    lastThread:()=>storage.get('lastSideThread',''),
    rememberThread:t=>{if(stateLoaded&&t!==storage.get('lastSideThread',''))storage.set('lastSideThread',t);},
    indexReady:()=>readyIndex,refreshNavigation:()=>refreshNavigation(true)};
})();

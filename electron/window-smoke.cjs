const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function waitFor(window,code){
 for(let attempt=0;attempt<100;attempt++){
  const state=await window.webContents.executeJavaScript(code).catch(()=>null);
  if(state)return state;
  await pause(80);
 }
 throw Error('窗口自检超时：'+code.slice(0,140));
}
module.exports=async function(window,nativeTheme,root,fixture){
 const themes={},screenshots={};
 await waitFor(window,'!document.documentElement.classList.contains("opening-pending") && !!window.FileUI');
 for(const theme of ['light','dark']){
  nativeTheme.themeSource=theme;
  let state;
  for(let attempt=0;attempt<40;attempt++){
   state=await window.webContents.executeJavaScript(`({titlebar:document.documentElement.hasAttribute('data-win-titlebar'),menuButton:!!document.querySelector('.win-titlebar-menu'),height:document.querySelector('.win-titlebar')?.getBoundingClientRect().height||0,background:getComputedStyle(document.body).backgroundColor,heading:document.querySelector('#workspace-title')?.textContent||''})`);
   if(state.titlebar&&state.menuButton&&state.height>=34&&state.background===(theme==='dark'?'rgb(25, 25, 25)':'rgb(255, 255, 255)'))break;
   await pause(50);
  }
  assert.equal(window.isMenuBarVisible(),false,'Windows native menu must remain removed');
  assert.equal(state.titlebar,true);assert.equal(state.menuButton,true);assert.ok(state.height>=34);
  assert.equal(state.background,theme==='dark'?'rgb(25, 25, 25)':'rgb(255, 255, 255)');
  assert.match(state.heading,/🌿|🌱/);
  themes[theme]={...state,nativeMenuVisible:window.isMenuBarVisible(),backgroundColor:window.getBackgroundColor()};
  try{
   await fs.writeFile(path.join(root,'Windows-ui-'+theme+'.png'),(await window.webContents.capturePage()).toPNG());
   screenshots[theme]='captured';
  }catch(error){screenshots[theme]=error.message;}

 }
 const composer=await window.webContents.executeJavaScript(`(()=>{
   const input=id=>document.getElementById(id);
   const visible=id=>!!input(id).getClientRects().length;
   const rect=id=>input(id).getBoundingClientRect();
   const picker=document.querySelector('.workspace-mode-picker');
   const group=picker.getBoundingClientRect(),box=rect('discussion-composer');
   const layout=picker.closest('.workspace-start')!==null
     &&picker.querySelectorAll('button').length===2
     &&!document.querySelector('.sidebar [data-workspace]')
     &&rect('workspace-title').bottom<group.top
     &&group.bottom<box.top
     &&Math.abs(group.left+group.width/2-box.left-box.width/2)<2
     &&rect('temporary-toggle').top>box.bottom
     &&Math.abs(rect('temporary-toggle').left-box.left)<2;
   const defaultDiscussion=visible('workspace-question')&&visible('modes')&&!visible('learning-question');
   input('workspace-question').value='分枝草稿';
   input('mode-learning').click();
   const guided=visible('learning-question')&&visible('learning-order');
   input('learning-question').value='延伸草稿';
   document.querySelector('[data-learning-mode="reading"]').click();
   const reading=visible('reading-drop')&&!visible('learning-question');
   document.querySelector('[data-learning-mode="question"]').click();
   input('mode-discussion').click();
   const discussion=visible('workspace-question')&&visible('modes')&&input('workspace-question').value==='分枝草稿';
   input('mode-learning').click();
   document.querySelector('.chat-new').click();
   const restored=visible('learning-question')&&input('learning-question').value==='延伸草稿'
     &&!!input('learning-form').querySelector('.file-attach-tools');
   input('learning-question').value='说明斜率的含义';
   input('learning-question').dispatchEvent(new Event('input'));
   input('learning-form').requestSubmit();
   return {layout,defaultDiscussion,guided,reading,discussion,restored};
 })()`);
 assert.deepEqual(composer,{layout:true,defaultDiscussion:true,guided:true,reading:true,discussion:true,restored:true});
 await waitFor(window,`document.querySelector('#pending .a-text')?.textContent.includes('变化率')`);
 const route=window.webContents.getURL(),url=new URL(route),task=url.searchParams.get('task');
 assert.ok(task);
 window.close();
 for(let check=0;check<30&&window.isVisible();check++)await pause(30);
 assert.equal(window.isVisible(),false);
 window.show();
 await window.loadURL(url.origin+'/?preview=smoke');
 await waitFor(window,`document.querySelector('#mode-learning')?.getAttribute('aria-pressed')==='true'`);
 assert.equal(await window.webContents.executeJavaScript(`!!document.querySelector('#background-work')`),false);
 await waitFor(window,`fetch('/api/tasks/'+${JSON.stringify(task)}).then(r=>r.json()).then(j=>j.status==='running')`);
 await window.loadURL(route);
 await waitFor(window,`document.querySelector('#pending .a-text')?.textContent.includes('变化率')`);
 fixture.release();
 await waitFor(window,`document.querySelector('[data-export-answer]') && document.querySelector('.a-text .katex') && document.querySelector('.a-text table') && !!document.querySelector('iframe[data-local-visual]')`);
 await window.webContents.executeJavaScript(`document.querySelector('iframe[data-local-visual]').scrollIntoView({block:'center'}); true`);
 const timings=await waitFor(window,`fetch('/api/tasks/'+${JSON.stringify(task)}).then(r=>r.json()).then(j=>j.status==='completed'&&j.timings?.firstVisibleBodyMs>=0&&j.timings?.firstUsableVisualMs>=0&&j.timings?.allWorkMs>=0&&j.timings)`);
 assert.equal(fixture.calls(),1);
 const report={ok:true,platform:process.platform,electron:process.versions.electron,themes,screenshots,composer,restoredBackground:true,fixtureModelCalls:fixture.calls(),timings};
 await fs.writeFile(path.join(root,'Windows-ui-check.json'),JSON.stringify(report,null,2));
 return report;
};

// The window self-check never uses a user provider or external requests.
module.exports.fixture=()=>{
 let release,count=0;
 const gate=new Promise(resolve=>{release=resolve;});
 const config={baseUrl:'https://fixture.invalid/v1',model:'fixture',apiKey:'synthetic'};
 const encoder=new TextEncoder();
 const packet=delta=>encoder.encode('data: '+JSON.stringify({choices:[{delta}]})+'\n\n');
 const finish=encoder.encode('data: [DONE]\n\n');
 const tail=[
  '\n\n斜率可以写作 $m=\\Delta y/\\Delta x$。',
  '\n\n| 项目 | 含义 |\n| --- | --- |\n| 斜率 | 变化率 |',
  '\n\n@@{"t":"view","kind":"plot","title":"斜率","curves":[{"expr":"a*x"}],"controls":[{"id":"a","value":1}]}\n',
  '\n调节参数，观察图线方向。',
 ].join('');
 return {provider:{config:()=>config,public:()=>({model:config.model,keySet:true})},release,calls:()=>count,
  fetcher:async()=>{
   count++;
   return new Response(new ReadableStream({async start(controller){
    controller.enqueue(packet({reasoning_content:'不应显示的合成字段'}));
    controller.enqueue(packet({content:'**斜率是变化率。**'}));
    await gate;
    controller.enqueue(packet({content:tail}));
    controller.enqueue(finish);
    controller.close();
   }}),{headers:{'Content-Type':'text/event-stream'}});
  }};
};

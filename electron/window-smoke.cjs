const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
module.exports=async function(window,nativeTheme,root){
 const themes={};
 for(const theme of ['light','dark']){
  nativeTheme.themeSource=theme;
  let state;
  for(let attempt=0;attempt<40;attempt++){
   state=await window.webContents.executeJavaScript(`({titlebar:document.documentElement.hasAttribute('data-win-titlebar'),menuButton:!!document.querySelector('.win-titlebar-menu'),height:document.querySelector('.win-titlebar')?.getBoundingClientRect().height||0,background:getComputedStyle(document.body).backgroundColor,heading:document.querySelector('#workspace-title')?.textContent||''})`);
   if(state.titlebar&&state.menuButton&&state.height>=34&&state.background===(theme==='dark'?'rgb(25, 25, 25)':'rgb(241, 246, 236)'))break;
   await pause(50);
  }
  assert.equal(window.isMenuBarVisible(),false,'Windows native menu must remain removed');
  assert.equal(state.titlebar,true);assert.equal(state.menuButton,true);assert.ok(state.height>=34);
  assert.equal(state.background,theme==='dark'?'rgb(25, 25, 25)':'rgb(241, 246, 236)');
  assert.match(state.heading,/🌿|🌱/);
  themes[theme]={...state,nativeMenuVisible:window.isMenuBarVisible(),backgroundColor:window.getBackgroundColor()};
  await fs.writeFile(path.join(root,'Windows-ui-'+theme+'.png'),(await window.webContents.capturePage()).toPNG());
 }
 const report={ok:true,platform:process.platform,electron:process.versions.electron,themes};
 await fs.writeFile(path.join(root,'Windows-ui-check.json'),JSON.stringify(report,null,2));
 return report;
};

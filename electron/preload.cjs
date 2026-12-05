const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('desktop',{invoke:(method,payload)=>ipcRenderer.invoke('desktop:action',{method,payload}),platform:process.platform});

if(process.platform==='win32' && window.top===window && navigator.windowControlsOverlay){
 window.addEventListener('DOMContentLoaded',()=>{
  const bar=document.createElement('div');
  bar.className='win-titlebar';
  bar.setAttribute('aria-hidden','true');
  const title=document.createElement('div');
  title.className='win-titlebar-drag';
  title.textContent=document.title || '一问生枝';
  bar.append(title);
  document.documentElement.setAttribute('data-win-titlebar','');
  document.body.prepend(bar);
 },{once:true});
}

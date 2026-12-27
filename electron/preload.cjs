const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('desktop',{invoke:(method,payload)=>ipcRenderer.invoke('desktop:action',{method,payload}),platform:process.platform});

if(process.platform==='win32' && window.top===window && navigator.windowControlsOverlay){
 window.addEventListener('DOMContentLoaded',()=>{
  const bar=document.createElement('div');
  bar.className='win-titlebar';
  bar.setAttribute('role','banner');bar.setAttribute('aria-label','应用标题栏');
  const title=document.createElement('div');
  title.className='win-titlebar-drag';
  const menu=document.createElement('button');menu.className='win-titlebar-menu';menu.type='button';menu.textContent='⋯';menu.title='应用菜单（F10）';menu.setAttribute('aria-label','应用菜单');menu.addEventListener('click',()=>ipcRenderer.invoke('desktop:action',{method:'menu'}));
  const label=document.createElement('span');label.textContent='一问生枝';label.setAttribute('aria-hidden','true');title.append(menu,label);bar.append(title);
  document.documentElement.setAttribute('data-win-titlebar','');
  document.body.prepend(bar);
  ipcRenderer.invoke('desktop:action',{method:'info'}).then(({data})=>{
   if(data?.build){
    label.textContent='一问生枝 · 预览 '+data.build;
    label.removeAttribute('aria-hidden');
   }
  }).catch(()=>{});
 },{once:true});
}

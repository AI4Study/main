const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('desktop',{invoke:(method,payload)=>ipcRenderer.invoke('desktop:action',{method,payload}),platform:process.platform});

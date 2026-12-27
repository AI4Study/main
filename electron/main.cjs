const {app,BrowserWindow,ipcMain,Menu,Tray,nativeImage,nativeTheme,globalShortcut,safeStorage,dialog,net,shell,screen,clipboard}=require('electron');
const path=require('node:path');const fs=require('node:fs/promises');const {mkdirSync}=require('node:fs');const {randomBytes}=require('node:crypto');
const {previewBuild}=require('../package.json');
const windowTitle=previewBuild?'一问生枝 · 预览 '+previewBuild:'一问生枝 公测版';
const isWindowSmoke=process.argv.includes('--window-smoke');
const profile=path.resolve(previewBuild&&!isWindowSmoke
  ? path.join(path.dirname(process.execPath),'..','preview-data')
  : process.env.VIBE_STUDIO_DATA||path.join(app.getPath('appData'),'CognitiveStudio'));
mkdirSync(profile,{recursive:true,mode:0o700});
app.setPath('userData',profile);
if(isWindowSmoke)app.disableHardwareAcceleration();
if(process.platform==='win32')app.setAppUserModelId(previewBuild?'org.vibelearning.studio.preview':'org.vibelearning.studio');
let engine,provider,prompts,main,tray,root,closeWindow,workspaceFolders,quitting=false;const windows=new Set();
const {windowBounds}=require('./window-layout.cjs');
const {windowChrome,removeWindowsMenu,windowShortcut}=require('./window-chrome.cjs');
const {guardSubframeNavigation}=require('./navigation.cjs');
const {createExitRequest,createWindowClose,finishQuit}=require('./shutdown.cjs');
const iconPath=path.join(__dirname,'../assets/icon.png');
function validSender(event){return engine&&event.senderFrame===event.sender.mainFrame&&windows.has(BrowserWindow.fromWebContents(event.sender))&&new URL(event.senderFrame.url).origin===engine.origin;}
function createWindow(route='/',kind='main'){const w=new BrowserWindow({...windowBounds(kind,screen.getPrimaryDisplay().workAreaSize),title:windowTitle,show:false,...windowChrome(process.platform,nativeTheme.shouldUseDarkColors),icon:iconPath,webPreferences:{preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,nodeIntegration:false,sandbox:true,webSecurity:true}});
 if(previewBuild)w.on('page-title-updated',(event,title)=>{
  event.preventDefault();
  w.setTitle(title+' · '+windowTitle);
 });
 removeWindowsMenu(w,process.platform);
 w.webContents.on('will-frame-navigate',guardSubframeNavigation);
 if(process.platform==='win32')w.webContents.on('before-input-event',(event,input)=>{
  if(windowShortcut(input,{menu:()=>Menu.getApplicationMenu()?.popup({window:w}),zoom:direction=>w.webContents.setZoomFactor(Math.min(3,Math.max(.5,w.webContents.getZoomFactor()+direction*.25))),resetZoom:()=>w.webContents.setZoomFactor(1),reload:()=>w.reload(),home:()=>showMain('/'),fullscreen:()=>w.setFullScreen(!w.isFullScreen())}))event.preventDefault();
 });
 windows.add(w);w.webContents.on('will-navigate',(e,url)=>{try{if(new URL(url).origin!==engine.origin){e.preventDefault();if(/^https?:/.test(url))shell.openExternal(url);}}catch{e.preventDefault();}});w.webContents.setWindowOpenHandler(({url})=>{if(url.startsWith(engine.origin+'/'))showMain(new URL(url).pathname+new URL(url).search+new URL(url).hash);else if(/^https?:/.test(url))shell.openExternal(url);return {action:'deny'};});w.webContents.on('will-attach-webview',e=>e.preventDefault());w.loadURL(engine.origin+route);w.once('ready-to-show',()=>w.show());w.on('close',event=>{if(!quitting){event.preventDefault();closeWindow(w).catch(()=>{if(!w.isDestroyed())w.hide();});}});w.on('closed',()=>{windows.delete(w);if(w===main)main=null;});return w;}
const exitRequest=createExitRequest({
 hasActiveWork:()=>!!engine?.hasActiveWork(),
 confirm:()=>{
  const options={type:'info',title:'后台任务正在运行',message:'还有任务在运行。',buttons:['完成后退出','继续后台运行'],defaultId:1,cancelId:1,noLink:true};
  const window=BrowserWindow.getFocusedWindow();
  return window?dialog.showMessageBox(window,options):dialog.showMessageBox(options);
 },
 hide:()=>{for(const window of windows)if(!window.isDestroyed())window.hide();},
 quit:()=>app.quit(),
});
function requestExit(){
 if(quitting)return;
 exitRequest.request()?.catch(error=>console.error('退出确认未完成',error.message));
}
function showMain(route){
 if(!engine||quitting)return;
 exitRequest.cancel();
 if(!main)main=createWindow(route||'/');
 else if(route)main.loadURL(engine.origin+route);
 if(main.isMinimized())main.restore();
 main.show();
 main.focus();
}
async function importFolder(){const result=await dialog.showOpenDialog(BrowserWindow.getFocusedWindow()||main,{title:'选择含 topic.json 的学习项目文件夹',properties:['openDirectory']});if(result.canceled)return {canceled:true};const {importProject}=await import('../src/core/project-import.mjs');const imported=await importProject(result.filePaths[0],path.join(root,'learning-data'));engine.queueMap(imported.slug);showMain('/'+imported.slug+'/');return imported;}
async function importZip(){const result=await dialog.showOpenDialog(BrowserWindow.getFocusedWindow()||main,{title:'选择导出的学习项目 ZIP',properties:['openFile'],filters:[{name:'学习项目 ZIP',extensions:['zip']}]});if(result.canceled)return {canceled:true};const {importProjectArchive}=await import('../src/core/project-archive.mjs');const imported=await importProjectArchive(result.filePaths[0],path.join(root,'learning-data'));engine.queueMap(imported.slug);showMain('/'+imported.slug+'/');return imported;}
async function storageWait(operation){let timer;try{return await Promise.race([operation,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('系统加密存储暂时无法读取。Mac 请在系统弹窗中允许“一问生枝”访问钥匙串，再重新连接模型；也可在设置中重新保存 API Key。')),60000);})]);}finally{clearTimeout(timer);}}
async function boot(){root=app.getPath('userData');if(isWindowSmoke&&(!process.env.VIBE_STUDIO_DATA||process.platform!=='win32'))throw Error('窗口检查必须使用Windows隔离目录');const {ProviderVault}=await import('../src/core/credentials.mjs');const {PromptStore}=await import('../src/core/prompt-store.mjs');const {desktopHTTP,desktopHome}=await import('../src/desktop/http.mjs');const {startLearningEngine}=await import('../src/engine/serve.mjs');
 provider=new ProviderVault(root,{description:'密钥由系统加密保存在本机。Mac 首次使用或更新后可能要求钥匙串授权；Windows 通常无需额外输入电脑密码。',encrypt:key=>{if(!safeStorage.isEncryptionAvailable()||(process.platform==='linux'&&safeStorage.getSelectedStorageBackend()==='basic_text'))throw new Error('系统安全存储不可用，密钥未保存');return safeStorage.encryptString(key).toString('base64');},decrypt:encrypted=>safeStorage.decryptString(Buffer.from(encrypted,'base64')),encryptAsync:async key=>{if(!await storageWait(safeStorage.isAsyncEncryptionAvailable()))throw Error('系统安全存储不可用，密钥未保存');return (await storageWait(safeStorage.encryptStringAsync(key))).toString('base64');},decryptAsync:async encrypted=>(await storageWait(safeStorage.decryptStringAsync(Buffer.from(encrypted,'base64')))).result});prompts=new PromptStore(root);
 if(process.argv.includes('--evaluate-learning')){
  if(!process.env.VIBE_STUDIO_DATA)throw Error('学习评估必须使用隔离的数据目录');
  const {evaluateLearning,evaluateNumericalAudit,evaluateFormatting}=await import('../src/desktop/evaluate-learning.mjs');
  const evaluate=process.argv.includes('--formatting-cases')?evaluateFormatting:process.argv.includes('--audit-numerics')?evaluateNumericalAudit:evaluateLearning;
  const result=await evaluate({config:await provider.configAsync(),root:path.join(root,'evaluation'),fetcher:(url,options)=>net.fetch(url,options),onProgress:message=>process.stdout.write(message+'\n')});
  process.stdout.write(JSON.stringify(result)+'\n');app.exit(0);return;
 }
 if(process.argv.includes('--compare-modes')){
  if(!process.env.VIBE_STUDIO_DATA)throw Error('对照测试必须使用隔离的数据目录');
  const {compareModes}=await import('../src/desktop/compare-modes.mjs');
  const result=await compareModes({config:await provider.configAsync(),root:path.join(root,'comparison'),fetcher:globalThis.fetch,onProgress:message=>process.stdout.write(message+'\n')});
  process.stdout.write(JSON.stringify(result)+'\n');app.exit(0);return;
 }
 const {WorkspaceFolders}=await import('../src/core/workspace-folders.mjs');const {FileStore}=await import('../src/core/files.mjs');workspaceFolders=new WorkspaceFolders(path.join(root,'learning-data'),new FileStore(path.join(root,'learning-data')));
 const windowSmoke=isWindowSmoke?require('./window-smoke.cjs'):null;
 const fixture=windowSmoke?.fixture();
 const token=randomBytes(32).toString('hex');engine=await startLearningEngine({root:path.join(root,'learning-data'),port:0,token,provider:fixture?.provider||provider,promptStore:prompts,fetcher:fixture?.fetcher||((url,options)=>net.fetch(url,options)),onRequest:desktopHTTP(prompts,path.join(root,'learning-data')),homePage:desktopHome});
 const closeChoicePath=path.join(root,'close-preference.json');
 const rememberedCloseChoice=await fs.readFile(closeChoicePath,'utf8').then(value=>{const choice=JSON.parse(value)?.choice;return choice===0||choice===1?choice:null;}).catch(()=>null);
 const ses=require('electron').session.defaultSession;ses.webRequest.onBeforeSendHeaders((details,callback)=>{if(details.url.startsWith(engine.origin+'/'))details.requestHeaders['X-Vibe-Token']=token;callback({requestHeaders:details.requestHeaders});});ses.setPermissionRequestHandler((_wc,_permission,callback)=>callback(false));ses.setPermissionCheckHandler(()=>false);ses.on('will-download',(_event,item)=>item.setSaveDialogOptions({title:'保存学习成果',defaultPath:path.join(app.getPath('downloads'),path.basename(item.getFilename()))}));
 ipcMain.handle('desktop:action',async(event,{method,payload})=>{try{if(quitting)throw Error('应用正在退出');if(!validSender(event))throw new Error('拒绝非应用窗口调用');switch(method){case'menu':Menu.getApplicationMenu()?.popup({window:BrowserWindow.fromWebContents(event.sender)});return {ok:true};case'projectFolder':{
 if(payload?.workspaceId)workspaceFolders.workspaces.get(payload.workspaceId);
 const chosen=await dialog.showOpenDialog(BrowserWindow.getFocusedWindow()||main,{title:payload?.workspaceId?'连接项目文件夹':'从文件夹新建项目',properties:['openDirectory']});
 if(chosen.canceled)return {ok:true,data:{canceled:true}};
 return {ok:true,data:await workspaceFolders.connect(payload?.workspaceId,chosen.filePaths[0])};
 }case'projectFolderList':return {ok:true,data:await workspaceFolders.list(payload?.workspaceId,payload?.path||'')};
 case'projectFolderImport':return {ok:true,data:await workspaceFolders.import(payload?.workspaceId,payload?.paths)};
 case'projectFolderDisconnect':return {ok:true,data:await workspaceFolders.disconnect(payload?.workspaceId)};
 case'projectFolderOpen':{const {file}=await workspaceFolders.resolve(payload?.workspaceId);const error=await shell.openPath(file);if(error)throw Error('无法打开本地文件夹：'+error);return {ok:true};}
 case'home':showMain('/');return {ok:true};case'copyAnswer':{const text=payload?.text;if(typeof text!=='string'||!text.trim()||text.length>100000)throw new Error('没有可复制的回答');clipboard.writeText(text);return {ok:true};}case'import':return {ok:true,data:await importZip()};case'importFolder':return {ok:true,data:await importFolder()};case'info':return {ok:true,data:{platform:process.platform,version:app.getVersion(),build:previewBuild}};default:throw new Error('未知桌面操作');}}catch(e){return {ok:false,error:e.message};}});
 app.setAboutPanelOptions({applicationName:'一问生枝',applicationVersion:app.getVersion()+(previewBuild?' · '+previewBuild:' 公测版'),credits:'一问生枝｜探索式学习工作台。这一份是公测版。'});
 if(process.platform==='darwin')app.dock.setIcon(iconPath);
 if(process.platform==='win32')nativeTheme.on('updated',()=>{
  const chrome=windowChrome(process.platform,nativeTheme.shouldUseDarkColors);
  for(const window of windows){window.setTitleBarOverlay(chrome.titleBarOverlay);window.setBackgroundColor(chrome.backgroundColor);}
 });
 Menu.setApplicationMenu(Menu.buildFromTemplate([...(process.platform==='darwin'?[{label:'一问生枝',submenu:[{label:'关于一问生枝',role:'about'},{type:'separator'},{label:'模型设置',click:()=>showMain('/?settings=1')},{label:'退出一问生枝',accelerator:'CommandOrControl+Q',click:requestExit}]}]:[]),{label:'文件',submenu:[{label:'工作台',accelerator:'CommandOrControl+1',click:()=>showMain('/')},{label:'导入学习项目 ZIP…',click:()=>importZip().catch(e=>dialog.showErrorBox('导入失败',e.message))},{label:'导入项目文件夹…',click:()=>importFolder().catch(e=>dialog.showErrorBox('导入失败',e.message))},{type:'separator'},...(process.platform!=='darwin'?[{label:'退出一问生枝',accelerator:'CommandOrControl+Q',click:requestExit}]:[])]},{label:'编辑',submenu:[{role:'undo'},{role:'redo'},{type:'separator'},{role:'cut'},{role:'copy'},{role:'paste'},{role:'selectAll'}]},{label:'视图',submenu:[{role:'reload'},{role:'resetZoom'},{role:'zoomIn'},{role:'zoomOut'},{role:'togglefullscreen'},...(!app.isPackaged?[{type:'separator'},{label:'开发者工具',role:'toggleDevTools'}]:[])]},{label:'窗口',submenu:[{role:'minimize'},{role:'close'}]}]));
 const trayIcon=nativeImage.createFromPath(iconPath).resize({width:18,height:18});tray=new Tray(trayIcon);tray.setToolTip(windowTitle);tray.setContextMenu(Menu.buildFromTemplate([{label:'打开工作台',click:()=>showMain('/')},{label:'恢复关闭提示',click:()=>{closeWindow.resetRememberedChoice();fs.rm(closeChoicePath,{force:true}).catch(()=>{});}},{type:'separator'},{label:'退出',click:requestExit}]));tray.on('click',()=>showMain());
 closeWindow=createWindowClose({
  rememberedChoice:rememberedCloseChoice,
  rememberChoice:choice=>fs.writeFile(closeChoicePath,JSON.stringify({choice}),{mode:0o600}).catch(()=>{}),
  isQuitting:()=>quitting,hasActiveWork:()=>engine.hasActiveWork(),quit:requestExit,
  confirm:window=>dialog.showMessageBox(window,{
   type:'info',title:'关闭一问生枝',message:'要隐藏窗口还是退出应用？',
   detail:'最小化到托盘后，程序仍在后台运行。要完全关闭，请选择「退出程序」，或在托盘菜单里点「退出」。',
   buttons:['最小化到托盘','退出程序','取消'],defaultId:0,cancelId:2,
   checkboxLabel:'记住我的选择',checkboxChecked:false,noLink:true,
  }),
 });
 main=createWindow('/?opening=1'+(previewBuild?'&preview='+encodeURIComponent(previewBuild):''));
 if(windowSmoke){
  const report=await windowSmoke(main,nativeTheme,root,fixture);process.stdout.write(JSON.stringify(report)+'\n');quitting=true;workspaceFolders.close();await engine.close();app.exit(0);
 }
}
if(!app.requestSingleInstanceLock())app.quit();else{app.on('second-instance',()=>showMain());app.whenReady().then(boot).catch(e=>{if(process.argv.includes('--compare-modes')||process.argv.includes('--evaluate-learning')||process.argv.includes('--window-smoke'))process.stderr.write(e.message+'\n');else dialog.showErrorBox('启动失败',e.message);app.exit(1);});app.on('activate',()=>{if(!quitting)showMain();});app.on('window-all-closed',()=>{});app.on('before-quit',event=>{if(!engine)return;event.preventDefault();if(quitting)return;if(engine.hasActiveWork()){requestExit();return;}quitting=true;exitRequest.cancel();workspaceFolders?.close();finishQuit(engine,globalShortcut,app);});}

// The local Mac installer requests a graceful exit before replacing the app bundle.
if(process.platform==='darwin')process.on('SIGTERM',()=>app.quit());

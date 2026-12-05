async function finishQuit(engine,shortcuts,app){
  shortcuts.unregisterAll();
  try{
    await engine.close();
    // Finish the async shutdown explicitly; a nested app.quit() can be ignored.
    app.exit(0);
  }catch{
    console.error('退出时关闭本机服务失败');
    app.exit(1);
  }
}
function createWindowClose({alreadyShown=false,isQuitting,quit,remember,confirm}){
  let shown=alreadyShown,pending=false;
  return async window=>{
    if(shown){window.hide();return;}
    if(pending)return;
    pending=true;
    try{
      const {response}=await confirm(window);
      if(response===2||isQuitting()||window.isDestroyed())return;
      shown=true;
      await remember();
      if(isQuitting()||window.isDestroyed())return;
      if(response===1)quit();
      else window.hide();
    }finally{pending=false;}
  };
}
module.exports={createWindowClose,finishQuit};

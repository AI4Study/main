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
module.exports={finishQuit};

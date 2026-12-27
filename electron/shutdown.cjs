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
function createWindowClose({rememberedChoice=null,rememberChoice=async()=>{},isQuitting,hasActiveWork=()=>false,quit,confirm}){
  let pending=false;
  const close=async window=>{
    if(pending)return;
    pending=true;
    try{
      if(isQuitting()||window.isDestroyed())return;
      if(hasActiveWork()){window.hide();return;}
      if(rememberedChoice===0){window.hide();return;}
      if(rememberedChoice===1){quit();return;}
      const {response,checkboxChecked}=await confirm(window);
      if((response!==0&&response!==1)||isQuitting()||window.isDestroyed())return;
      if(hasActiveWork()){window.hide();return;}
      if(checkboxChecked){
        rememberedChoice=response;
        try{await rememberChoice(response);}catch{}
      }
      if(response===1&&!hasActiveWork())quit();
      else window.hide();
    }finally{pending=false;}
  };
  close.resetRememberedChoice=()=>{rememberedChoice=null;};
  return close;
}

function createExitRequest({hasActiveWork,confirm,hide,quit,interval=500}){
  let prompt,scheduled;
  const cancel=()=>{
    clearInterval(scheduled);
    scheduled=null;
  };
  const finish=()=>{
    if(hasActiveWork())return;
    cancel();
    quit();
  };

  return {
    request(){
      if(prompt)return prompt;
      if(!hasActiveWork()){finish();return;}
      if(scheduled)return;
      prompt=Promise.resolve().then(confirm).then(({response})=>{
        if(response!==0)return;
        hide();
        scheduled=setInterval(finish,interval);
        finish();
      }).finally(()=>{prompt=null;});
      return prompt;
    },
    cancel,
  };
}

module.exports={createExitRequest,createWindowClose,finishQuit};

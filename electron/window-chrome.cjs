// Keep native caption controls while replacing Windows' separate title/menu bars.
function windowChrome(platform,dark=false){
 const backgroundColor=dark?'#191919':'#ffffff';
 return {backgroundColor,titleBarStyle:platform==='win32'?'hidden':platform==='darwin'?'hiddenInset':'default',
  ...(platform==='win32'?{autoHideMenuBar:true,titleBarOverlay:{color:dark?'#242424':'#f7f7f5',symbolColor:dark?'#e3e3e1':'#37352f',height:34}}:{})};
}
function removeWindowsMenu(window,platform){
 if(platform!=='win32')return;
 window.setAutoHideMenuBar(true);
 window.setMenu(null);
 window.setMenuBarVisibility(false);
}
function windowShortcut(input,actions){
 if(input.type!=='keyDown'||input.isAutoRepeat)return false;
 const key=String(input.key).toLowerCase();
 if(key==='f10'&&!input.control&&!input.meta){actions.menu();return true;}
 if(input.control&&!input.alt&&!input.meta){
  if(['+','=','add'].includes(key)){actions.zoom(1);return true;}
  if(['-','subtract'].includes(key)){actions.zoom(-1);return true;}
  if(key==='0'){actions.resetZoom();return true;}
  if(key==='r'){actions.reload();return true;}
  if(key==='1'){actions.home();return true;}
 }
 if(key==='f11'&&!input.control&&!input.alt&&!input.meta){actions.fullscreen();return true;}
 return false;
}
module.exports={windowChrome,removeWindowsMenu,windowShortcut};

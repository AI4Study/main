import test from 'node:test';
import assert from 'node:assert/strict';
import {windowChrome,removeWindowsMenu,windowShortcut} from '../electron/window-chrome.cjs';

test('Windows removes the menu rather than merely hiding it, without changing Mac menus',()=>{
 const calls=[];
 const window={setAutoHideMenuBar:value=>calls.push(['auto',value]),setMenu:value=>calls.push(['menu',value]),setMenuBarVisibility:value=>calls.push(['visible',value])};
 removeWindowsMenu(window,'darwin');assert.deepEqual(calls,[]);
 removeWindowsMenu(window,'win32');assert.deepEqual(calls,[['auto',true],['menu',null],['visible',false]]);
 for(const dark of [false,true]){
  const chrome=windowChrome('win32',dark);
  assert.equal(chrome.titleBarStyle,'hidden');assert.equal(chrome.titleBarOverlay.height,34);
  assert.equal(chrome.titleBarOverlay.color,dark?'#242424':'#f7f7f5');
 }
 assert.equal(windowChrome('darwin').titleBarStyle,'hiddenInset');
 assert.equal(windowChrome('darwin').titleBarOverlay,undefined);
});

test('menu removal retains navigation and zoom shortcuts without intercepting editing or AltGr',()=>{
 const calls=[],actions=Object.fromEntries(['menu','zoom','resetZoom','reload','home','fullscreen'].map(name=>[name,(value)=>calls.push([name,value])]));
 const key=(key,extra={})=>windowShortcut({type:'keyDown',key,...extra},actions);
 assert.equal(key('F10'),true);assert.equal(key('=',{control:true}),true);
 assert.equal(key('-',{control:true}),true);assert.equal(key('0',{control:true}),true);
 assert.equal(key('1',{control:true}),true);assert.equal(key('r',{control:true}),true);assert.equal(key('F11'),true);
 assert.deepEqual(calls.map(c=>c[0]),['menu','zoom','zoom','resetZoom','home','reload','fullscreen']);
 assert.deepEqual(calls.filter(c=>c[0]==='zoom').map(c=>c[1]),[1,-1]);
 for(const input of [{key:'c',control:true},{key:'=',control:true,alt:true},{key:'r',control:true,type:'keyUp'},{key:'F10',isAutoRepeat:true}])assert.equal(key(input.key,input),false);
 assert.equal(calls.length,7);
});

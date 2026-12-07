import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import os from 'node:os';
import path from 'node:path';
import {loadImage} from '@napi-rs/canvas';
import {startLearningEngine} from '../src/engine/serve.mjs';
import {desktopHome,desktopHTTP} from '../src/desktop/http.mjs';
import {PromptStore} from '../src/core/prompt-store.mjs';
const script=await fs.readFile(new URL('../src/desktop/opening.js',import.meta.url),'utf8');
function opening({search='?opening=1',reduced=false,loading=false,pending=false}={}){
 const listeners=new Map(),timers=new Map(),classes=new Set(),removed=[];
 const shell={inert:false,style:{opacity:'.75'}},focus={isConnected:true,focus(){this.restored=true;}};
 const element=()=>({style:{},setAttribute(){},querySelector(){return element();},focus(){},remove(){removed.push(this);}});
 const document={documentElement:{classList:{add:c=>classes.add(c),remove:c=>classes.delete(c)}},readyState:loading?'loading':'complete',activeElement:focus,
  addEventListener:(name,fn)=>listeners.set(name,fn),removeEventListener:name=>listeners.delete(name),
  querySelector:()=>shell,createElement:element,body:{append(){}},fonts:{load:()=>Promise.resolve([])}};
 const routes=[];const context=vm.createContext({document,URLSearchParams,history:{state:null,replaceState:(_state,_title,url)=>routes.push(url)},location:{pathname:'/',search,hash:''},
  matchMedia:()=>({matches:reduced,addEventListener(){},removeEventListener(){}}),getComputedStyle:()=>({getPropertyValue:()=> '1'}),
  setTimeout:fn=>{timers.set(1,fn);return 1;},clearTimeout:id=>timers.delete(id),cancelAnimationFrame(){},
  fetch:()=>pending?new Promise(()=>{}):Promise.resolve({ok:false}),
 });context.window=context;
 vm.runInContext(script,context);
 return {ready:context.AppOpening.ready,listeners,timers,classes,shell,focus,routes,removed};
}

test('opening never leaves the workbench blocked on ordinary navigation, motion preferences or failed assets',async t=>{
 await t.test('normal navigation performs no opening or focus changes',async()=>{const state=opening({search:'?mode=learning'});await state.ready;assert.equal(state.timers.size,0);assert.equal(state.classes.size,0);assert.equal(state.shell.inert,false);});
 await t.test('reduced motion goes straight through and removes the one-use URL flag',async()=>{const state=opening({reduced:true,search:'?opening=1&mode=learning'});await state.ready;assert.deepEqual(state.routes,['/?mode=learning']);assert.equal(state.classes.size,0);assert.equal(state.timers.size,0);});
 await t.test('Escape can skip before assets or DOM are ready',async()=>{const state=opening({loading:true});let prevented=false;state.listeners.get('keydown')({key:'Escape',preventDefault(){prevented=true;}});await state.ready;assert.ok(prevented);assert.equal(state.classes.size,0);assert.equal(state.timers.size,0);});
 await t.test('a failed asset restores original input, opacity and focus',async()=>{const state=opening();await state.ready;assert.equal(state.shell.inert,false);assert.equal(state.shell.style.opacity,'.75');assert.ok(state.focus.restored);assert.equal(state.removed.length,1);assert.equal(state.listeners.has('keydown'),false);});
 await t.test('a stalled asset is bounded and cannot hold API onboarding',async()=>{const state=opening({pending:true});assert.equal(state.shell.inert,true);state.timers.get(1)();await state.ready;assert.equal(state.shell.inert,false);assert.equal(state.classes.size,0);assert.ok(state.focus.restored);});
});

test('opening assets are local and explicitly allowlisted and no replay controls are added',async t=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'yiwen-opening-assets-'));
 const prompts=new PromptStore(root),engine=await startLearningEngine({root,port:0,homePage:desktopHome,onRequest:desktopHTTP(prompts,root)});
 t.after(async()=>{await engine.close();await fs.rm(root,{recursive:true,force:true});});
 for(const [file,type] of [['opening.js','javascript'],['opening.css','text/css'],['brand/yiwen-logo-layered.svg','image/svg+xml'],['brand/question-mark-handdrawn.svg','image/svg+xml'],['brand/fonts/OpeningXing.woff','font/woff']]){
  const response=await fetch(engine.origin+'/desktop-assets/'+file);assert.equal(response.status,200);assert.ok(response.headers.get('content-type').includes(type));assert.ok((await response.arrayBuffer()).byteLength>100);
 }
 assert.equal((await fetch(engine.origin+'/desktop-assets/brand/unknown.svg')).status,404);
 const home=await(await fetch(engine.origin+'/')).text();assert.match(home,/opening\.js/);assert.doesNotMatch(home,/重播|从头播放|动画时间|6\.5 秒/);
 assert.doesNotMatch(script,/replay|play-toggle|timeline|data-version/);
});

test('platform icons contain Windows bitmaps and a decodable PNG at their declared dimensions',async()=>{
 const base=new URL('../assets/',import.meta.url),png=await loadImage(await fs.readFile(new URL('icon.png',base)));assert.equal(png.width,1024);assert.equal(png.height,1024);
 const ico=await fs.readFile(new URL('icon.ico',base));assert.equal(ico.readUInt16LE(2),1);
 const count=ico.readUInt16LE(4);assert.ok(count>=6);
 for(let i=0;i<count;i++){const at=6+i*16,length=ico.readUInt32LE(at+8),offset=ico.readUInt32LE(at+12),image=ico.subarray(offset,offset+length),size=ico[at]||256;assert.equal(image.readUInt32LE(0),40);assert.equal(image.readInt32LE(4),size);assert.equal(image.readInt32LE(8),size*2);assert.equal(ico[at+1]||256,size);}
 const icns=await fs.readFile(new URL('icon.icns',base));assert.equal(icns.subarray(0,4).toString(),'icns');assert.equal(icns.readUInt32BE(4),icns.length);
});

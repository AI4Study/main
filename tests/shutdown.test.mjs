import test from 'node:test';
import assert from 'node:assert/strict';
import {createWindowClose,finishQuit} from '../electron/shutdown.cjs';

test('app exits only after the local engine has finished closing',async()=>{
  const events=[];let release;
  const closing=new Promise(resolve=>{release=resolve;});
  const pending=finishQuit({close:()=>{events.push('close');return closing;}},{unregisterAll:()=>events.push('unregister')},{exit:code=>events.push(['exit',code])});
  assert.deepEqual(events,['unregister','close']);
  release();await pending;
  assert.deepEqual(events,['unregister','close',['exit',0]]);
});

test('a failed shutdown still exits with a failure status instead of leaving a dead app',async()=>{
  const codes=[];
  await finishQuit({close:async()=>{throw Error('synthetic shutdown failure');}},{unregisterAll:()=>{}},{exit:code=>codes.push(code)});
  assert.deepEqual(codes,[1]);
});

test('each window close offers tray, exit, or cancel and keeps cancellation reversible',async()=>{
 let next=2;
 const actions=[];
 const window={hide:()=>actions.push('hide'),isDestroyed:()=>false};
 const close=createWindowClose({
  isQuitting:()=>false,confirm:async()=>{actions.push('prompt');return {response:next};},
  quit:()=>actions.push('quit'),
 });
 await close(window);
 assert.deepEqual(actions,['prompt']);
 next=0;
 await close(window);
 await close(window);
 assert.deepEqual(actions,['prompt','prompt','hide','prompt','hide']);
});

test('choosing exit on a window close invokes the normal app quit path',async()=>{
 const actions=[];
 const window={hide:()=>actions.push('hide'),isDestroyed:()=>false};
 const close=createWindowClose({
  isQuitting:()=>false,confirm:async()=>({response:1}),
  quit:()=>actions.push('quit'),
 });
 await close(window);
 assert.deepEqual(actions,['quit']);
});

test('remembering a close choice applies it on later closes without showing the prompt',async()=>{
 const actions=[];
 const window={hide:()=>actions.push('hide'),isDestroyed:()=>false};
 let remembered=null;
 let prompts=0;
 const close=createWindowClose({
  isQuitting:()=>false,quit:()=>actions.push('quit'),
  rememberChoice:async choice=>{remembered=choice;},
  confirm:async()=>{prompts++;return {response:0,checkboxChecked:true};},
 });
 await close(window);
 await close(window);
 assert.equal(remembered,0);
 assert.equal(prompts,1);
 assert.deepEqual(actions,['hide','hide']);
 close.resetRememberedChoice();
 await close(window);
 assert.equal(prompts,2);
});

test('a saved exit choice skips the prompt and quits',async()=>{
 const actions=[];
 const close=createWindowClose({
  rememberedChoice:1,isQuitting:()=>false,quit:()=>actions.push('quit'),
  confirm:async()=>{throw Error('a saved choice should skip the prompt');},
 });
 await close({hide:()=>actions.push('hide'),isDestroyed:()=>false});
 assert.deepEqual(actions,['quit']);
});

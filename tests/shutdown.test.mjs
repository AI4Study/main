import test from 'node:test';
import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';
import {createExitRequest,createWindowClose,finishQuit} from '../electron/shutdown.cjs';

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

test('closing while tasks run hides the window even with a saved exit preference',async()=>{
 const actions=[];
 let busy=true;
 const window={hide:()=>actions.push('hide'),isDestroyed:()=>false};
 const close=createWindowClose({
  rememberedChoice:1,hasActiveWork:()=>busy,isQuitting:()=>false,
  quit:()=>actions.push('quit'),
  confirm:async()=>{throw Error('a remembered preference needs no prompt');},
 });
 await close(window);
 assert.deepEqual(actions,['hide']);
 busy=false;
 await close(window);
 assert.deepEqual(actions,['hide','quit']);
});

test('a task starting during the close prompt takes precedence over the response',async()=>{
 const actions=[];
 let busy=false,respond;
 const choice=new Promise(resolve=>{respond=resolve;});
 const window={hide:()=>actions.push('hide'),isDestroyed:()=>false};
 const close=createWindowClose({
  hasActiveWork:()=>busy,isQuitting:()=>false,confirm:()=>choice,
  rememberChoice:async()=>actions.push('remember'),quit:()=>actions.push('quit'),
 });
 const closing=close(window);
 busy=true;
 respond({response:1,checkboxChecked:true});
 await closing;
 assert.deepEqual(actions,['hide']);
});

test('deferred quit is canceled by reopening and only exits once work has drained',async t=>{
 const actions=[];
 let busy=true,markQuit;
 const quitting=new Promise(resolve=>{markQuit=resolve;});
 const controller=createExitRequest({
  hasActiveWork:()=>busy,confirm:async()=>({response:0}),interval:5,
  hide:()=>actions.push('hide'),quit:()=>{actions.push('quit');markQuit();},
 });
 t.after(controller.cancel);
 await controller.request();
 assert.deepEqual(actions,['hide']);
 controller.cancel();
 busy=false;
 await delay(25);
 assert.deepEqual(actions,['hide']);
 busy=true;
 await controller.request();
 assert.deepEqual(actions,['hide','hide']);
 busy=false;
 await quitting;
 assert.deepEqual(actions,['hide','hide','quit']);
});

test('explicit quit can leave all tasks in the background',async()=>{
 const controller=createExitRequest({
  hasActiveWork:()=>true,confirm:async()=>({response:1}),
  hide:()=>assert.fail('the current view should remain open'),
  quit:()=>assert.fail('the service should remain running'),
 });
 await controller.request();
 controller.cancel();
});

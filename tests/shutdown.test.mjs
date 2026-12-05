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

test('first window close explains background mode and keeps cancellation reversible',async()=>{
 let next=2;
 const actions=[];
 const window={hide:()=>actions.push('hide'),isDestroyed:()=>false};
 const close=createWindowClose({
  isQuitting:()=>false,confirm:async()=>{actions.push('prompt');return {response:next};},
  remember:async()=>actions.push('remember'),quit:()=>actions.push('quit'),
 });
 await close(window);
 assert.deepEqual(actions,['prompt']);
 next=0;
 await close(window);
 await close(window);
 assert.deepEqual(actions,['prompt','prompt','remember','hide','hide']);
});

test('choosing exit on first window close invokes the normal app quit path',async()=>{
 const actions=[];
 const window={hide:()=>actions.push('hide'),isDestroyed:()=>false};
 const close=createWindowClose({
  isQuitting:()=>false,confirm:async()=>({response:1}),
  remember:async()=>actions.push('remember'),quit:()=>actions.push('quit'),
 });
 await close(window);
 assert.deepEqual(actions,['remember','quit']);
 const reopened=createWindowClose({alreadyShown:true,confirm:async()=>{throw Error('prompt repeated');}});
 await reopened(window);
 assert.deepEqual(actions,['remember','quit','hide']);
});

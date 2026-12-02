import test from 'node:test';
import assert from 'node:assert/strict';
import {finishQuit} from '../electron/shutdown.cjs';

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

import test from 'node:test';
import assert from 'node:assert/strict';
import {windowBounds} from '../electron/window-layout.cjs';

test('main and tool windows fit small or scaled work areas without unreachable minimum sizes',()=>{
  for(const area of [{width:1093,height:584},{width:853,height:450},{width:1920,height:1040}]){
    for(const kind of ['main','quick','prompts']){
      const bounds=windowBounds(kind,area);
      assert.ok(bounds.width>0&&bounds.width<area.width,`${kind}: width fits`);
      assert.ok(bounds.height>0&&bounds.height<area.height,`${kind}: height fits`);
      assert.ok(bounds.minWidth<=bounds.width,`${kind}: minimum width fits`);
      assert.ok(bounds.minHeight<=bounds.height,`${kind}: minimum height fits`);
    }
  }
});

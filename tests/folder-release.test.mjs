import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {WorkspaceFolders} from '../src/core/workspace-folders.mjs';

for(const change of [false,true])test(change?'reject a file changed during import without saving a partial snapshot':'import short file reads completely and keep the original unchanged',async t=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'yiwen-folder-release-'));
 const source=path.join(root,'source');await fs.mkdir(source);
 const file=path.join(source,'lesson.md'),content=Buffer.from('地址线决定字数，数据线决定字长。\n'.repeat(30));
 await fs.writeFile(file,content);
 const realFile=await fs.realpath(file);let reads=0;
 const saved=[],files={summaries:()=>[],upload:(_id,_name,base64)=>{saved.push(Buffer.from(base64,'base64'));return {id:'fixture'};},write:()=>{},parse:()=>({done:Promise.resolve(),kill(){}})};
 const folders=new WorkspaceFolders(path.join(root,'data'),files);
 t.after(async()=>{folders.close();await Promise.allSettled([...folders.runs].map(r=>r.done));await fs.rm(root,{recursive:true,force:true});});
 const {workspace}=await folders.connect(null,source);
 const open=fs.open.bind(fs);
 t.mock.method(fs,'open',async(...args)=>{
  const handle=await open(...args);if(args[0]!==realFile)return handle;
  let first=true;
  return {stat:()=>handle.stat(),close:()=>handle.close(),read:async(buffer,offset,length,position)=>{
   reads++;const result=await handle.read(buffer,offset,Math.min(length,7),position);
   if(change&&first){first=false;await fs.appendFile(file,'changed');}
   return result;
  }};
 });
 const {results}=await folders.import(workspace.id,['lesson.md']);
 assert.ok(reads>1,'fixture must exercise multiple partial reads');
 if(change){assert.match(results[0].error,/发生变化/);assert.equal(saved.length,0);}
 else{assert.equal(results[0].error,undefined);assert.deepEqual(saved,[content]);assert.deepEqual(await fs.readFile(file),content);}
});

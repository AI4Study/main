import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {replaceBundle,macArtifactName} from '../scripts/lib/mac-install.mjs';

test('Mac build and update resolve the configured public beta artifact names',async()=>{
  const pkg=JSON.parse(await fs.readFile(new URL('../package.json',import.meta.url),'utf8'));
  for(const arch of ['arm64','x64'])for(const extension of ['zip','dmg']){
    assert.equal(macArtifactName(pkg,arch,extension),`Yiwen-Shengzhi-${pkg.version}-public-beta-mac-${arch}.${extension}`);
  }
});
async function fixture(t){
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'yiwen-install-test-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const staged=path.join(root,'staged.app'),destination=path.join(root,'Applications','一问生枝.app'),legacy=path.join(root,'Applications','多元认知学习.app'),trash=path.join(root,'Trash'),data=path.join(root,'CognitiveStudio');
  for(const dir of [staged,destination,legacy,data])await fs.mkdir(dir,{recursive:true});
  await fs.writeFile(path.join(staged,'version'),'new');await fs.writeFile(path.join(destination,'version'),'previous');await fs.writeFile(path.join(legacy,'version'),'legacy');await fs.writeFile(path.join(data,'record'),'keep-user-data');
  return {root,staged,destination,legacy,trash,data,oldApps:[destination,legacy]};
}
test('Mac replacement leaves one current app and recoverable old bundles without touching data',async t=>{
  const f=await fixture(t);const verify=async bundle=>assert.equal(await fs.readFile(path.join(bundle,'version'),'utf8'),'new');
  const moved=await replaceBundle({...f,verify});
  assert.equal(moved.length,2);assert.equal(await fs.readFile(path.join(f.destination,'version'),'utf8'),'new');await assert.rejects(fs.access(f.legacy));
  assert.deepEqual((await Promise.all(moved.map(x=>fs.readFile(path.join(x.backup,'version'),'utf8')))).sort(),['legacy','previous']);
  assert.equal(await fs.readFile(path.join(f.data,'record'),'utf8'),'keep-user-data');
});
test('Mac replacement verifies before removing old apps and rolls back a failed installed verification',async t=>{
  const f=await fixture(t);
  await assert.rejects(replaceBundle({...f,verify:async()=>{throw Error('invalid source');}}),/invalid source/);
  assert.equal(await fs.readFile(path.join(f.legacy,'version'),'utf8'),'legacy');
  await assert.rejects(replaceBundle({...f,verify:async bundle=>{if(bundle===f.destination)throw Error('installed verification failed');}}),/installed verification/);
  assert.equal(await fs.readFile(path.join(f.destination,'version'),'utf8'),'previous');assert.equal(await fs.readFile(path.join(f.legacy,'version'),'utf8'),'legacy');
  assert.equal(await fs.readFile(path.join(f.staged,'version'),'utf8'),'new');
  assert.equal(await fs.readFile(path.join(f.data,'record'),'utf8'),'keep-user-data');
});

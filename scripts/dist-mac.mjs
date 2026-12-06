import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {createRequire} from 'node:module';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {macArtifactName} from './lib/mac-install.mjs';

if(process.platform!=='darwin')throw new Error('Build the Mac installer on macOS.');
const root=fileURLToPath(new URL('../',import.meta.url));
const pkg=JSON.parse(await fs.readFile(new URL('../package.json',import.meta.url),'utf8'));
const require=createRequire(import.meta.url);
async function run(command,args){
  await new Promise((resolve,reject)=>{
    const child=spawn(command,args,{cwd:root,stdio:'inherit'});
    child.once('error',reject);
    child.once('exit',code=>code===0?resolve():reject(new Error(`${command} exited with ${code}`)));
  });
}
const args=process.argv.slice(2);
const arch=args.includes('--arm64')?'arm64':args.includes('--x64')?'x64':process.arch;
if(!['arm64','x64'].includes(arch))throw new Error('Supported Mac architectures: arm64, x64');
const buildRoot=await fs.mkdtemp(path.join(os.tmpdir(),'cognitive-mac-build-'));
await run(process.execPath,[require.resolve('electron-builder/out/cli/cli.js'),'--dir','--mac','--publish','never',...args,'-c.directories.output='+buildRoot]);
const output=path.resolve(root,pkg.build.directories.output);
await fs.mkdir(output,{recursive:true});
const app=path.join(buildRoot,arch==='arm64'?'mac-arm64':'mac',pkg.build.productName+'.app');
await run('/usr/bin/codesign',['--verify','--deep','--strict',app]);
const stem=macArtifactName(pkg,arch,'zip').slice(0,-4);
const staging=await fs.mkdtemp(path.join(os.tmpdir(),'cognitive-dmg-'));
try{
  await run('/usr/bin/ditto',[app,path.join(staging,path.basename(app))]);
  await fs.symlink('/Applications',path.join(staging,'Applications'));
  await run('/usr/bin/hdiutil',['create','-volname',pkg.build.productName+' '+pkg.version,'-srcfolder',staging,'-format','UDZO','-ov',path.join(output,stem+'.dmg')]);
}finally{
  await fs.rm(staging,{recursive:true,force:true});
}
await run('/usr/bin/ditto',['-c','-k','--sequesterRsrc','--keepParent',app,path.join(output,stem+'.zip')]);
await fs.rm(buildRoot,{recursive:true,force:true});
console.log('Mac DMG and ZIP ready: '+stem);

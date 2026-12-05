import {spawn} from 'node:child_process';
import {copyFile,mkdir,mkdtemp,readdir,readFile,rm} from 'node:fs/promises';
import {createRequire} from 'node:module';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';

const require=createRequire(import.meta.url);
const root=fileURLToPath(new URL('../',import.meta.url));
const pkg=JSON.parse(await readFile(new URL('../package.json',import.meta.url),'utf8'));
const output=path.resolve(root,pkg.build.directories.output);
// An ASCII staging directory avoids NSIS failing to rewrite the installer
// when the checkout's name contains non-ASCII characters.
const temporary=path.resolve(os.tmpdir());
const staging=await mkdtemp(path.join(temporary,'yiwen-win-build-'));
if(path.dirname(staging)!==temporary)throw Error('Unexpected Windows build staging path');
const cli=require.resolve('electron-builder/cli.js');
const unpacked=path.join(staging,'win-unpacked');
const architecture=['--x64','--publish','never','-c.directories.output='+staging];

function run(file,args,environment=process.env){
  return new Promise((resolve,reject)=>{
    const child=spawn(file,args,{cwd:root,env:environment,stdio:'inherit',windowsHide:true});
    child.once('error',reject);
    child.once('exit',(code,signal)=>code===0?resolve():reject(Error('Windows packaging failed: '+(code??signal))));
  });
}

try{
  await run(process.execPath,[cli,'--win','--dir',...architecture]);
  if(process.platform==='win32'){
    const executable=path.join(unpacked,pkg.build.win.executableName??pkg.build.productName)+'.exe';
    const entry=pathToFileURL(path.join(unpacked,'resources','app.asar','src','engine','serve.mjs')).href;
    await run(executable,['--input-type=module','-e','await import(process.argv[1]);',entry],{
      ...process.env,ELECTRON_RUN_AS_NODE:'1',
    });
  }
  await run(process.execPath,[cli,'--win','nsis','portable','--prepackaged',unpacked,...architecture]);
  const artifacts=(await readdir(staging)).filter(name=>/\.exe(?:\.blockmap)?$/.test(name));
  await mkdir(output,{recursive:true});
  await Promise.all(artifacts.map(name=>copyFile(path.join(staging,name),path.join(output,name))));
}finally{
  await rm(staging,{recursive:true,force:true,maxRetries:4,retryDelay:200});
}

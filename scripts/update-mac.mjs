import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
if(process.platform!=='darwin')throw Error('请在Mac上更新。');
const args=process.argv.slice(2);
const run=(script,argv)=>new Promise((resolve,reject)=>{
  const child=spawn(process.execPath,[fileURLToPath(new URL(script,import.meta.url)),...argv],{cwd:root,stdio:'inherit'});
  child.once('error',reject);child.once('exit',code=>code===0?resolve():reject(Error('更新未完成，退出码 '+code)));
});
await run('./dist-mac.mjs',args);
await run('./install-mac.mjs',args.filter(x=>['--arm64','--x64'].includes(x)));

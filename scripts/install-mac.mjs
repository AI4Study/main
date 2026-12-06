import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
import {replaceBundle,macArtifactName} from './lib/mac-install.mjs';

if(process.platform!=='darwin')throw Error('请在Mac上安装。');
const exec=promisify(execFile),root=fileURLToPath(new URL('../',import.meta.url));
const pkg=JSON.parse(await fs.readFile(path.join(root,'package.json'),'utf8'));
const arch=process.argv.includes('--x64')?'x64':process.argv.includes('--arm64')?'arm64':process.arch;
if(!['arm64','x64'].includes(arch))throw Error('不支持的Mac架构');
const archive=path.join(root,'release',macArtifactName(pkg,arch,'zip'));
const applications='/Applications',destination=path.join(applications,pkg.build.productName+'.app');
const exists=async p=>fs.access(p).then(()=>true,()=>false);
const plist=async(bundle,key)=>(await exec('/usr/bin/plutil',['-extract',key,'raw','-o','-',path.join(bundle,'Contents','Info.plist')])).stdout.trim();
const identity=async bundle=>{if(await plist(bundle,'CFBundleIdentifier')!==pkg.build.appId)throw Error('应用身份不匹配：'+bundle);};
async function verify(bundle){
  await identity(bundle);
  if(await plist(bundle,'CFBundleShortVersionString')!==pkg.version)throw Error('安装包版本不匹配');
  await exec('/usr/bin/codesign',['--verify','--deep','--strict',bundle]);
}
async function processes(){
  const {stdout}=await exec('/bin/ps',['-axo','pid=,comm=']);
  const found=[];
  for(const line of stdout.split('\n')){
    const m=line.trim().match(/^(\d+)\s+(.+\.app)\/Contents\/MacOS\/[^/]+$/);if(!m||![pkg.build.productName+'.app','多元认知学习.app'].includes(path.basename(m[2])))continue;
    try{if(await plist(m[2],'CFBundleIdentifier')===pkg.build.appId)found.push({pid:Number(m[1]),bundle:m[2]});}catch{}
  }
  return found;
}
const pause=ms=>new Promise(r=>setTimeout(r,ms));
await fs.access(archive);
const unpacked=await fs.mkdtemp(path.join(os.tmpdir(),'yiwenshengzhi-install-'));
let staging;
try {
  await exec('/usr/bin/ditto',['-x','-k',archive,unpacked]);
  const source=path.join(unpacked,pkg.build.productName+'.app');await verify(source);
  const oldApps=[];
  for(const candidate of [destination,path.join(applications,'多元认知学习.app')]){
    if(!await exists(candidate))continue;
    try{await identity(candidate);oldApps.push(candidate);}catch(e){if(candidate===destination)throw e;}
  }
  const running=await processes();
  for(const {pid} of running)try{process.kill(pid,'SIGTERM');}catch(e){if(e.code!=='ESRCH')throw e;}
  const deadline=Date.now()+15000;
  while((await processes()).length){if(Date.now()>deadline)throw Error('旧版仍在运行；请从App菜单退出后重新执行安装。未替换任何旧App。');await pause(250);}
  staging=await fs.mkdtemp(path.join(applications,'.yiwenshengzhi-update-'));
  const staged=path.join(staging,pkg.build.productName+'.app');
  await exec('/usr/bin/ditto',[source,staged]);
  const removed=await replaceBundle({staged,destination,oldApps,trash:path.join(os.homedir(),'.Trash'),verify});
  await exec('/usr/bin/open',['-n',destination]);
  const launchDeadline=Date.now()+20000;
  while(!(await processes()).some(p=>p.bundle===destination)){
    if(Date.now()>launchDeadline)throw Error('新版已安装，但未检测到启动，请打开 '+destination);await pause(250);
  }
  console.log(`已安装并打开：${destination}（${pkg.version}）`);
  console.log(`旧App已移入废纸篓：${removed.length} 个；学习记录和模型设置保留。`);
}finally{
  if(staging)await fs.rm(staging,{recursive:true,force:true});
  await fs.rm(unpacked,{recursive:true,force:true});
}

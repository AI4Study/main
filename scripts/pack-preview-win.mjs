import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdir,readFile,readdir,writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const require=createRequire(import.meta.url);
const {Arch,Platform,build}=require('electron-builder');
const {extractFile,listPackage}=require('@electron/asar');
const root=fileURLToPath(new URL('../',import.meta.url));
const packagedPaths=['assets','electron','src','LICENSE','THIRD_PARTY_NOTICES.md'];

async function filesIn(directory){
  const entries=await readdir(path.join(root,directory),{withFileTypes:true});
  const files=[];
  for(const entry of entries){
    const relative=path.posix.join(directory,entry.name);
    if(entry.isDirectory())files.push(...await filesIn(relative));
    else if(entry.isFile())files.push(relative);
    else throw Error('预览包源目录中有非常规文件 '+relative);
  }
  return files;
}

const sha256=bytes=>createHash('sha256').update(bytes).digest('hex');

if(process.platform!=='win32'||process.arch!=='x64')throw Error('请在 Windows x64 运行预览打包');
const packageFile=await readFile(path.join(root,'package.json'));
const pkg=JSON.parse(packageFile);
const electronDist=path.join(root,'node_modules','electron','dist');
const electronVersion=(await readFile(path.join(electronDist,'version'),'utf8')).trim();
if(electronVersion!==pkg.devDependencies.electron)throw Error('本地 Electron 版本与项目要求不一致');

const paths=[...packagedPaths.slice(3),...(await Promise.all(packagedPaths.slice(0,3).map(filesIn))).flat()].sort();
const hashes=new Map(await Promise.all(paths.map(async relative=>[relative,sha256(await readFile(path.join(root,relative)))])));
const sourceDigest=sha256(JSON.stringify([...hashes,['package.json',sha256(packageFile)]]));
const baseCommit=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8',windowsHide:true}).trim();
const buildId=baseCommit.slice(0,7)+'-'+sourceDigest.slice(0,8);
const timestamp=new Date().toISOString().replace(/[-:.TZ]/g,'');
const version=pkg.version.split('-')[0]+'-preview.'+timestamp;
const release=path.join(root,pkg.build.directories.output);
const output=path.join(release,'preview-'+timestamp+'-'+buildId);
const executableBase='Yiwen-Shengzhi-Preview';
const executableName=executableBase+'.exe';

await mkdir(release,{recursive:true});
await mkdir(output);
console.log('预览目录 '+output);
await build({
  projectDir:root,
  targets:Platform.WINDOWS.createTarget('dir',Arch.x64),
  publish:'never',
  config:{
    directories:{output},
    appId:pkg.build.appId+'.preview',
    electronDist,
    npmRebuild:false,
    win:{executableName:executableBase,signExecutable:false},
    extraMetadata:{version,previewBuild:buildId,previewBaseCommit:baseCommit},
  },
});

const archive=path.join(output,'win-unpacked','resources','app.asar');
const executable=path.join(output,'win-unpacked',executableName);
const executableHash=sha256(await readFile(executable));
const metadata=JSON.parse(extractFile(archive,'package.json'));
if(metadata.previewBuild!==buildId||metadata.previewBaseCommit!==baseCommit||metadata.version!==version)throw Error('预览标识与包内配置不一致');
const included=new Set(listPackage(archive).map(relative=>relative.replaceAll('\\','/').replace(/^\//,'')));
for(const [relative,expected] of hashes){
  if(!included.has(relative)||sha256(extractFile(archive,relative.split('/').join(path.sep)))!==expected){
    throw Error('文件缺失或与工作区不一致 '+relative);
  }
}
const archiveHash=sha256(await readFile(archive));
const report={buildId,baseCommit,version,electronVersion,sourceDigest,verifiedFiles:hashes.size,archiveHash,executableHash,
  executableRelative:path.relative(output,executable),profile:'preview-data'};
const launcher='@echo off\r\nsetlocal\r\nset "ELECTRON_RUN_AS_NODE="\r\nset "VIBE_STUDIO_DATA="\r\nstart "" "%~dp0win-unpacked\\Yiwen-Shengzhi-Preview.exe"\r\n';
await writeFile(path.join(output,'Start-Preview.cmd'),launcher,{flag:'wx'});
await writeFile(path.join(output,'Build.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify({output,executable,launcher:path.join(output,'Start-Preview.cmd'),...report}));

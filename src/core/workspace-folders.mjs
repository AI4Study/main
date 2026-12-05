import fs from 'node:fs/promises';
import path from 'node:path';
import {constants} from 'node:fs';
import {randomUUID,createHash} from 'node:crypto';
import {WorkspaceStore} from './workspaces.mjs';
import {writeJsonAtomic} from './json-storage.mjs';
import {EXTENSIONS,MAX_UPLOAD} from './file-parser.mjs';

const ignored=new Set(['node_modules','dist','build','release','vendor']);
const parts=value=>{
 if(typeof value!=='string'||value.length>2000||value.includes('\\')||value.includes(':')||value.includes('\0'))throw Error('文件相对路径无效');
 if(!value)return [];
 const items=value.split('/');if(items.some(p=>!p||p==='.'||p==='..'||p.startsWith('.')||ignored.has(p)))throw Error('请选择目录内的普通文件或文件夹');return items;
};
const allowed=name=>EXTENSIONS.includes(path.extname(name).slice(1).toLowerCase());
// Only Electron's native directory picker can create a folder connection. The
// HTTP API cannot set arbitrary paths. Source files are never modified.
export class WorkspaceFolders {
 constructor(root,files){this.root=root;this.files=files;this.workspaces=new WorkspaceStore(root);this.file=path.join(root,'_workspaces','local-folders.json');this.runs=new Set();this.pending=Promise.resolve();this.closed=false;}
 async read(){try{const data=JSON.parse(await fs.readFile(this.file,'utf8'));if(data.schema!==1||!data.folders||Array.isArray(data.folders))throw Error('invalid');return data.folders;}catch(error){if(error.code==='ENOENT')return {};throw Error('本地文件夹连接无法读取，请保留文件并检查备份');}}
 locked(action){const result=this.pending.then(()=>{if(this.closed)throw Error('应用正在退出');return action();});this.pending=result.catch(()=>{});return result;}
 connect(id,selected){return this.locked(()=>this.connectSelected(id,selected));}
 async connectSelected(id,selected){
  const real=await fs.realpath(selected);if(!(await fs.stat(real)).isDirectory())throw Error('请选择文件夹');
  let workspace=id?this.workspaces.get(id):null;if(workspace?.archived)throw Error('请先取消项目归档');
  const folders=await this.read();
  if(!workspace)workspace=this.workspaces.create({title:(path.basename(real)||'本地项目').slice(0,80)});
  const old=folders[workspace.id];folders[workspace.id]=old?.path===real?old:{id:randomUUID(),path:real,name:path.basename(real)||real,linkedAt:new Date().toISOString()};
  writeJsonAtomic(this.file,{schema:1,folders});return {workspace,folder:folders[workspace.id]};
 }
 async connection(id){this.workspaces.get(id);return (await this.read())[id]||null;}
 async resolve(id,relative=''){
  const folder=await this.connection(id);if(!folder)throw Error('项目尚未连接本地文件夹');
  let base;try{base=await fs.realpath(folder.path);}catch{throw Error('原文件夹已移动或无法访问，请重新选择文件夹');}
  if(base!==folder.path)throw Error('原文件夹路径已改变，请重新选择');
  let file=base;for(const item of parts(relative)){file=path.join(file,item);if((await fs.lstat(file)).isSymbolicLink())throw Error('不读取符号链接，请选择普通文件');}
  const real=await fs.realpath(file),within=path.relative(base,real);if(within==='..'||within.startsWith('..'+path.sep)||path.isAbsolute(within))throw Error('文件不在项目目录内');
  return {file,folder};
 }
 async list(id,relative=''){
  const folder=await this.connection(id);if(!folder)return {folder:null,entries:[],relative:''};
  const {file}=await this.resolve(id,relative);if(!(await fs.stat(file)).isDirectory())throw Error('请选择文件夹');
  const dir=await fs.opendir(file),entries=[];let truncated=false;
  for await(const entry of dir){
   if(entry.name.startsWith('.')||ignored.has(entry.name)||entry.isSymbolicLink()||(!entry.isDirectory()&&!entry.isFile()))continue;
   if(entries.length>=500){truncated=true;break;}
   let bytes=0;if(entry.isFile())bytes=(await fs.stat(path.join(file,entry.name))).size;
   entries.push({name:entry.name,path:[relative,entry.name].filter(Boolean).join('/'),kind:entry.isDirectory()?'directory':'file',bytes,supported:entry.isDirectory()||allowed(entry.name),...(bytes>MAX_UPLOAD?{reason:'超过25MB'}:{})});
  }
  entries.sort((a,b)=>(a.kind===b.kind?0:a.kind==='directory'?-1:1)||a.name.localeCompare(b.name,'zh-CN',{numeric:true}));return {folder,entries,relative,truncated};
 }
 import(id,paths){return this.locked(()=>this.importSelected(id,paths));}
 async importSelected(id,paths){
  const w=this.workspaces.get(id);if(w.archived)throw Error('请先取消项目归档');
  if(!Array.isArray(paths)||!paths.length||paths.length>50||new Set(paths).size!==paths.length)throw Error('每次请选择1–50个不同文件');
  const result=[];
  for(const relative of paths){
   try{
    if(this.closed)throw Error('应用正在退出');
    const {file,folder}=await this.resolve(id,relative);if(!allowed(file))throw Error('此格式不能解析为学习资料');
    const handle=await fs.open(file,constants.O_RDONLY|(process.platform==='win32'?0:constants.O_NOFOLLOW));let data;
    try{const stat=await handle.stat();if(!stat.isFile())throw Error('请选择普通文件');if(stat.size>MAX_UPLOAD)throw Error('文件超过25MB');const chunks=[];let total=0;while(total<=MAX_UPLOAD){const chunk=Buffer.alloc(Math.min(65536,MAX_UPLOAD+1-total)),{bytesRead}=await handle.read(chunk,0,chunk.length,null);if(!bytesRead)break;chunks.push(chunk.subarray(0,bytesRead));total+=bytesRead;}if(total>MAX_UPLOAD)throw Error('文件超过25MB');data=Buffer.concat(chunks,total);}finally{await handle.close();}
    const sha256=createHash('sha256').update(data).digest('hex'),existing=this.files.summaries(id).find(f=>f.localSource?.folderId===folder.id&&f.localSource.relative===relative&&f.sha256===sha256&&['ready','parsing','queued'].includes(f.status));
    if(existing){result.push({path:relative,id:existing.id,reused:true});continue;}
    if(this.closed)throw Error('应用正在退出');
    const record=this.files.upload(id,path.basename(file),data.toString('base64'),relative);this.files.write(id,record.id,{...record,autoSelect:false,localSource:{folderId:folder.id,relative,importedAt:new Date().toISOString()}});
    const run=this.files.parse(id,record.id,{});this.runs.add(run);run.done.catch(()=>{}).finally(()=>this.runs.delete(run));result.push({path:relative,id:record.id});
   }catch(error){result.push({path:typeof relative==='string'?relative:'',error:error.message});}
  }
  return {results:result};
 }
 disconnect(id){return this.locked(()=>this.disconnectSelected(id));}
 async disconnectSelected(id){this.workspaces.get(id);const folders=await this.read();delete folders[id];writeJsonAtomic(this.file,{schema:1,folders});return {ok:true};}
 close(){this.closed=true;for(const run of this.runs)run.kill();}
}

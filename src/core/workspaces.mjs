import fs from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {writeJsonAtomic} from './json-storage.mjs';
import {isTemporaryChat} from './temporary-session.mjs';
const ID=/^[A-Za-z0-9_-]{1,80}$/,SLUG=/^[a-z0-9][a-z0-9-]*$/;
export const isWorkspaceId=value=>/^ws-[0-9a-f-]{36}$/.test(value||'');
const fail=(message,status=400)=>Object.assign(Error(message),{status});
const read=file=>{try{return JSON.parse(fs.readFileSync(file,'utf8'));}catch(e){if(e.code==='ENOENT')return null;throw e;}};
const refKey=ref=>ref.kind+':'+ref.id;
const validRef=ref=>ref&&(ref.kind==='learning'?SLUG:ID).test(ref.id||'')&&['learning','discussion'].includes(ref.kind)&&!isTemporaryChat(ref.id);
export function workspaceFilesRoot(root,id){
 if(!isWorkspaceId(id))throw fail('项目编号无效');
 const records=read(path.join(root,'_workspaces','index.json'))?.workspaces||[];
 if(!records.some(w=>w.id===id))throw fail('学习项目已不存在',404);
 return path.join(root,'_workspaces','files',id);
}
export class WorkspaceStore {
 constructor(root){this.root=root;this.file=path.join(root,'_workspaces','index.json');}
 read(){const data=read(this.file);if(data&&(!Array.isArray(data.workspaces)||data.schema!==1))throw fail('项目列表无法读取，请保留数据并检查备份',500);return data?.workspaces||[];}
 write(items){writeJsonAtomic(this.file,{schema:1,workspaces:items});}
 get(id,{removed=false}={}){if(!isWorkspaceId(id))throw fail('项目编号无效');const w=this.read().find(w=>w.id===id&&(removed||!w.removedAt));if(!w)throw fail('学习项目已不存在',404);return w;}
 list({q='',view='active'}={}){const query=String(q).trim().toLocaleLowerCase().slice(0,200);return this.read().filter(w=>view==='removed'?!!w.removedAt:!w.removedAt&&(view==='all'||(view==='archived'?!!w.archived:!w.archived))).filter(w=>!query||[w.title,w.description].join(' ').toLocaleLowerCase().includes(query)).sort((a,b)=>(a.order||0)-(b.order||0)||a.id.localeCompare(b.id)).map(w=>{const records=this.records(w);return {...w,count:records.length,records:records.slice(0,5)};});}
 create(input){
  const title=String(input?.title||'').trim(),member=input?.member;
  if(!title||title.length>80)throw fail('项目名称需为 1–80 字');
  if(member!==undefined&&!this.resolve(member))throw fail('请选择已保存的普通对话，临时对话不能归入项目');
  const items=this.read(),at=new Date().toISOString();
  const workspace={
   id:'ws-'+randomUUID(),title,description:String(input.description||'').trim().slice(0,2000),
   members:member?[{kind:member.kind,id:member.id}]:[],createdAt:at,updatedAt:at,
   order:Math.max(Date.now(),...items.map(item=>(item.order||0)+1)),
  };
  if(member)for(const item of items)item.members=item.members.filter(ref=>refKey(ref)!==refKey(member));
  items.push(workspace);
  this.write(items);
  return workspace;
 }
 update(id,input){const items=this.read(),w=items.find(w=>w.id===id&&!w.removedAt);if(!w)throw fail('学习项目已不存在',404);
  if(Object.hasOwn(input,'title')){const title=String(input.title||'').trim();if(!title||title.length>80)throw fail('项目名称需为 1–80 字');w.title=title;}
  if(Object.hasOwn(input,'description'))w.description=String(input.description||'').trim().slice(0,2000);
  if(Object.hasOwn(input,'archived')){if(typeof input.archived!=='boolean')throw fail('归档状态无效');w.archived=input.archived;}
  w.updatedAt=new Date().toISOString();this.write(items);return w;
 }
 remove(id){const items=this.read(),w=items.find(w=>w.id===id&&!w.removedAt);if(!w)throw fail('学习项目已不存在',404);w.removedAt=new Date().toISOString();this.write(items);return {ok:true};}
 restore(id){const items=this.read(),w=items.find(w=>w.id===id);if(!w)throw fail('学习项目已不存在',404);delete w.removedAt;w.archived=false;this.write(items);return w;}
 reorder(ids){if(!Array.isArray(ids)||new Set(ids).size!==ids.length)throw fail('项目顺序无效');const items=this.read();if(ids.some(id=>!items.some(w=>w.id===id&&!w.removedAt)))throw fail('项目顺序包含不存在的项目');const rest=items.filter(w=>!ids.includes(w.id)).sort((a,b)=>a.order-b.order);[...ids.map(id=>items.find(w=>w.id===id)),...rest].forEach((w,index)=>w.order=index);this.write(items);return {ok:true};}
 membership(ref){if(!validRef(ref))return null;return this.read().find(w=>!w.removedAt&&w.members.some(m=>refKey(m)===refKey(ref)))||null;}
 resolve(ref){
  if(!validRef(ref))return null;
  const file=ref.kind==='learning'?path.join(this.root,ref.id,'topic.json'):path.join(this.root,'discussions',ref.id+'.json');const record=read(file);if(!record||record.temporary)return null;
  let at=record.updatedAt||record.createdAt||'';
  if(ref.kind==='learning')try{const last=fs.statSync(path.join(this.root,ref.id,'data','qa')).mtime.toISOString();if(last>at)at=last;}catch{}
  return {...ref,title:record.title||record.question||'未命名对话',mode:ref.kind==='learning'?'learning':record.mode||'cross',at,url:ref.kind==='learning'?'/'+ref.id+'/':'/discuss/'+ref.id+'/',status:record.status||'completed'};
 }
 records(workspace){return workspace.members.map(ref=>this.resolve(ref)).filter(Boolean).sort((a,b)=>b.at.localeCompare(a.at)||a.id.localeCompare(b.id));}
 move(id,ref){if(!validRef(ref)||!this.resolve(ref))throw fail('请选择已保存的普通对话，临时对话不能归入项目');const items=this.read(),target=items.find(w=>w.id===id&&!w.removedAt);if(!target)throw fail('学习项目已不存在',404);if(target.archived)throw fail('请先取消项目归档再添加对话',409);for(const w of items)w.members=w.members.filter(m=>refKey(m)!==refKey(ref));target.members.push({kind:ref.kind,id:ref.id});target.updatedAt=new Date().toISOString();this.write(items);return target;}
 detach(id,ref){if(!validRef(ref))throw fail('对话编号无效');const items=this.read(),w=items.find(w=>w.id===id&&!w.removedAt);if(!w)throw fail('学习项目已不存在',404);w.members=w.members.filter(m=>refKey(m)!==refKey(ref));this.write(items);return {ok:true};}
}

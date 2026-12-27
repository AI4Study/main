import fs from 'node:fs/promises';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
const allowed = new Set(['topic.json','data','files','materials','media','source','discussions','reading-state.json','迁移说明.txt']);
async function ordinaryEntry(file) {
  const stat=await fs.lstat(file);
  if(stat.isSymbolicLink())throw new Error('导入不接受符号链接，请先把内容复制成普通文件');
  return stat;
}
export async function importProject(source, root) {
  const topicFile=path.join(source,'topic.json');
  if(!(await ordinaryEntry(source)).isDirectory()||!(await ordinaryEntry(topicFile)).isFile()){
    throw new Error('请选择包含 topic.json 的学习项目文件夹');
  }
  const topic = JSON.parse(await fs.readFile(topicFile,'utf8'));
  if (!topic || typeof topic.title !== 'string') throw new Error('请选择包含 topic.json 的学习项目文件夹');
  const previousSlug=topic.slug;
  if (topic.course?.video) delete topic.course.video;
  const slug = 'import-' + Date.now().toString(36) + '-' + randomBytes(3).toString('hex');
  const dest = path.join(root,slug);
  await fs.mkdir(dest,{recursive:true});
  let size=0;
  const createdDiscussions=[];
  async function copy(from,to) {
    const st=await ordinaryEntry(from);
    if(st.isDirectory()) {
      await fs.mkdir(to,{recursive:true});
      for(const name of await fs.readdir(from)) await copy(path.join(from,name),path.join(to,name));
    } else if(st.isFile()) {
      size+=st.size;
      if(size>200e6) throw new Error('项目超过200MB，请先移除大型材料或视频');
      await fs.copyFile(from,to);
    }
  }
  try {
    for(const name of await fs.readdir(source)) if(allowed.has(name)&&name!=='topic.json') await copy(path.join(source,name),path.join(dest,name));
    topic.slug=slug;
    await fs.writeFile(path.join(dest,'topic.json'),JSON.stringify(topic,null,2));
    const mapping=new Map(), discussions=[];
    const local=path.join(dest,'discussions');
    const names=await fs.readdir(local).catch(()=>[]);
    for(const name of names) {
      if(!/^[A-Za-z0-9_-]{1,80}\.json$/.test(name))continue;
      const item=JSON.parse(await fs.readFile(path.join(local,name),'utf8'));
      if(typeof item.question!=='string'||!Array.isArray(item.statements))throw new Error('项目中的讨论记录格式无效');
      const id='d'+randomBytes(12).toString('hex');mapping.set(name.slice(0,-5),id);
      item.id=id;
      for(const src of Array.isArray(item.sources)?item.sources:[])if(src.scope===previousSlug)src.scope=slug;
      if(item.origin?.slug===previousSlug)item.origin.slug=slug;
      if(item.accepted?.slug===previousSlug)item.accepted.slug=slug;
      item.integrations=(Array.isArray(item.integrations)?item.integrations:[]).filter(x=>x.slug===previousSlug).map(x=>({...x,slug,key:[slug,x.kind,x.role||'',x.kind==='summary'?x.thread||'':''].join('|')}));
      discussions.push({id,item});
    }
    const qaDir=path.join(dest,'data','qa');
    for(const name of await fs.readdir(qaDir).catch(()=>[])) {
      if(!/^[A-Za-z0-9_-]{1,80}\.json$/.test(name))continue;
      const file=path.join(qaDir,name),qa=JSON.parse(await fs.readFile(file,'utf8'));
      for(const src of Array.isArray(qa.sources)?qa.sources:[])if(src.scope===previousSlug)src.scope=slug;
      if(mapping.has(qa.origin?.discussionId))qa.origin.discussionId=mapping.get(qa.origin.discussionId);
      if(qa.origin?.project)qa.origin.project=slug;
      await fs.writeFile(file,JSON.stringify(qa,null,2));
    }
    if(discussions.length) {
      await fs.mkdir(path.join(root,'discussions'),{recursive:true});
      await fs.rm(local,{recursive:true,force:true});await fs.mkdir(local);
      for(const {id,item} of discussions){const file=path.join(root,'discussions',id+'.json');createdDiscussions.push(file);const text=JSON.stringify(item,null,2);await fs.writeFile(file,text);await fs.writeFile(path.join(local,id+'.json'),text);}
    }
    return {slug,title:topic.title};
  } catch(e) {
    await fs.rm(dest,{recursive:true,force:true});
    for(const file of createdDiscussions)await fs.rm(file,{force:true});
    throw e;
  }
}

import fs from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {DISCIPLINE_PROMPTS} from './disciplines.mjs';
import {writeJsonAtomic} from './json-storage.mjs';
export const PROMPTS=[
 {id:'numerical-audit',name:'数值审计规则',description:'独立提取待核算式，由本机计算器复算；未核实不标为通过'},
 {id:'response-presentation',name:'正文表达与公式排版',description:'共用的正文、论证和公式规则，在各模式可读正文中生效，保留调用方的输出协议'},
 {id:'learning-summary',name:'学习与摘要规则',description:'延伸与分枝共用的学习、讨论、主持和摘要规则。生成前先由模型按章节目录筛选相关章节并固定本轮要求，再据此输出；请保留「## 章节」标题和标题后的「> 」要点行'},
 {id:'answer-spec',name:'普通图解讲解与复述',description:'未开启循序渐进模式的图解和复述输出约定；教学节奏与知识联系见“学习与摘要规则”'},
 {id:'topic-spec',name:'学习主题开题',description:'标题、底稿与起步问题'},
 {id:'page-spec',name:'离线学习页生成',description:'独立文件工厂的输出约定'},
 {id:'medical-safety',name:'医科安全规则',description:'医科防御规则：每次发言先声明 AI 生成内容不完全可信，再筛选细分学科，给参考式建议。内置安全规则可查看。',readOnly:true},
 ...DISCIPLINE_PROMPTS.map(({id,name,description,category})=>({id,name,description,category})),
];
const parents = new Map(DISCIPLINE_PROMPTS.filter(entry=>entry.roles).map(entry=>[entry.id,entry]));
const userId = /^discipline-user-[0-9a-f-]{36}$/;
const searchable = text => String(text??'').normalize('NFKC').toLowerCase();
const label = name => name.replace(/^小学科 · /,'');
const validContent = content => typeof content==='string'&&!!content.trim()&&content.length<=40000;

function textField(value, field, max) {
  const text=typeof value==='string'?value.trim():'';
  if(!text||text.length>max||/[\p{Cc}\p{Zl}\p{Zp}]/u.test(text)){
    throw new Error(field+'须填写为 '+max+' 字以内的一行文字');
  }
  return text;
}
function namedIn(text, name) {
  return text.includes('《'+name+'》')||text.includes('「'+name+'」');
}
function publicDiscipline(entry) {
  const parent=parents.get(entry.disciplineId);
  return {...entry,category:parent.category,custom:true,created:true,
    description:'所属学科：'+label(parent.name)+'。适用主题：'+entry.topics.join('、')+'。'};
}

export class PromptStore {
  constructor(root) {
    this.dir=path.join(root,'prompt-overrides');
    this.userDir=path.join(this.dir,'custom-disciplines');
  }
  #userFile(id) {
    return path.join(this.userDir,id+'.json');
  }
  #readUser(id) {
    try {
      const value=JSON.parse(fs.readFileSync(this.#userFile(id),'utf8'));
      if(value?.id===id&&parents.has(value.disciplineId)&&typeof value.name==='string'&&value.name
        &&Array.isArray(value.topics)&&value.topics.every(topic=>typeof topic==='string'&&topic)&&validContent(value.content))return value;
    } catch(error) {
      if(error.code!=='ENOENT'&&!(error instanceof SyntaxError))throw error;
    }
    return null;
  }
  #userDocuments() {
    if(!fs.existsSync(this.userDir))return [];
    return fs.readdirSync(this.userDir,{withFileTypes:true})
      .filter(file=>file.isFile()&&file.name.endsWith('.json'))
      .map(file=>file.name.slice(0,-5)).filter(id=>userId.test(id))
      .map(id=>this.#readUser(id)).filter(Boolean);
  }
  read(id) {
    if(typeof id==='string'&&userId.test(id)){
      const entry=this.#readUser(id);
      if(!entry)throw new Error('找不到自建学科文档');
      return entry.content;
    }
    const entry=PROMPTS.find(item=>item.id===id);
    if(!entry)throw new Error('未知Prompt');
    const custom=path.join(this.dir,id+'.md');
    if(!entry.readOnly&&fs.existsSync(custom))return fs.readFileSync(custom,'utf8');
    return fs.readFileSync(new URL((id.endsWith('-spec')?'../engine/':'../prompts/')+id+'.md',import.meta.url),'utf8');
  }
  list() {
    const builtIns=PROMPTS.map(entry=>({...entry,content:this.read(entry.id),attachable:parents.has(entry.id),
      custom:!entry.readOnly&&fs.existsSync(path.join(this.dir,entry.id+'.md'))}));
    return [...builtIns,...this.#userDocuments().map(publicDiscipline)];
  }
  createDiscipline({name,disciplineId,topics,content}={}) {
    if(!parents.has(disciplineId))throw new Error('请选择一个所属学科');
    name=textField(name,'文档名称',60);
    const labels=[...new Set(textField(topics,'适用主题',120).split(/[、,，;；]/).map(topic=>topic.trim()).filter(Boolean))];
    if(!labels.length)throw new Error('请填写至少一个适用主题');
    if(!validContent(content))throw new Error('规则正文须填写为 40000 字以内的非空内容');
    const key=searchable(name);
    if(PROMPTS.some(entry=>searchable(label(entry.name))===key)||this.#userDocuments().some(entry=>searchable(entry.name)===key)){
      throw new Error('已存在同名规则，请换一个名称');
    }
    const entry={id:'discipline-user-'+randomUUID(),name,disciplineId,topics:labels,content};
    fs.mkdirSync(this.userDir,{recursive:true,mode:0o700});
    writeJsonAtomic(this.#userFile(entry.id),entry);
    return publicDiscipline(entry);
  }
  namedDisciplineParents(question) {
    const text=searchable(question);
    return [...new Set(this.#userDocuments().filter(entry=>namedIn(text,searchable(entry.name))).map(entry=>entry.disciplineId))];
  }
  disciplineRoutingHints(question) {
    const query=searchable(question);
    const hints=new Map();
    for(const entry of this.#userDocuments()){
      const topics=[entry.name,...entry.topics].filter(topic=>query.includes(searchable(topic)));
      if(!topics.length)continue;
      hints.set(entry.disciplineId,[...new Set([...(hints.get(entry.disciplineId)||[]),...topics])].slice(0,5));
    }
    return hints;
  }
  save(id,content) {
    if(typeof id==='string'&&userId.test(id)){
      const entry=this.#readUser(id);
      if(!entry)throw new Error('找不到自建学科文档');
      if(!validContent(content))throw new Error('规则正文须填写为 40000 字以内的非空内容');
      writeJsonAtomic(this.#userFile(id),{...entry,content});
      return this.list();
    }
    const entry=PROMPTS.find(item=>item.id===id);
    if(!entry)throw new Error('未知Prompt');
    if(entry.readOnly)throw new Error('该规则只能查看');
    if(content!==null&&!validContent(content))throw new Error('Prompt长度需为1至40000字符');
    fs.mkdirSync(this.dir,{recursive:true,mode:0o700});
    const file=path.join(this.dir,id+'.md');
    if(content===null){
      if(fs.existsSync(file))fs.unlinkSync(file);
    }else{
      fs.writeFileSync(file,content,{mode:0o600});
    }
    return this.list();
  }
}

import fs from 'node:fs';import path from 'node:path';
export const PROMPTS=[{id:'answer-spec',name:'Vibe Learning 图解讲解',description:'沿用新版原项目的完整图解和复述输出约定'},{id:'topic-spec',name:'学习主题开题',description:'标题、底稿与起步问题'},{id:'page-spec',name:'离线学习页生成',description:'独立文件工厂的输出约定'},{id:'role-guidance',name:'独立视角共同规则',description:'具体三组角色设定保留在 perspectives.mjs，本文件补充共同规则'},{id:'moderator-guidance',name:'主持人共同规则',description:'共识、分歧、来源追溯与诚实表述'}];
export class PromptStore{
 constructor(root){this.dir=path.join(root,'prompt-overrides');}
 read(id){if(!PROMPTS.some(p=>p.id===id))throw new Error('未知Prompt');const custom=path.join(this.dir,id+'.md');if(fs.existsSync(custom))return fs.readFileSync(custom,'utf8');return fs.readFileSync(new URL((id.endsWith('-spec')?'../engine/':'../prompts/')+id+'.md',import.meta.url),'utf8');}
 list(){return PROMPTS.map(p=>({...p,content:this.read(p.id),custom:fs.existsSync(path.join(this.dir,p.id+'.md'))}));}
 save(id,content){if(!PROMPTS.some(p=>p.id===id))throw new Error('未知Prompt');fs.mkdirSync(this.dir,{recursive:true,mode:0o700});const file=path.join(this.dir,id+'.md');if(content===null){if(fs.existsSync(file))fs.unlinkSync(file);}else{if(typeof content!=='string'||!content.trim()||content.length>40000)throw new Error('Prompt长度需为1至40000字符');fs.writeFileSync(file,content,{mode:0o600});}return this.list();}
}

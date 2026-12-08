import fs from 'node:fs';import path from 'node:path';
import {DISCIPLINE_PROMPTS} from './disciplines.mjs';
export const PROMPTS=[
 {id:'numerical-audit',name:'数值审计规则',description:'独立提取待核算式，由本机计算器复算；未核实不标为通过'},
 {id:'response-presentation',name:'正文与公式排版',description:'统一 Markdown 段落、独立公式与符号说明，保留调用方的输出协议'},
 {id:'guided-tutor',name:'循序渐进教学',description:'主线、学习分支与复述的教学规则；提示、重试、揭晓和换目标均在这里修改，输出协议由程序管理'},
 {id:'answer-spec',name:'普通图解讲解与复述',description:'未开启循序渐进模式的图解和复述输出约定；循序渐进模式请修改“循序渐进教学”'},
 {id:'topic-spec',name:'学习主题开题',description:'标题、底稿与起步问题'},
 {id:'page-spec',name:'离线学习页生成',description:'独立文件工厂的输出约定'},
 {id:'role-guidance',name:'讨论视角共同规则',description:'高低维与多视角逐轮回应；具体角色与可见范围由编排器提供'},
 {id:'cross-guidance',name:'文理交叉探讨指导原则',description:'文理交叉首答和追问使用的内置文档。按问题决定是否引入其他学科，以及怎样自然组织回答。'},
 {id:'moderator-guidance',name:'主持人共同规则',description:'共识、分歧、来源追溯与诚实表述'},
 {id:'summary-guidance',name:'摘要与纠错保留',description:'讨论摘要和学习分支摘要共同使用；保留依据、来源、纠正和适用边界'},
 ...DISCIPLINE_PROMPTS.map(({id,name,description,category})=>({id,name,description,category})),
];
export class PromptStore{
 constructor(root){this.dir=path.join(root,'prompt-overrides');}
 read(id){if(!PROMPTS.some(p=>p.id===id))throw new Error('未知Prompt');const custom=path.join(this.dir,id+'.md');if(fs.existsSync(custom))return fs.readFileSync(custom,'utf8');return fs.readFileSync(new URL((id.endsWith('-spec')?'../engine/':'../prompts/')+id+'.md',import.meta.url),'utf8');}
 list(){return PROMPTS.map(p=>({...p,content:this.read(p.id),custom:fs.existsSync(path.join(this.dir,p.id+'.md'))}));}
 save(id,content){if(!PROMPTS.some(p=>p.id===id))throw new Error('未知Prompt');fs.mkdirSync(this.dir,{recursive:true,mode:0o700});const file=path.join(this.dir,id+'.md');if(content===null){if(fs.existsSync(file))fs.unlinkSync(file);}else{if(typeof content!=='string'||!content.trim()||content.length>40000)throw new Error('Prompt长度需为1至40000字符');fs.writeFileSync(file,content,{mode:0o600});}return this.list();}
}

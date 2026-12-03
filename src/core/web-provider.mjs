// Compatibility adapter for the original local web entry's settings.json.
// The Electron app continues to use its OS-backed ProviderVault unchanged.
import fs from 'node:fs';import path from 'node:path';import {createHash} from 'node:crypto';
export class WebProvider {
 constructor(root){this.file=path.join(root,'settings.json');}
 raw(){try{return JSON.parse(fs.readFileSync(this.file,'utf8'));}catch(e){if(e.code==='ENOENT')return {baseUrl:'',model:'',apiKey:'',protocol:'chat'};throw Error('网页版模型设置无法读取');}}
 config(){const s=this.raw();return {...s,timeoutSeconds:s.timeoutSeconds||600};}
 public(){const {apiKey,...s}=this.config();return {...s,keySet:!!apiKey,keyStorage:'网页版：API Key 仅保存在本机 settings.json，请勿分享此文件。',connection:s.connection||{status:'untested'}};}
 revision(){return createHash('sha256').update(JSON.stringify(this.raw())).digest('hex');}
 write(s){fs.mkdirSync(path.dirname(this.file),{recursive:true});fs.writeFileSync(this.file+'.tmp',JSON.stringify(s,null,2),{mode:0o600});fs.renameSync(this.file+'.tmp',this.file);}
 save(input){const s=this.raw();let u;try{u=new URL(input.baseUrl??s.baseUrl);}catch{throw Error('请输入有效 API URL');}if(!['http:','https:'].includes(u.protocol)||u.username||u.password||u.search||u.hash||u.protocol==='http:'&&!['localhost','127.0.0.1','[::1]'].includes(u.hostname))throw Error('API URL 无效，远程接口需要 HTTPS');
 const next={...s,baseUrl:u.href.replace(/\/$/,''),model:String(input.model??s.model).trim(),protocol:input.protocol??s.protocol??'chat',reasoningEffort:input.reasoningEffort??s.reasoningEffort??'',timeoutSeconds:Math.max(30,Math.min(1800,Number(input.timeoutSeconds??s.timeoutSeconds)||600))};if(!['chat','responses'].includes(next.protocol))throw Error('协议无效');if(input.clearKey)next.apiKey='';else if(String(input.apiKey||'').trim())next.apiKey=String(input.apiKey).trim();if(JSON.stringify(next)!==JSON.stringify(s))next.connection={status:next.apiKey?'untested':'unconfigured'};this.write(next);return this.public();}
 recordConnection(result,revision){if(revision&&this.revision()!==revision)return false;const s=this.raw();s.connection={status:result.ok?'connected':'failed',message:result.message,at:new Date().toISOString()};this.write(s);return true;}
}

#!/usr/bin/env node
// Original browser entry, now backed by the same engine as Mac and Windows.
import fs from 'node:fs';import path from 'node:path';import {fileURLToPath} from 'node:url';import {spawn} from 'node:child_process';
import {startLearningEngine} from '../src/engine/serve.mjs';import {WebProvider} from '../src/core/web-provider.mjs';import {PromptStore} from '../src/core/prompt-store.mjs';import {desktopHTTP,desktopHome} from '../src/desktop/http.mjs';
const here=path.dirname(fileURLToPath(import.meta.url)),root=process.env.VIBE_LEARNING_HOME||process.env.VISUAL_LEARNING_HOME||path.join(here,'data'),port=Number(process.env.VIBE_LEARNING_PORT||process.env.VISUAL_LEARNING_PORT)||4178,origin='http://127.0.0.1:'+port,cmd=process.argv[2]||'';
async function state(){try{const r=await fetch(origin+'/__vl',{signal:AbortSignal.timeout(1500)});return await r.json();}catch{return null;}}
if(cmd==='stop'){const s=await state();if(s?.app==='vibe-learning')process.kill(s.pid,'SIGTERM');else console.log('服务未运行');}
else if(cmd==='run'){
 const prompts=new PromptStore(root),engine=await startLearningEngine({root,port,provider:new WebProvider(root),readPrompt:id=>prompts.read(id),homePage:desktopHome,onRequest:desktopHTTP(prompts,root)});
 console.log('一问生枝网页版：'+engine.origin+'（数据目录 '+root+'）');for(const signal of ['SIGTERM','SIGINT'])process.on(signal,async()=>{await engine.close();process.exit(0);});
}else{
 let s=await state();if(s&&s.app!=='vibe-learning')throw Error('端口被其他应用占用，请更换 VIBE_LEARNING_PORT');
 if(!s){fs.mkdirSync(root,{recursive:true});const log=fs.openSync(path.join(root,'server.log'),'a'),child=spawn(process.execPath,[fileURLToPath(import.meta.url),'run'],{detached:true,stdio:['ignore',log,log],env:process.env});child.unref();for(let i=0;i<30&&!s;i++){await new Promise(r=>setTimeout(r,200));s=await state();}if(!s)throw Error('服务未能启动，请查看本机数据目录 server.log');}
 const url=origin+'/'+(/^[a-z0-9][a-z0-9-]*$/.test(cmd)?cmd+'/':'');const command=process.platform==='darwin'?'open':process.platform==='win32'?'cmd':'xdg-open',args=process.platform==='win32'?['/c','start','',url]:[url];spawn(command,args,{stdio:'ignore'}).unref();console.log(url);
}

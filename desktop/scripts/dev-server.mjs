import path from 'node:path';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {randomUUID} from 'node:crypto';
import {startLearningEngine} from '../src/engine/serve.mjs';
import {ProviderVault} from '../src/core/credentials.mjs';
import {PromptStore} from '../src/core/prompt-store.mjs';
import {desktopHTTP,desktopHome} from '../src/desktop/http.mjs';
const root=process.env.VIBE_STUDIO_DATA || path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../.dev-data');
const prompts=new PromptStore(root),keys=new Map();
const provider=new ProviderVault(path.join(root,'preview-settings'),{
 description:'开发预览：API Key 只保存在当前进程内存，重启后需重新填写',
 encrypt:key=>{const ref=randomUUID();keys.set(ref,key);return ref;},
 decrypt:ref=>{if(!keys.has(ref))throw Error('开发预览已重启，请重新填写 API Key');return keys.get(ref);}
});
if(fs.existsSync(provider.file))provider.save({clearKey:true});
const engine=await startLearningEngine({root:path.join(root,'learning-data'),port:Number(process.env.PORT)||4186,provider,readPrompt:id=>prompts.read(id),onRequest:desktopHTTP(prompts,path.join(root,'learning-data')),homePage:desktopHome});
console.log('Desktop preview: '+engine.origin);
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,async()=>{await engine.close();process.exit(0);});

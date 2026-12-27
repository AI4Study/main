import test from 'node:test';import assert from 'node:assert/strict';import {createServer} from 'node:http';import {endpoint,complete,sseData,parseJSON,listProviderModels} from '../src/core/provider.mjs';import {sanitizeSVG} from '../src/core/svg.mjs';import {ProviderVault} from '../src/core/credentials.mjs';import {PromptStore} from '../src/core/prompt-store.mjs';import {DISCIPLINE_PROMPTS,disciplinePromptIds,branchDisciplines} from '../src/core/disciplines.mjs';import {importProject} from '../src/core/project-import.mjs';import fs from 'node:fs/promises';import path from 'node:path';import os from 'node:os';
const cfg={baseUrl:'https://example.test/v1',model:'test',apiKey:'synthetic-secret',protocol:'chat'};
const temp=async t=>{const root=await fs.mkdtemp(path.join(os.tmpdir(),'vibe-unit-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));return root;};
test('endpoints accept full paths and switch protocol',()=>{assert.equal(endpoint('https://a.test/v1/'),'https://a.test/v1/chat/completions');assert.equal(endpoint('https://a.test/v1/chat/completions'),'https://a.test/v1/chat/completions');assert.equal(endpoint('https://a.test/v1/responses','chat'),'https://a.test/v1/chat/completions');assert.equal(endpoint('https://a.test/v1','responses'),'https://a.test/v1/responses');});
test('bare hosts and trailing slashes join once while preserving API and gateway prefixes',()=>{
 for(const [base,prefix] of [
  ['https://api.deepseek.com','https://api.deepseek.com'],
  ['https://api.deepseek.com/','https://api.deepseek.com'],
  ['https://api.deepseek.com///','https://api.deepseek.com'],
  ['https://api.moonshot.cn/v1/','https://api.moonshot.cn/v1'],
  ['https://api.moonshot.ai/v1','https://api.moonshot.ai/v1'],
  ['http://127.0.0.1:12345/gateway/v1/','http://127.0.0.1:12345/gateway/v1'],
 ])for(const protocol of ['chat','responses'])assert.equal(endpoint(base,protocol),prefix+(protocol==='chat'?'/chat/completions':'/responses'));
});
test('model listing and both completion protocols reach exact HTTP routes for bare and full URLs',async t=>{
 const requests=[];
 const server=createServer(async(req,res)=>{
  requests.push({method:req.method,url:req.url,authorization:req.headers.authorization});
  let data='';for await(const chunk of req)data+=chunk;
  res.setHeader('Content-Type','application/json');
  if(req.method==='GET'&&req.url==='/models'){res.end(JSON.stringify({data:[{id:'test'}]}));return;}
  if(req.method!=='POST'||!['/chat/completions','/responses'].includes(req.url)){res.writeHead(404);res.end('{}');return;}
  assert.equal(JSON.parse(data).model,'test');
  res.end(JSON.stringify(req.url==='/responses'?{output:[{type:'message',content:[{type:'output_text',text:'OK'}]}]}:{choices:[{message:{content:'OK'}}]}));
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));t.after(()=>new Promise(resolve=>server.close(resolve)));
 const base='http://127.0.0.1:'+server.address().port;
 for(const configured of [base,base+'/',base+'/chat/completions',base+'/responses/']){
  assert.deepEqual(await listProviderModels({baseUrl:configured,apiKey:cfg.apiKey}),['test']);
  for(const protocol of ['chat','responses'])assert.equal(await complete({...cfg,baseUrl:configured,protocol},{user:'合成连接测试'}),'OK');
 }
 assert.equal(requests.length,12);assert.ok(requests.every(r=>r.authorization==='Bearer '+cfg.apiKey&&!r.url.startsWith('//')));
});
test('SSE preserves Chinese across UTF8 chunk and CRLF boundaries',async()=>{const bytes=new TextEncoder().encode('data: {"text":"你好"}\r\n\r\ndata: [DONE]\n\n');let at=0;const body=new ReadableStream({pull(c){if(at<bytes.length)c.enqueue(bytes.slice(at,++at));else c.close();}});const data=[];for await(const d of sseData(body))data.push(d);assert.deepEqual(data,['{"text":"你好"}','[DONE]']);});
test('Chat streaming ignores reasoning and rejects incomplete streams',async()=>{const data='data: {"choices":[{"delta":{"reasoning_content":"private"}}]}\n\ndata: {"choices":[{"delta":{"content":"OK"}}]}\n\ndata: [DONE]\n\n';let delta='';assert.equal(await complete(cfg,{system:'s',user:'u',onDelta:d=>delta+=d},async()=>new Response(data,{headers:{'content-type':'text/event-stream'}})),'OK');assert.equal(delta,'OK');await assert.rejects(complete(cfg,{system:'s',user:'u'},async()=>new Response(data.replace('data: [DONE]\n\n',''),{headers:{'content-type':'text/event-stream'}})),/提前断开/);});
test('Responses stream and ordinary JSON responses',async()=>{assert.equal(await complete({...cfg,protocol:'responses'},{system:'s',user:'u'},async(_url,opt)=>{assert.equal(JSON.parse(opt.body).instructions,'s');return new Response('data: {"type":"response.output_text.delta","delta":"OK"}\n\ndata: {"type":"response.completed"}\n\n',{headers:{'content-type':'text/event-stream'}});}),'OK');assert.equal(await complete(cfg,{system:'s',user:'u'},async()=>new Response(JSON.stringify({choices:[{message:{content:'OK'}}]}))),'OK');});
test('DSH routes concurrent model calls independently and reports platform token usage',async()=>{
  const usage=[];
  const send=(config,label)=>complete(config,{system:'s',user:label,onUsage:counts=>usage.push(counts)},async(url,options)=>{
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(options.headers.Authorization,'Bearer '+config.apiKey);
    const payload=JSON.parse(options.body);
    const responses=config.protocol==='responses';
    assert.match(url,responses?/\/responses$/:/\/chat\/completions$/);
    assert.equal(responses?payload.input:payload.messages.at(-1).content,label);
    return Response.json(responses?
      {output:[{content:[{text:label}]}],usage:{input_tokens:6,output_tokens:2,input_tokens_details:{cached_tokens:3}}}:
      {choices:[{message:{content:label}}],usage:{prompt_tokens:8,completion_tokens:2,prompt_tokens_details:{cached_tokens:3}}});
  });
  assert.deepEqual(await Promise.all([send(cfg,'chat'),send({...cfg,apiKey:'other-synthetic',protocol:'responses'},'responses')]),['chat','responses']);
  assert.deepEqual(usage.sort((a,b)=>a.totalTokens-b.totalTokens),[
    {inputTokens:3,outputTokens:2,cacheReadTokens:3,totalTokens:8},
    {inputTokens:5,outputTokens:2,cacheReadTokens:3,totalTokens:10},
  ]);
});
test('errors redact keys and distinguish HTTP quota failures',async()=>{await assert.rejects(complete(cfg,{system:'s',user:'u'},async()=>new Response('',{status:429})),/额度不足/);await assert.rejects(complete(cfg,{system:'s',user:'u'},async()=>{throw Error('network '+cfg.apiKey);}),e=>!e.message.includes(cfg.apiKey));assert.deepEqual(parseJSON('```json\n{"a":1}\n```'),{a:1});});
test('provider stores encrypted key, redacts public settings, keeps blank and clears explicitly',async t=>{const root=await temp(t);const vault=new ProviderVault(root,{description:'test',encrypt:x=>Buffer.from(x).toString('base64'),decrypt:x=>Buffer.from(x,'base64').toString()});vault.save({...cfg});assert.ok(vault.public().keySet);assert.equal(vault.public().apiKey,undefined);assert.ok(!(await fs.readFile(path.join(root,'provider.json'),'utf8')).includes(cfg.apiKey));vault.save({apiKey:''});assert.equal(vault.config().apiKey,cfg.apiKey);assert.throws(()=>vault.save({baseUrl:'http://remote.test'}),/HTTPS/);vault.save({clearKey:true});assert.equal(vault.config().apiKey,'');});
test('prompt overrides restore to updated collaborator source',async t=>{const prompts=new PromptStore(await temp(t));const original=prompts.read('answer-spec');assert.match(original,/复述/);assert.equal((original.match(/中文输出语言与论证边界/g)||[]).length,1);prompts.save('answer-spec','changed');assert.equal(prompts.read('answer-spec'),'changed');prompts.save('answer-spec',null);assert.equal(prompts.read('answer-spec'),original);assert.throws(()=>prompts.read('../../credentials'));});
test('all humanities, business, science and engineering discipline documents are registered, editable and restorable',async t=>{
 const prompts=new PromptStore(await temp(t));
 const specific=DISCIPLINE_PROMPTS.filter(d=>d.roles);
 assert.deepEqual(specific.map(d=>d.name.replace('小学科 · ','')),['哲学','文学','历史学','艺术学','法学','政治学','社会学','民族学','马克思主义理论','教育学','心理学','地理学','经济学','金融学','财政学','国际经济与贸易','数学','物理','化学','生物','计算机与信息工程','电子与光电工程','机械与控制工程','材料与化工工程','医科']);
 for(const d of DISCIPLINE_PROMPTS){
  const original=prompts.read(d.id);assert.match(original,d.roles?/分科方法|学科文档/:/共同方法/);assert.equal(prompts.list().find(p=>p.id===d.id)?.custom,false);
  prompts.save(d.id,'CUSTOM-'+d.id);assert.equal(prompts.read(d.id),'CUSTOM-'+d.id);assert.equal(prompts.list().find(p=>p.id===d.id)?.custom,true);
  prompts.save(d.id,null);assert.equal(prompts.read(d.id),original);
 }
});
test('discipline routing selects relevant documents per role and caps prompt growth',()=>{
 assert.deepEqual(disciplinePromptIds('humanities','哲学与法学'),['discipline-humanities','discipline-philosophy','discipline-law']);
 assert.deepEqual(disciplinePromptIds('society','民族学和教育学'),['discipline-humanities','discipline-ethnology','discipline-education']);
 assert.deepEqual(disciplinePromptIds('society','人文地理'),['discipline-humanities','discipline-geography']);
 assert.deepEqual(disciplinePromptIds('economy','财政学与国际贸易'),['discipline-business','discipline-public-finance','discipline-international-trade']);
 assert.deepEqual(disciplinePromptIds('polity','普通问题'),['discipline-humanities']);
 assert.deepEqual(disciplinePromptIds('economy','普通问题'),['discipline-business']);
 assert.deepEqual(disciplinePromptIds('science','哲学与法学'),[]);
 assert.deepEqual(disciplinePromptIds('science','概率论与统计学'),['discipline-mathematics']);
 assert.deepEqual(disciplinePromptIds('principle','量子化学'),['discipline-physics','discipline-chemistry']);
 assert.deepEqual(disciplinePromptIds('making','细胞生物学'),['discipline-biology']);
 assert.deepEqual(disciplinePromptIds('science','普通问题'),[]);
 assert.equal(disciplinePromptIds('science','数学、物理、化学、生物').length,2);
 assert.equal(disciplinePromptIds('humanities','哲学、法学、政治学').filter(id=>!['discipline-humanities','discipline-business'].includes(id)).length,2);
 for(const d of DISCIPLINE_PROMPTS.filter(d=>d.roles)){const role=d.category==='medicine'?'medicine':d.roles.includes('science')?'science':'humanities';assert.ok(disciplinePromptIds(role,d.name).includes(d.id),d.name+' must be selectable');}
});
test('branch keyword fallback selects relevant built-in disciplines in ranked order, up to three',()=>{
 assert.deepEqual(branchDisciplines('普通问题'),[]);
 assert.deepEqual(branchDisciplines('量子力学和细胞生物学').map(d=>d.id),['discipline-biology','discipline-physics']);
 assert.deepEqual(branchDisciplines('合同效力如何认定').map(d=>d.id),['discipline-law']);
 assert.deepEqual(branchDisciplines('政治学中的国家制度与公共政策，兼谈经济学').map(d=>d.id),['discipline-politics','discipline-economics']);
 const capped=branchDisciplines('政治学 经济学 社会学 哲学').map(d=>d.id);
 assert.equal(capped.length,3);assert.ok(!capped.includes('discipline-philosophy'));
});
test('SVG sanitizer preserves step attributes and removes executable and remote content',()=>{const svg=sanitizeSVG('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 200"><script>alert(1)</script><foreignObject><div>bad</div></foreignObject><image href="https://evil.test/a"/><g data-step="2" onclick="evil()"><text x="10" y="20">中文</text><path d="M0 0L1 1" style="fill:var(--accent);background:url(https://evil.test)"/></g></svg>');assert.match(svg,/data-step="2"/);assert.match(svg,/中文/);assert.ok(!/script|foreignObject|onclick|evil.test|image/.test(svg));assert.equal(sanitizeSVG('<!DOCTYPE svg [<!ENTITY x "bad">]><svg/>'),'');});
test('project import keeps schema, replaces slug and omits credentials',async t=>{
 const root=await temp(t),source=path.join(root,'source'),target=path.join(root,'data');
 await fs.mkdir(path.join(source,'data','qa'),{recursive:true});
 await fs.mkdir(target);
 await fs.writeFile(path.join(source,'topic.json'),JSON.stringify({schema:2,slug:'old',title:'test',course:{video:'/private/file'}}));
 await fs.writeFile(path.join(source,'settings.json'),'secret');
 await fs.writeFile(path.join(source,'data','qa','q1.json'),'{}');
 const imported=await importProject(source,target);
 assert.notEqual(imported.slug,'old');
 const topic=JSON.parse(await fs.readFile(path.join(target,imported.slug,'topic.json'),'utf8'));
 assert.equal(topic.schema,2);
 assert.equal(topic.slug,imported.slug);
 assert.equal(topic.course.video,undefined);
 assert.deepEqual(await fs.readdir(path.join(target,imported.slug,'data','qa')),['q1.json']);
 await assert.rejects(fs.access(path.join(target,imported.slug,'settings.json')),{code:'ENOENT'});
});

async function importLinkFixture(t,target,file,type){
 try{await fs.symlink(target,file,type);return true;}
 catch(error){
  if(process.platform!=='win32'||error.syscall!=='symlink'||!['EPERM','EACCES'].includes(error.code))throw error;
  t.skip('当前 Windows 环境禁止创建测试用链接 '+error.code);
  return false;
 }
}

test('project import rejects nested junctions and removes partial projects',async t=>{
 const root=await temp(t),source=path.join(root,'source'),target=path.join(root,'data');
 await fs.mkdir(source);
 await fs.mkdir(target);
 await fs.writeFile(path.join(source,'topic.json'),JSON.stringify({schema:2,slug:'old',title:'test'}));
 if(!await importLinkFixture(t,root,path.join(source,'files'),process.platform==='win32'?'junction':'dir'))return;
 await assert.rejects(importProject(source,target),/符号链接/);
 assert.deepEqual(await fs.readdir(target),[]);
});

test('project import rejects a linked topic.json before reading it',async t=>{
 const root=await temp(t),source=path.join(root,'source'),target=path.join(root,'data');
 const outside=path.join(root,'shared-topic.json');
 await fs.mkdir(source);
 await fs.mkdir(target);
 await fs.writeFile(outside,JSON.stringify({schema:2,slug:'old',title:'test'}));
 if(!await importLinkFixture(t,outside,path.join(source,'topic.json'),'file'))return;
 await assert.rejects(importProject(source,target),/符号链接/);
 assert.deepEqual(await fs.readdir(target),[]);
});

test('imported discussion sources remain linked under new IDs',async t=>{const root=await temp(t),source=path.join(root,'source'),target=path.join(root,'target');await fs.mkdir(path.join(source,'data','qa'),{recursive:true});await fs.mkdir(path.join(source,'discussions'));await fs.mkdir(target);await fs.writeFile(path.join(source,'topic.json'),JSON.stringify({schema:2,slug:'old',title:'带讨论的项目'}));await fs.writeFile(path.join(source,'discussions','old-discuss.json'),JSON.stringify({id:'old-discuss',question:'观点',statements:[],origin:{slug:'old',qa:'q1'}}));await fs.writeFile(path.join(source,'data','qa','q1.json'),JSON.stringify({id:'q1',origin:{discussionId:'old-discuss'},blocks:[]}));const imported=await importProject(source,target);const qa=JSON.parse(await fs.readFile(path.join(target,imported.slug,'data','qa','q1.json'),'utf8'));assert.notEqual(qa.origin.discussionId,'old-discuss');const discussion=JSON.parse(await fs.readFile(path.join(target,'discussions',qa.origin.discussionId+'.json'),'utf8'));assert.equal(discussion.origin.slug,imported.slug);});


test('an identical Chat thinking field stays internal outside the documented Model Studio route', async () => {
  const valid='https://fixture.cn-beijing.maas.aliyuncs.com/compatible-mode/v1';
  const packets=[
    {choices:[{delta:{reasoning_content:'synthetic text'}}]},
    {choices:[{delta:{content:'OK'}}]},
  ];
  const fetcher=async()=>new Response(packets.map(packet=>'data: '+JSON.stringify(packet)+'\n\n').join('')+'data: [DONE]\n\n',{headers:{'content-type':'text/event-stream'}});
  for(const [baseUrl,model,expected] of [
    [valid,'deepseek-v4.1-flash-1214','published'],
    [valid+'/chat/completions','deepseek-v4.1-flash-1017','published'],
    [valid,'deepseek-custom','reasoning'],
    ['https://fixture.cn-beijing.maas.aliyuncs.com.example.test/compatible-mode/v1','deepseek-v4.1-flash-1214','reasoning'],
    ['https://fixture.cn-beijing.maas.aliyuncs.com/another-route/v1','deepseek-v4.1-flash-1214','reasoning'],
    ['https://api.deepseek.com/v1','deepseek-v4.1-flash-1214','reasoning'],
  ]){
    const reasoning=[];
    const text=await complete({...cfg,baseUrl,model},{
      user:'合成接口检查',onReasoning:(value,kind)=>reasoning.push({value,kind}),
    },fetcher);
    assert.equal(text,'OK');
    assert.deepEqual(reasoning,[{value:'synthetic text',kind:expected}]);
  }
});

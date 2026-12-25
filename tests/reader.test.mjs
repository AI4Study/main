import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import {startLearningEngine} from '../src/engine/serve.mjs';

const script=await readFile(new URL('../src/engine/reader.js',import.meta.url),'utf8');

// Simulate a reader viewport with 1000px sections and capture its debounced save.
async function openReader({ext='txt',position,search='',bytes,saveStatus=200,loadStatus=200}){
  const nodes=new Map(),saved=[];
  let save;
  function element(){
    return {
      style:{setProperty(key,value){this[key]=value;}},dataset:{},classList:{add(){},contains:()=>false},
      children:[],scrollTop:0,querySelectorAll:()=>[],querySelector:element,
      addEventListener(){},setAttribute(){},after(){},
      append(...children){this.children.push(...children);},
      replaceChildren(...children){this.children=children;},
      getBoundingClientRect(){
        return {top:this.dataset.page?(this.dataset.page-1)*1000-get('reader-scroll').scrollTop:0,height:1000};
      },
    };
  }
  function get(id){if(!nodes.has(id))nodes.set(id,element());return nodes.get(id);}
  const document={getElementById:get,createElement:element,body:element(),addEventListener(){}};
  const record={status:'ready',ext,parsed:{units:[1,2,3].map(index=>({index,label:'正文',text:'段落 '+index}))}};
  const fetch=async(url,options)=>{
    if(options.method==='PUT'){saved.push(JSON.parse(options.body));return new Response(null,{status:saveStatus});}
    if(url.startsWith('/api/reading-state'))return Response.json({position},{status:loadStatus});
    if(url.includes('/asset?'))return new Response(bytes);
    return Response.json(record);
  };
  const observer=class{observe(){}};
  const context={document,fetch,TextDecoder,Blob,URLSearchParams,location:{search},
    IntersectionObserver:observer,ResizeObserver:observer,addEventListener(){},
    setTimeout:fn=>(save=fn),clearTimeout(){}};
  context.window=context;
  vm.runInNewContext(script,context);
  context.ReadingWorkspace.mount({slug:'book',reading:{id:'source',ext}},{notes:()=>[],previous:()=>false});
  await new Promise(resolve=>setImmediate(resolve));
  assert.ok(save,'reader initialized');
  await save();
  return {get,position:saved.at(-1)?.position,scroll:get('reader-scroll'),saved};
}

test('reopening a long Word document restores the original section, offset and zoom before saving',async()=>{
  const position={page:3,offset:.42,scale:1.5,mode:'manual'};
  const restored=await openReader({ext:'docx',position});
  assert.equal(restored.scroll.scrollTop,2420);
  assert.equal(restored.scroll.style['--reader-scale'],'1.5');
  assert.deepEqual(restored.position,position);
  const linked=await openReader({ext:'docx',position,search:'?readingPage=2'});
  assert.equal(linked.position.page,2);
  assert.equal(linked.position.offset,0);
});

test('the reader decodes legacy Chinese and UTF-8 text and reports failed state saves',async()=>{
  const position={page:1,offset:.5,scale:1.25,mode:'manual'};
  for(const bytes of [Buffer.from('d6d0cec4','hex'),Buffer.from('中文')]){
    const {get,scroll}=await openReader({position,bytes,saveStatus:413});
    assert.equal(scroll.children[0].children[1].textContent,'中文');
    assert.equal(scroll.scrollTop,500);
    assert.match(get('reader-state').textContent,/未能保存/);
  }
});

test('a failed initial state read cannot erase existing notes on scroll',async()=>{
  const {get,saved}=await openReader({loadStatus:500,bytes:Buffer.from('正文')});
  assert.deepEqual(saved,[]);
  assert.match(get('reader-state').textContent,/已暂停保存/);
});

test('a new reading has empty state but damaged notes are never reported as empty',async t=>{
  const root=await mkdtemp(path.join(os.tmpdir(),'yiwen-reader-'));
  const engine=await startLearningEngine({root,port:0});
  t.after(async()=>{await engine.close();await rm(root,{recursive:true,force:true});});
  const response=await fetch(engine.origin+'/api/reading',{
    method:'POST',body:'测试正文',headers:{Origin:engine.origin,'Content-Type':'application/octet-stream','X-File-Name':'notes.txt'},
  });
  assert.equal(response.status,201);
  const {slug}=await response.json();
  const route=engine.origin+'/api/reading-state?slug='+slug;
  assert.deepEqual(await (await fetch(route)).json(),{});
  const file=path.join(root,slug,'reading-state.json');
  const partial='{"marks":[{"page":1';
  await writeFile(file,partial);
  assert.equal((await fetch(route)).status,500);
  assert.equal(await readFile(file,'utf8'),partial);
});

test('selected words are translated using their local context without creating a discussion',async t=>{
  const root=await mkdtemp(path.join(os.tmpdir(),'yiwen-reader-translation-'));
  const requests=[];
  const engine=await startLearningEngine({
    root,port:0,provider:{config:()=>({baseUrl:'https://fake.test/v1',model:'test',apiKey:'synthetic',reasoningEffort:'high'})},
    fetcher:async(_,options)=>{
      const request=JSON.parse(options.body),messages=request.messages;
      const context=JSON.parse(messages.at(-1).content);
      requests.push({context,system:messages[0].content,effort:request.reasoning_effort});
      const content=context.下文.includes('electric charge')?'载流子':'承运人';
      return new Response('data: '+JSON.stringify({choices:[{delta:{content}}]})+'\n\ndata: [DONE]\n\n',{
        headers:{'Content-Type':'text/event-stream'},
      });
    },
  });
  t.after(async()=>{await engine.close();await rm(root,{recursive:true,force:true,maxRetries:5,retryDelay:50});});
  const uploaded=await fetch(engine.origin+'/api/reading',{
    method:'POST',body:'Document body.',headers:{Origin:engine.origin,'Content-Type':'application/octet-stream','X-File-Name':'source.txt'},
  });
  assert.equal(uploaded.status,201);
  const {slug}=await uploaded.json();
  const examples=[
    {before:'In a semiconductor, the',after:'transports electric charge.',expected:'载流子'},
    {before:'In a shipping contract, the',after:'delivers goods.',expected:'承运人'},
  ];
  for(const {before,after,expected} of examples){
    const translated=await fetch(engine.origin+'/api/reading-translate',{
      method:'POST',headers:{Origin:engine.origin,'Content-Type':'application/json'},
      body:JSON.stringify({slug,page:1,text:'carrier',before:'x'.repeat(1000)+before,after:after+'y'.repeat(1000)}),
    });
    assert.equal(translated.status,200);
    const events=(await translated.text()).trim().split('\n').map(JSON.parse);
    assert.deepEqual(events,[{delta:expected},{done:true}]);
    const request=requests.at(-1);
    assert.equal(request.context.选中原文,'carrier');
    assert.equal(request.context.文献,'source.txt');
    assert.equal(request.context.位置,1);
    assert.equal(request.context.上文.length,900);
    assert.equal(request.context.下文.length,900);
    assert.ok(request.context.上文.endsWith(before));
    assert.ok(request.context.下文.startsWith(after));
    assert.match(request.system,/只翻译所选原文/);
    assert.equal(request.effort,'low');
  }
  const {pages}=await (await fetch(engine.origin+'/api/tree?slug='+slug)).json();
  assert.equal(pages.reduce((count,page)=>count+page.count,0),0);
});

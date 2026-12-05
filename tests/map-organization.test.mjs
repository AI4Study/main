import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { startLearningEngine } from '../src/engine/serve.mjs';

test('saved answers trigger AI map organization in the background without opening the map', {timeout:12000}, async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'yiwen-map-test-'));
  const project=path.join(root,'linear');
  const data=path.join(project,'data','qa');
  await fs.mkdir(data,{recursive:true});
  await fs.writeFile(path.join(project,'topic.json'),JSON.stringify({slug:'linear',title:'对角化',guided:true}));
  await fs.writeFile(path.join(data,'draft.json'),JSON.stringify({
    id:'draft',thread:'draft',q:'临时私下记录',retention:'temporary',
    anchor:{qa:'example',text:'临时'},blocks:[{t:'text',md:'private-fragment'}],
  }));
  let mapCalls=0, reported;
  const started=new Promise(resolve=>{reported=resolve;});
  let finish;
  const gate=new Promise(resolve=>{finish=resolve;});
  const provider={config:()=>({baseUrl:'https://map.test/v1',model:'mock',apiKey:'test-key',protocol:'chat'})};
  const engine=await startLearningEngine({root,port:0,provider,fetcher:async (_url,options)=>{
    const content=JSON.parse(options.body).messages.at(-1).content;
    if(!content.includes('【学习地图后台整理】')){
      return Response.json({choices:[{message:{content:JSON.stringify({t:'text',md:'对角化要求足够的线性无关特征向量。'})}}]});
    }
    mapCalls++;
    reported(content);
    await gate;
    return Response.json({choices:[{message:{content:JSON.stringify({
      summary:'由特征向量构造新基底。',groups:[{id:'basis',title:'换基',description:'检查独立特征向量。',answers:['example','missing','draft']}],
      links:[{from:'basis',to:'missing',label:'推导',reason:'不存在的主题应丢弃'}],
    })}}]});
  }});
  t.after(async()=>{finish();await engine.close();await fs.rm(root,{recursive:true,force:true});});
  const endpoint=engine.origin+'/linear/api/map-organization';
  const response=await fetch(engine.origin+'/linear/api/ask',{
    method:'POST',headers:{Origin:engine.origin,'Content-Type':'application/json'},
    body:JSON.stringify({turns:[{content:'如何判断能否对角化？'}],qa:{id:'example',q:'如何判断能否对角化？'}}),
  });
  assert.match(await response.text(),/"done":true/);
  const content=await started;
  assert.match(content,/线性无关特征向量/);
  assert.doesNotMatch(content,/private-fragment/);
  assert.equal((await (await fetch(endpoint)).json()).status,'working');
  finish();
  let result;
  for(let i=0;i<80;i++){
    result=await (await fetch(endpoint)).json();
    if(result.status==='ready')break;
    await new Promise(resolve=>setTimeout(resolve,25));
  }
  assert.equal(result.status,'ready');
  assert.deepEqual(result.map.groups[0].answers,['example']);
  assert.deepEqual(result.map.links,[]);
  const cache=JSON.parse(await fs.readFile(path.join(project,'data','_map-organization.json'),'utf8'));
  assert.deepEqual(cache.map,result.map);
  assert.equal(mapCalls,1);
});

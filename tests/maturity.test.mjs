import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import {conceptDiagram} from '../src/engine/concept-diagram.mjs';
import {sanitizeSVG} from '../src/core/svg.mjs';
import {startLearningEngine} from '../src/engine/serve.mjs';

const diagram = conceptDiagram({
  t:'visual',kind:'relation',title:'反馈关系',alt:'测量使调节形成闭环',
  nodes:[
    {id:'supply',label:'输入量',detail:'变化从这里进入。'},
    {id:'meter',label:'测量',detail:'把看不到的量变成可用读数。'},
    {id:'regulate',label:'调节',detail:'读数成为调节依据。'},
    {id:'unused',label:'没有连接的项目'},
  ],
  links:[
    {from:'supply',to:'meter',label:'被测量'},
    {from:'meter',to:'regulate',label:'提供读数'},
    {from:'regulate',to:'supply',label:'修正输入'},
    {from:'unused',to:'missing',label:'不应显示'},
  ],
});
test('native concept figures retain directed relations, active steps and meaningful comparison cells',()=>{
  assert.ok(diagram);
  assert.equal(diagram.steps.length,4);
  assert.match(diagram.svg,/<polygon/);
  assert.match(diagram.svg,/提供读数/);
  assert.doesNotMatch(diagram.svg,/没有连接的项目|不应显示/);
  assert.match(diagram.steps.at(-1).md,/修正输入/);
  assert.match(sanitizeSVG(diagram.svg),/data-visual-step="4"/);
  assert.equal(conceptDiagram({
    t:'visual',kind:'relation',nodes:[{id:'x',label:'甲'},{id:'y',label:'乙'}],links:[{from:'x',to:'y',label:'相关'}],
  }),null);
  const compare=conceptDiagram({
    t:'visual',kind:'compare',title:'比较材料',alt:'同一标尺下的差异',
    columns:['材料甲','材料乙'],rows:[{label:'阻值',values:[100,0],insight:'条件相同时，阻值直接影响电流。'}],
  });
  assert.equal(compare.steps.length,2);
  assert.match(compare.svg,/>100<\/text>/);
  assert.match(compare.svg,/>0<\/text>/);
  assert.match(compare.steps[1].md,/条件相同/);
  assert.match(compare.svg,/data-step="2-2"/);
});

test('exploration map distinguishes navigation, figure references and discussions using existing records',async()=>{
  const source=await fs.readFile(new URL('../src/engine/learning-map.js',import.meta.url),'utf8');
  const window={};
  vm.runInNewContext(source,{window});
  const answers=[
    {id:'first',q:'起点'},
    {id:'figure',q:'追问图',guideFigure:{qa:'first',step:2}},
    {id:'branch',q:'原文分支',thread:'branch-a',anchor:{qa:'first',text:'可定位原文'}},
    {id:'summary',q:'收回结果',kind:'learning-summary',origin:{branchQa:'branch'}},
    {id:'later',q:'继续问'},
    {id:'retell',q:'我复述一遍',thread:'r',retell:{qa:'first'}},
  ];
  const graph=window.LearningRelations.build(answers,[{id:'debate',question:'开一场辩论',qa:'first'}]);
  const links=graph.outgoing.get('qa:first').map(({to,label,note})=>[to,label,note]);
  assert.equal(links.length,4);
  assert.ok(links.some(link=>String(link)==='qa:figure,从图解追问,第 2 步'));
  assert.ok(links.some(link=>String(link)==='qa:branch,从选中的文字分支,可定位原文'));
  assert.equal(graph.incoming.get('qa:summary')[0].label,'把分支结论带回主线');
  assert.equal(graph.incoming.get('qa:later')[0].from,'qa:figure');
  assert.equal(graph.nodes.get('discussion:debate').title,'开一场辩论');
  const long=Array.from({length:1200},(_,index)=>({id:'turn-'+index,q:'连续学习 '+index}));
  const expanded=window.LearningRelations.build(long,[]);
  assert.equal(expanded.nodes.size,1200);
  assert.equal(expanded.outgoing.size,1199);
  assert.equal(expanded.incoming.get('qa:turn-1199')[0].from,'qa:turn-1198');
});

test('selective export downloads exactly the picked turns, preserving offline interaction and local provenance',async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'yiwen-selected-'));
  const slug='example';
  const data=path.join(root,slug,'data','qa');
  await fs.mkdir(data,{recursive:true});
  await fs.writeFile(path.join(root,slug,'topic.json'),JSON.stringify({slug,title:'离线测试',guided:true}));
  const answer=(id,q,time,extra={})=>({id,q,at:'2026-12-04T10:00:0'+time+'.000Z',blocks:[{t:'text',md:q+'的独立正文'}],...extra});
  for(const qa of [
    answer('first','挑中的第一轮',1,{blocks:[{t:'text',md:'保留图的正文'},diagram]}),
    answer('hidden','未勾选的唯一标志',2),
    answer('third','挑中的第三轮',3,{thread:'aside',anchor:{qa:'first',text:'保留图的正文'}}),
    answer('pending','生成中唯一标志',4,{generating:true}),
    answer('temp','明确勾选的临时分支',5,{retention:'temporary',thread:'temp-page'}),
  ])await fs.writeFile(path.join(data,qa.id+'.json'),JSON.stringify(qa));
  let modelCalls=0;
  const engine=await startLearningEngine({
    root,port:0,provider:{config:()=>({baseUrl:'https://fake.test/v1',model:'fake',apiKey:'fake'})},
    fetcher:()=>{modelCalls++;throw Error('export must stay local');},
  });
  t.after(async()=>{await engine.close();await fs.rm(root,{recursive:true,force:true,maxRetries:5,retryDelay:50});});
  const post=(body)=>fetch(engine.origin+'/'+slug+'/api/answer-html',{
    method:'POST',headers:{Origin:engine.origin,'Content-Type':'application/json'},body:JSON.stringify(body),
  });
  const response=await post({ids:['third','first','first'],title:'自选学习笔记'});
  assert.equal(response.status,200);
  assert.ok(decodeURIComponent(response.headers.get('content-disposition')).includes('自选学习笔记'));
  const html=await response.text();
  const payload=JSON.parse(/<script id="doc-data" type="application\/json">([\s\S]*?)<\/script>/.exec(html)[1]);
  const items=payload.groups.flatMap(group=>group.items);
  assert.deepEqual(items.map(item=>item.q),['挑中的第一轮','挑中的第三轮']);
  assert.match(items[0].blocks[1].svg,/data-visual-step/);
  assert.equal(items[1].provenance.source,items[0].id);
  assert.doesNotMatch(html,/未勾选的唯一标志|生成中唯一标志|明确勾选的临时分支/);
  assert.equal((await post({ids:[]})).status,400);
  assert.equal((await post({ids:['first','invalid']})).status,409);
  assert.equal((await post({ids:['first','pending']})).status,409);
  assert.match(await (await post({ids:['temp']})).text(),/明确勾选的临时分支/);
  assert.equal(modelCalls,0);
});

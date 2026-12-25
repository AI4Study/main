import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import {learningVisualBlock,retiredLearningVisual} from '../src/core/interactive-blocks.mjs';
import {sanitizeSVG} from '../src/core/svg.mjs';
import {startLearningEngine} from '../src/engine/serve.mjs';

const diagram = learningVisualBlock({
  t:'view',kind:'steps',title:'正交方向',alt:'对比垂直于输入与输出的方向',
  svg:'<svg viewBox="0 0 320 220"><line x1="45" y1="110" x2="275" y2="110" stroke="#246f98"/><line x1="160" y1="35" x2="160" y2="185" data-step="2" data-visual-step="2" stroke="#a44d23"/></svg>',
  steps:[{md:'先看水平方向。'},{md:'再看垂直方向。'}],
});
const retired={t:'view',kind:'steps',title:'旧版固定盒子',svg:'<svg viewBox="0 0 600 310"><rect width="144" height="48" fill="#edf1eb"/><rect width="144" height="48" fill="#d8e6db"/></svg>',steps:[{md:'总览'},{md:'第一项'}]};

test('learning visuals reject retired layouts and accept positioned geometry',()=>{
  assert.equal(retiredLearningVisual(retired),true);
  assert.equal(learningVisualBlock(retired),null);
  assert.equal(learningVisualBlock({t:'visual',kind:'relation',nodes:[{label:'甲'},{label:'乙'}],links:[]}),null);
  assert.equal(learningVisualBlock({t:'view',kind:'draw',svg:'<svg viewBox="0 0 600 310"><rect x="50" y="80" width="144" height="48"/><text x="90" y="110">甲</text><line x1="195" x2="350" y1="105" y2="105"/><rect x="350" y="80" width="144" height="48"/><text x="420" y="110">乙</text></svg>'}),null);
  const geometry=learningVisualBlock({t:'view',kind:'scene',title:'两个正交方向',width:500,height:270,
    items:[{type:'axes',x:250,y:135,w:350,h:200},{type:'line',x:175,y:110,x2:325,y2:160,color:'blue'},
      {type:'line',x:225,y:210,x2:275,y2:60,color:'amber'},{type:'text',x:303,y:176,text:'行空间'}]});
  assert.equal(geometry.kind,'draw');
  assert.match(geometry.svg,/viewBox="0 0 500 270"/);
  assert.match(geometry.svg,/行空间/);
  assert.doesNotMatch(geometry.svg,/<rect/);
  assert.match(sanitizeSVG(diagram.svg),/data-visual-step="2"/);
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
    answer('first','挑中的第一轮',1,{blocks:[{t:'text',md:'保留图的正文'},diagram,retired]}),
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
  assert.equal(items[0].blocks.length,2);
  assert.doesNotMatch(html,/旧版固定盒子/);
  assert.equal(items[1].provenance.source,items[0].id);
  assert.doesNotMatch(html,/未勾选的唯一标志|生成中唯一标志|明确勾选的临时分支/);
  assert.equal((await post({ids:[]})).status,400);
  assert.equal((await post({ids:['first','invalid']})).status,409);
  assert.equal((await post({ids:['first','pending']})).status,409);
  assert.match(await (await post({ids:['temp']})).text(),/明确勾选的临时分支/);
  assert.equal(modelCalls,0);
});

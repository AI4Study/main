import test from 'node:test';
import {isPlanPrompt,planReply,planResponse} from './plan-helper.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {startLearningEngine} from '../src/engine/serve.mjs';
import {asMap} from '../src/engine/perspectives.mjs';

const config = {baseUrl:'https://fake.test/v1',model:'test',apiKey:'test-key'};
const textBlock = md => JSON.stringify({t:'text',md});

test('repair flows preserve actionable state through the real local engine',async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(),'vibe-repair-'));
  const prompts = [];
  let failQuick = true;
  const engine = await startLearningEngine({
    root,port:0,provider:{config:()=>config},fetcher:async (_url,options) => {
      const prompt = JSON.parse(options.body).messages[1].content;
      // Background map calls are covered separately; these assertions target tutor turns.
      if(prompt.startsWith('【学习地图后台整理】'))return Response.json({choices:[{message:{content:'{}'}}]});
      if(isPlanPrompt(prompt))return Response.json({choices:[{message:{content:planReply()}}]});
      prompts.push(prompt);
      if (prompt.includes('Quick error marker') && failQuick) return new Response('',{status:401});
      let value;
      if (prompt.includes('你只扮演')) value = JSON.stringify({claim:'角色主张',premises:['准确前提'],evidence:['精准证据'],scope:'适用边界'});
      else if (prompt.includes('下面是同一题的几份')) value = JSON.stringify({
        agreement:true,consensus:[
          {point:'真实共识',refs:[{role:'discipline-physics',field:'evidence',index:0,quote:'精准证据'},{role:'discipline-mathematics',field:'premises',index:0,quote:'准确前提'}]},
          {point:'错误的单视角共识',refs:[{role:'discipline-mathematics',field:'claim',index:0,quote:'角色主张'}]},
        ],
      });
      else if (prompt.includes('你继续扮演')) value = '前一轮答案位置标记';
      else if (prompt.includes('你是整理者')) value = '讨论摘要';
      else if (prompt.includes('整理这条学习分支')) value = '已确认的分支摘要';
      else value = textBlock('本轮内容【资料:M-keep-1】');
      return Response.json({choices:[{message:{content:value}}]});
    },
  });
  t.after(async ()=>{await engine.close();await fs.rm(root,{recursive:true,force:true});});
  const request = (route,body,method=body===undefined?'GET':'POST') => fetch(engine.origin+route,{
    method,headers:{Origin:engine.origin,'Content-Type':'application/json'},...(body!==undefined?{body:JSON.stringify(body)}:{}),
  });
  const json = async (route,body,method) => {
    const response=await request(route,body,method);
    const data=await response.json();
    assert.ok(response.ok,JSON.stringify(data));
    return data;
  };
  const events = async (route,body) => (await (await request(route,body)).text()).trim().split('\n').map(JSON.parse);
  const complete = async (route,body) => {
    const rows=await events(route,body);
    assert.ok(rows.at(-1).done,JSON.stringify(rows));
    return rows.at(-1);
  };
  const write = async (file,value) => {
    await fs.mkdir(path.dirname(file),{recursive:true});
    await fs.writeFile(file,JSON.stringify(value));
  };
  let slug, discussionId;
  const question = (id,q,config={}) => complete('/'+slug+'/api/ask',{
    turns:[{content:q}],qa:{id,q},materialIds:[],...config,
  });

  await t.test('guided turns carry the latest goal and offline export reads the saved answer without a model call',async () => {
    ({slug}=await json('/api/new',{q:'初始目标',guided:true}));
    assert.equal(prompts.length,0);
    await question('initial','初始目标',{guideAction:'start'});
    assert.match(prompts.at(-1),/先独立解答当前问题[\s\S]*正常提问直接答全用户当轮的问题/);
    await question('hint','提示我',{guideAction:'hint'});
    assert.match(prompts.at(-1),/当前目标：初始目标[\s\S]*保留答案/);
    await question('goal','改变后的目标',{guideAction:'goal'});
    await question('next','下一步',{guideAction:'next'});
    assert.match(prompts.at(-1),/当前目标：改变后的目标[\s\S]*跳过当前检查点/);
    const before=prompts.length;
    const response=await request('/'+slug+'/api/answer-html?id=initial');
    assert.match(response.headers.get('content-disposition'),/attachment/);
    assert.match(await response.text(),/本轮内容/);
    assert.equal(prompts.length,before);
  });

  await t.test('discussion handoff freezes the source answer, exact location and only selected materials',async () => {
    const dir=path.join(root,slug);
    await write(path.join(dir,'materials','keep.json'),{id:'keep',title:'保留材料',text:'only-kept-material-marker',at:'2026-01-01'});
    await write(path.join(dir,'materials','omit.json'),{id:'omit',title:'取消勾选',text:'excluded-material-marker',at:'2026-01-02'});
    await write(path.join(dir,'data','qa','source.json'),{id:'source',q:'全部问题背景',at:'2025-01-01',blocks:[{t:'text',md:'点这一段；这是没有选中的完整回答正文。'}]});
    const start=prompts.length;
    const result=await complete('/api/discuss',{question:'请从物理学和数学讨论背景',mode:'levels',origin:{slug,qa:'source',quote:'点这一段',start:0,end:4,figure:0,step:2},materialIds:['keep']});
    discussionId=result.id;
    const rolePrompts=prompts.slice(start).filter(prompt=>prompt.includes('你只扮演'));
    assert.equal(rolePrompts.length,2);
    for(const prompt of rolePrompts) {
      assert.match(prompt,/全部问题背景[\s\S]*没有选中的完整回答正文/);
      assert.match(prompt,/【资料:M-keep-1｜[^】]+】\nonly-kept-material-marker/);
      assert.doesNotMatch(prompt,/excluded-material-marker/);
    }
    assert.deepEqual(result.map.consensus,[{
      point:'真实共识',ids:['discipline-physics','discipline-mathematics'],
      refs:[{role:'discipline-physics',field:'evidence',index:0,quote:'精准证据',start:0},{role:'discipline-mathematics',field:'premises',index:0,quote:'准确前提',start:0}],
    }]);
    const page=await (await request('/discuss/'+discussionId+'/')).text();
    assert.match(page,/only-kept-material-marker/);
    assert.doesNotMatch(page,/excluded-material-marker/);
  });

  await t.test('discussion quick sessions survive re-entry, retry and carry only the chosen session',async () => {
    const url='/api/discuss/quick-sessions?id='+discussionId;
    const base={discussionId,role:'discipline-physics',selection:'精准证据',sessionId:'a'};
    const failed=await events('/api/quicklearn',{...base,stream:true,question:'Quick error marker'});
    assert.equal(failed.at(-1).httpStatus,401);
    assert.equal((await json(url)).sessions[0].turns.length,0);
    failQuick=false;
    await complete('/api/quicklearn',{...base,stream:true,question:'Quick error marker'});
    await complete('/api/quicklearn',{...base,stream:true,question:'第二次追问'});
    await complete('/api/quicklearn',{...base,selection:'另一段',sessionId:'b',stream:true,question:'问题 B'});
    const saved=(await json(url)).sessions;
    assert.deepEqual(saved.find(s=>s.id==='a').turns.map(turn=>turn.question),['Quick error marker','第二次追问']);
    assert.equal(saved.find(s=>s.id==='b').turns.length,1);
    assert.match(prompts.at(-2),/【快速讲解历史】[\s\S]*Quick error marker/);
    const first=await json('/api/quicklearn/carry',{discussionId,sessionId:'a',slug,mode:'temporary'});
    const same=await json('/api/quicklearn/carry',{discussionId,sessionId:'a',slug,mode:'temporary'});
    assert.equal(first.qa,same.qa);
    const qa=(await json('/'+slug+'/api/doc?path=qa/'+first.qa)).data;
    assert.equal(qa.origin.discussionId,discussionId);
    assert.equal(qa.origin.role,'discipline-physics');
    assert.equal(qa.retention,'temporary');
    await json(url+'&session=b',undefined,'DELETE');
    assert.deepEqual((await json(url)).sessions.map(s=>s.id),['a']);
  });

  await t.test('summary preview is separate from accepting and stays in context beyond five turns',async () => {
    const dir=path.join(root,slug);
    await write(path.join(dir,'data','qa','branch-a.json'),{
      id:'branch-a',thread:'source-branch',q:'早期关键问题',at:'2025-03-01',retention:'kept',anchor:{qa:'source',text:'点这一段',start:0,end:4},blocks:[{t:'text',md:'earlier-key-branch-marker'}],
    });
    await write(path.join(dir,'data','qa','branch-b.json'),{
      id:'branch-b',thread:'source-branch',q:'最近一问',at:'2025-04-01',blocks:[{t:'text',md:'另一轮回答'}],
    });
    await question('branch-memory','巩固更早的分支结论');
    assert.match(prompts.at(-1),/earlier-key-branch-marker/);
    const preview=await json('/api/branch/summary',{slug,thread:'source-branch'});
    assert.match(prompts.at(-1),/earlier-key-branch-marker/);
    assert.equal((await json('/'+slug+'/api/col?col=qa')).docs.some(q=>q.data.kind==='learning-summary'),false);
    const accepted=await json('/api/branch/accept',{slug,draftId:preview.draftId});
    assert.equal((await json('/api/branch/accept',{slug,draftId:preview.draftId})).qa,accepted.qa);
    const card=(await json('/'+slug+'/api/doc?path=qa/'+accepted.qa)).data;
    assert.equal(card.origin.sourceQa,'source');
    assert.equal(card.origin.branchThread,'source-branch');
    for (let i=0;i<6;i++) await question('later-'+i,'后续问题 '+i);
    assert.match(prompts.at(-1),/已确认的分支摘要/);
    assert.doesNotMatch(prompts.at(-1),/Quick error marker/);
  });

  await t.test('role followups and regenerated summaries include recent history; discussion list searches and pages',async () => {
    await json('/api/followup',{id:discussionId,role:'discipline-physics',question:'首个追问标记'});
    await json('/api/followup',{id:discussionId,role:'discipline-physics',question:'接着上一轮'});
    assert.match(prompts.at(-1),/首个追问标记[\s\S]*前一轮答案位置标记/);
    await json('/api/discuss/summary',{id:discussionId,regenerate:true});
    assert.match(prompts.at(-1),/首个追问标记[\s\S]*接着上一轮/);
    for(let i=0;i<30;i++)await write(path.join(root,'discussions','old-'+i+'.json'),{
      id:'old-'+i,question:'旧讨论搜索 '+i,createdAt:'2020-01-01',mode:'cross',statements:[],
    });
    const page=await json('/api/discussions?page=2');
    assert.equal(page.total,31);
    assert.equal(page.discussions.length,7);
    const hit=await json('/api/discussions?q='+encodeURIComponent('旧讨论搜索 29'));
    assert.equal(hit.discussions[0].id,'old-29');
  });
});

test('moderator references must resolve to actual statement fields',() => {
  const statements=[{id:'a',evidence:['真实证据']},{id:'b',claim:'主张'}];
  const map=asMap({agreement:true,consensus:[{point:'错误共识',refs:[{role:'a',field:'evidence',index:0,quote:'真实证据'},{role:'b',field:'evidence',index:9,quote:'不存在的依据'}]}]},['a','b'],statements);
  assert.deepEqual(map.consensus,[]);
  assert.equal(map.agreement,false);
});

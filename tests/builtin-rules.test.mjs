import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {startLearningEngine} from '../src/engine/serve.mjs';
import {disciplineSelectionPrompt,explicitDisciplineIds,filterDisciplineIds,rolesFor,followupPerspectivePrompt,followupAdditions} from '../src/engine/perspectives.mjs';
const answer=text=>new Response(JSON.stringify({choices:[{message:{content:text}}]}),{headers:{'Content-Type':'application/json'}});
const read=file=>fs.readFile(new URL('../'+file,import.meta.url),'utf8');

test('built-in rule documents stay short and keep the core rules',async()=>{
  const summary=await read('src/prompts/learning-summary.md'),medical=await read('src/prompts/medical-safety.md'),presentation=await read('src/prompts/response-presentation.md');
  assert.ok(summary.length<2000,'学习与摘要规则应控制在两千字以内，实际 '+summary.length);
  assert.ok(medical.length<1500,'医科安全规则应控制在一千五百字以内，实际 '+medical.length);
  assert.ok(presentation.length<1200,'正文表达规则应控制在一千二百字以内，实际 '+presentation.length);
  assert.match(summary,/先定问题所属的主要学科/);
  assert.match(summary,/牵强就不写/);
  assert.match(medical,/以下内容由 AI 生成，可能存在错误或遗漏/);
  assert.match(medical,/不属于此类，直接按原任务回答，不加声明/);
  const files=(await fs.readdir(new URL('../src/prompts/',import.meta.url))).filter(name=>name.startsWith('discipline-'));
  assert.ok(files.length>=25);
  for(const file of files){
    const text=await read('src/prompts/'+file);
    assert.ok(!/^\s*\d+[.、]\s/m.test(text),file+' 不应再有逐条分析流程');
  }
});

test('every model call carries the short built-in rules in the system prompt',async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'yiwen-builtin-'));const systems=[];
  const engine=await startLearningEngine({root,port:0,provider:{config:()=>({baseUrl:'https://fake.test/v1',model:'fake',apiKey:'synthetic'})},fetcher:async(_u,o)=>{
    const body=JSON.parse(o.body);systems.push(body.messages[0].content);
    const p=body.messages.at(-1).content;
    if(p.startsWith('从以下理科课程'))return answer(JSON.stringify({disciplineIds:['discipline-physics']}));
    if(p.startsWith('只从物理分科文档'))return answer(JSON.stringify({branchIds:[]}));
    if(p.includes('你只扮演'))return answer(JSON.stringify({claim:'物理的实质观点'}));
    if(p.includes('主持人'))return answer(JSON.stringify({recap:'主持人整理'}));
    return answer('{}');
  }});
  t.after(async()=>{await engine.close();await fs.rm(root,{recursive:true,force:true});});
  const response=await fetch(engine.origin+'/api/discuss',{method:'POST',headers:{Origin:engine.origin,'Content-Type':'application/json'},body:JSON.stringify({mode:'levels',question:'量子力学怎么理解？'})});
  const rows=(await response.text()).trim().split('\n').map(JSON.parse);
  assert.equal(rows.at(-1).done,true,JSON.stringify(rows.at(-1)));
  assert.ok(systems.length>=3,'应至少有筛选、发言和主持人三次调用，实际 '+systems.length);
  for(const system of systems){
    assert.match(system,/# 学习与摘要规则/);
    assert.match(system,/# 医科安全规则/);
    assert.match(system,/# 正文表达与公式排版/);
    assert.ok(system.length<4000,'系统提示词应保持简短，实际 '+system.length);
  }
});

test('high-low and multi-perspective modes keep their discipline documents apart',()=>{
  const technical=['discipline-mathematics','discipline-physics','discipline-chemistry','discipline-biology','discipline-computing-engineering','discipline-electronic-engineering','discipline-mechanical-engineering','discipline-materials-engineering'];
  const humanistic=['discipline-law','discipline-economics','discipline-medicine'];
  const branches=disciplineSelectionPrompt('什么是AI？'),levels=disciplineSelectionPrompt('什么是AI？','','levels');
  for(const id of technical){assert.ok(!branches.includes(id),'多视角目录不应包含 '+id);assert.ok(levels.includes(id),'高低维目录应包含 '+id);}
  for(const id of humanistic){assert.ok(branches.includes(id),'多视角目录应包含 '+id);assert.ok(!levels.includes(id),'高低维目录不应包含 '+id);}
  const question='从物理学、计算机与信息工程和法学角度看';
  assert.deepEqual(explicitDisciplineIds(question,'branches'),['discipline-law']);
  assert.deepEqual(explicitDisciplineIds(question,'levels'),['discipline-physics','discipline-computing-engineering']);
  assert.deepEqual(filterDisciplineIds(['discipline-physics','discipline-law'],'branches'),['discipline-law']);
  assert.deepEqual(filterDisciplineIds(['discipline-physics','discipline-law'],'levels'),['discipline-physics']);
  for(const role of rolesFor('branches',question))assert.ok(!technical.includes(role.disciplineId),'多视角回退不应选到 '+role.disciplineId);
  for(const role of rolesFor('levels',question))assert.ok(technical.includes(role.disciplineId),'高低维回退应选到理工科，实际 '+role.disciplineId);
  assert.deepEqual(followupAdditions({disciplineIds:['discipline-biology','discipline-law'],adhoc:[]},{mode:'branches'}).disciplines,['discipline-law']);
  assert.deepEqual(followupAdditions({disciplineIds:['discipline-biology','discipline-law'],adhoc:[]},{mode:'levels'}).disciplines,['discipline-biology']);
  assert.ok(!followupPerspectivePrompt('有没有生物视角？',{mode:'branches'}).includes('discipline-biology'));
  assert.ok(followupPerspectivePrompt('有没有生物视角？',{mode:'levels'}).includes('discipline-biology'));
});

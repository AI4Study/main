
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {startLearningEngine} from '../src/engine/serve.mjs';

const fixtures=[
  {
    id:'physics', slug:'lesson', order:'concrete',
    question:'为什么大小一样的两杯水，初温不同，冷却快慢不同？用同一实验解释趋势，也说清公式何时适用。',
    paragraphs:[
      '先区分温度高低与降温速度。两杯水放进同一恒温房间，水温越偏离室温，初始降温通常越快。',
      '把杯、室温和水量固定。水的温度变化由每秒流失的热量和热容量共同决定。',
      '在传热系数近似恒定、水内部温度均匀的条件下，牛顿冷却模型给出降温速率与温差成正比。',
      '可比较两杯水同一时刻的温差和温度斜率。蒸发显著或空气流速变化时，要重新检验模型。',
    ],
  },
  {
    id:'humanities', slug:'lesson', order:'overview', action:'next',
    question:'用一个虚构的公共阅览室，解释公平和效率在安静席位分配中何时冲突，比较可用的制度。',
    paragraphs:[
      '公平与效率是否冲突，取决于怎样衡量使用收益、进入机会和被长期排除的代价。',
      '假设阅览室只有一排隔音座位。先到先得能节约管理成本，但固定早班人群会占据大部分机会。',
      '按时段预约让需求较强的人提前安排；给临时访客保留部分座位能兼顾访问机会。',
      '比较两种制度时，同步记录席位闲置和不同群体反复预约失败的情况。长期互相排斥与偶然排队应分开。',
    ],
  },
  {
    id:'long', slug:'legacy', order:'abstract',
    question:'讲清如何从虚构的港口档案比较两镇的变化。先给框架，再逐项讲证据限制，最后说明哪些结论可以成立。',
    paragraphs:[
      '核心是区分港口实际活动和档案记录习惯，避免把同一份账本同时当成原因和结果。',
      ...Array.from({length:36},(_,i)=>'档案核对记录 '+(i+1)+'。按同一口径登记时间范围、记录者和遗漏项。'),
      '尾段：先比较共同年份和共同业务，再用独立资料复核。只有两个来源一致的差异才足以继续追问机制。',
    ],
  },
  {
    id:'short', slug:'lesson', order:'concrete',
    question:'汽化是什么？一句话。',
    paragraphs:['汽化是物质从液态变成气态的过程。'],
  },
  {
    id:'hint', slug:'lesson', action:'hint', order:'concrete',
    question:'先只给一条提示，让我自己解释两杯水的冷却。',
    paragraphs:['先比较两杯水各自离室温有多远，再猜哪杯最初散热快。'],
  },
  {
    id:'reading', slug:'reading', order:'concrete',
    question:'按选中的材料解释这句话。',
    paragraphs:['作者说的是观测口径发生变化。'],
  },
];

test('extension answers vary with the actual question and keep complete long replies through save and reopen',async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'yiwen-extension-quality-'));
  let engine;
  t.after(async()=>{
    await engine?.close();
    await fs.rm(root,{recursive:true,force:true,maxRetries:5,retryDelay:50});
  });
  for(const [slug,extra] of [
    ['lesson',{guided:true}],
    ['legacy',{}],
    ['reading',{reading:{id:'fixture',ext:'txt'}}],
  ]){
    await fs.mkdir(path.join(root,slug));
    await fs.writeFile(path.join(root,slug,'topic.json'),JSON.stringify({slug,title:'合成课堂',...extra}));
  }
  const prompts=new Map();
  engine=await startLearningEngine({
    root,port:0,provider:{config:()=>({baseUrl:'https://fixture.invalid/v1',model:'fixture',apiKey:'synthetic'})},
    fetcher:async (url,options)=>{
      assert.equal(new URL(url).hostname,'fixture.invalid');
      const payload=JSON.parse(options.body);
      const prompt=payload.messages.at(-1).content;
      const question=prompt.split('【他现在问】\n').at(-1).split('\n')[0];
      const fixture=fixtures.find(item=>item.question===question);
      if(!fixture)return Response.json({choices:[{message:{content:'{}'}}]});
      prompts.set(fixture.id,{prompt,payload});
      const blocks=fixture.paragraphs.map(md=>({t:'text',md}));
      if(fixture.id==='physics')blocks.push({t:'guide',bridge:'接着检验模型假设',options:[{
        label:'比较空气流速不同的两个实验条件',description:'沿用同一实验，判断是否还能使用恒定系数。',prompt:'空气流速变化时怎样重新检验？',action:'next',
      }]});
      return Response.json({choices:[{message:{content:blocks.map(block=>JSON.stringify(block)).join('\n')}}]});
    },
  });
  const orderLabels={concrete:'由特殊到一般',abstract:'由一般到特殊',overview:'总分结合'};
  for(const fixture of fixtures){
    const route=engine.origin+'/'+fixture.slug+'/api/';
    const qa={id:fixture.id};
    const url=route+'ask';
    const response=await fetch(url,{method:'POST',headers:{Origin:engine.origin,'Content-Type':'application/json'},
      body:JSON.stringify({question:fixture.question,qa,order:fixture.order,guideAction:fixture.action})});
    assert.ok(response.ok,fixture.id);
    const end=(await response.text()).trim().split('\n').map(JSON.parse).at(-1);
    assert.equal(end.done,true,JSON.stringify(end));
    assert.deepEqual(end.blocks.map(block=>block.md),fixture.paragraphs,fixture.id);
    const saved=(await(await fetch(route+'doc?path=qa/'+fixture.id)).json()).data;
    assert.deepEqual(saved.blocks,end.blocks,fixture.id);
    const {prompt,payload}=prompts.get(fixture.id);
    assert.ok(!Object.hasOwn(payload,'max_tokens'),fixture.id);
    if(fixture.id==='reading'){
      assert.doesNotMatch(prompt,/【延伸正文】/);
      continue;
    }
    assert.ok(prompt.includes(orderLabels[fixture.order]),fixture.id);
    assert.match(prompt,/只输出 JSON 行/);
    if(fixture.id==='hint'){
      assert.match(prompt,/只给一条能操作的提示.*暂不揭晓/);
      assert.doesNotMatch(prompt,/【延伸正文】|【延伸配图】/);
      continue;
    }
    assert.match(prompt,/【延伸正文】.*统领下文的核心问题/);
    assert.match(prompt,/关键推导或论证.*贯穿同一个例子.*连接已学知识/);
    assert.match(prompt,/简单问题简洁直答/);
    assert.doesNotMatch(prompt,/四大基本子空间|SVD|总共七段|文字可控制在四句|推进一个可完成的小目标/);
    if(fixture.id==='physics')assert.equal(end.guideOptions[0].prompt,'空气流速变化时怎样重新检验？');
    if(fixture.id==='humanities')assert.match(prompt,/本轮动作：next.*\n.*讲清当轮提出的问题/);
    if(fixture.id==='long'){
      const html=await(await fetch(route+'answer-html?id=long')).text();
      assert.match(html,/只有两个来源一致的差异才足以继续追问机制/);
    }
  }
});


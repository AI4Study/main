import test from 'node:test';
import assert from 'node:assert/strict';
import {isPlanPrompt,planReply,planResponse} from './plan-helper.mjs';

import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import vm from 'node:vm';
import {complete} from '../src/core/provider.mjs';
import {startLearningEngine} from '../src/engine/serve.mjs';
import {FileStore} from '../src/core/files.mjs';
import {readDocument} from '../src/core/document-reading.mjs';
import {scanModelObjects} from '../src/core/model-output.mjs';
import {guideOptions,guidedInstruction} from '../src/engine/learning-workflow.mjs';
const config={baseUrl:'https://fixture.invalid/v1',apiKey:'synthetic',model:'fixture'};
const sse=packets=>new Response(packets.map(p=>'data: '+JSON.stringify(p)+'\n\n').join('')+'data: [DONE]\n\n',{headers:{'Content-Type':'text/event-stream'}});
async function temp(t){const root=await fs.mkdtemp(path.join(os.tmpdir(),'yiwen-v13-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));return root;}

test('real-model TeX escape mistakes preserve guided choices and display equations without corrupting matrices',async()=>{
 const raw=String.raw`{"t":"text","md":"合法的第一段。"}
{"t":"guide","bridge":"沿着刚才的误差继续：","options":[{"label":"计算 \(100\,\mu s\) 时的误差","description":"用同一电路核对近似条件。","prompt":"重新计算误差。"}]}`;
 const parsed=scanModelObjects(raw);assert.equal(parsed.length,2);assert.equal(guideOptions(parsed).options.length,1);
 assert.equal(scanModelObjects('{"t":"text","md":"未闭合"').length,0);
 const browser=vm.createContext({console,DOMPurify:{sanitize:html=>html}});browser.window=browser;
 for(const name of ['vendor/marked.min.js','vendor/katex/katex.min.js','math.js'])vm.runInContext(await fs.readFile(new URL('../src/engine/'+name,import.meta.url),'utf8'),browser);
 const escaped=String.raw`\\tau=RC=1\\,\\mathrm{ms}`;
 const html=browser.StudyMath.formula(escaped,true,escaped);assert.doesNotMatch(html,/math-fallback/);assert.match(html,/application\/x-tex">\\tau=RC=1\\,\\mathrm\{ms\}/);
 const matrix=String.raw`\begin{matrix}a&b\\c&d\end{matrix}`;
 assert.equal(browser.StudyMath.formula(matrix,true,matrix),browser.katex.renderToString(matrix,{displayMode:true,throwOnError:true,trust:false,strict:'ignore',maxSize:20,maxExpand:500}));
});
function pdf(count){
 const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids ['+Array.from({length:count},(_,i)=>(3+i*2)+' 0 R').join(' ')+'] /Count '+count+' >>'];
 for(let i=0;i<count;i++)objects.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Contents '+(4+i*2)+' 0 R >>','<< /Length 0 >>\nstream\n\nendstream');
 let raw='%PDF-1.4\n';const offsets=objects.map((o,i)=>{const at=Buffer.byteLength(raw);raw+=(i+1)+' 0 obj\n'+o+'\nendobj\n';return at;});const at=Buffer.byteLength(raw);
 raw+='xref\n0 '+(objects.length+1)+'\n0000000000 65535 f \n'+offsets.map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size '+(objects.length+1)+' /Root 1 0 R >>\nstartxref\n'+at+'\n%%EOF';return Buffer.from(raw);
}

test('provider reasoning is a separate stream and Responses summaries are labeled without polluting the answer',async()=>{
 for(const protocol of ['chat','responses']){
  const received=[],delta=[];
  const packets=protocol==='chat'?[{choices:[{delta:{reasoning_content:'先核对题设'}}]},{choices:[{delta:{reasoning_content:'与单位。'}}]},{choices:[{delta:{content:'正式答案'}}]},{choices:[{delta:{},finish_reason:'stop'}]}]:[
   {type:'response.reasoning_summary_text.delta',delta:'接口摘要'},
   {type:'response.output_text.delta',delta:'正式答案'},{type:'response.completed'}];
  const text=await complete({...config,protocol},{user:'算 RC 时间常数',onReasoning:(text,kind)=>received.push({text,kind}),onDelta:text=>delta.push(text)},async()=>sse(packets));
  assert.equal(text,'正式答案');assert.equal(delta.join(''),'正式答案');
  assert.equal(received.map(r=>r.text).join(''),protocol==='chat'?'先核对题设与单位。':'接口摘要');
  assert.equal(received[0].kind,protocol==='chat'?'reasoning':'summary');
 }
 const nonstream=[];
 const text=await complete({...config,protocol:'responses'},{user:'问题',onReasoning:(text,kind)=>nonstream.push({text,kind})},async()=>Response.json({output:[{type:'reasoning',content:[{type:'reasoning_text',text:'不能混入正文'}]},{type:'message',content:[{type:'output_text',text:'答案'}]}]}));
 assert.equal(text,'答案');assert.equal(nonstream[0].text,'不能混入正文');assert.equal(nonstream[0].kind,'reasoning');
});

test('actual learning tasks stream and save expandable reasoning independently of Markdown and next-step choices',async t=>{
 const root=await temp(t);await fs.mkdir(path.join(root,'lesson'));await fs.writeFile(path.join(root,'lesson/topic.json'),JSON.stringify({schema:2,slug:'lesson',title:'RC 电路',guided:true}));
 const engine=await startLearningEngine({root,port:0,provider:{config:()=>config},fetcher:async(_u,o)=>{
  const body=JSON.parse(o.body);if(isPlanPrompt(body.messages.at(-1).content))return planResponse();assert.match(body.messages[0].content,/核心公式|独立.*数学块/);
  return sse([{choices:[{delta:{reasoning_content:'核对 R、C 的单位。'}}]},{choices:[{delta:{content:JSON.stringify({t:'text',md:'时间常数是\n\n$$\n\\tau=RC=1\\,\\mathrm{ms}\n$$\n\n增大电阻会减慢充电。'})+'\n'+JSON.stringify({t:'guide',bridge:'电阻改变速度，也就改变同一时刻的电压；可以接着比较：',options:[{label:'把电阻增大一倍，比较同一时刻的电压',description:'固定电容与电源，用 t=1 ms 的电压算出速度差异。',prompt:'请把电阻增大一倍并比较 t=1 ms 的电压。'}]})}}]},{choices:[{delta:{},finish_reason:'stop'}]}]);
 }});t.after(()=>engine.close());
 const response=await fetch(engine.origin+'/lesson/api/ask',{method:'POST',headers:{Origin:engine.origin,'Content-Type':'application/json'},body:JSON.stringify({question:'R=10kΩ，C=100nF 的时间常数？',qa:{id:'example'}})});
 const events=(await response.text()).trim().split('\n').map(JSON.parse);
 assert.ok(events.some(e=>e.reasoningDelta));const end=events.at(-1);assert.equal(end.done,true);assert.match(end.blocks[0].md,/\$\$\n/);assert.match(end.guideBridge,/电阻/);assert.match(end.guideOptions[0].description,/1 ms/);
 const saved=JSON.parse(await fs.readFile(path.join(root,'lesson/data/qa/example.json')));assert.equal(saved.reasoning.text,'核对 R、C 的单位。');assert.doesNotMatch(saved.blocks[0].md,/核对 R/);
 const replay=await(await fetch(engine.origin+'/api/tasks/'+saved.taskId+'/stream')).text();assert.match(replay,/"reasoning":/);assert.match(replay,/核对 R/);
});

test('multi-page visual reading checkpoints, resumes after failure and retrieves a later page by text or number',async t=>{
 const root=await temp(t),files=new FileStore(root);const record=files.uploadBytes('library','scan.pdf',pdf(9));await files.parse('library',record.id,{}).done;
 const calls=[];let fail=true;
 const read=async({images,prompt})=>{
  assert.equal(images.length,1);const page=Number(prompt.match(/第 (\d+) 页/)[1]);calls.push(page);
  if(page===5&&fail)throw Error('模拟限流');
  return {model:'fixture-vision',text:page===9?'后部证据：zeolite 生长曲线的纵轴单位为 mmol/L。':'第 '+page+' 页原文表格。'};
 };
 await assert.rejects(readDocument({files,scope:'library',id:record.id,all:true,read}),/限流/);
 assert.deepEqual(Object.keys(files.get('library',record.id).parsed.ocr.pages),['1','2','3','4']);
 fail=false;
 const resumed=await readDocument({files,scope:'library',id:record.id,all:true,read});
 assert.deepEqual(resumed.reusedUnits,[1,2,3,4]);assert.deepEqual(resumed.readUnits,[5,6,7,8,9]);assert.equal(calls.filter(n=>n===1).length,1);
 const context=await files.prepareContext([{id:record.id}],'zeolite 生长曲线');assert.equal(context.used[0].units[0].index,9);assert.match(context.text,/mmol\/L/);assert.equal(context.used[0].units[0].ocr,true);
 const exact=await files.prepareContext([{id:record.id}],'第 9 页');assert.deepEqual(exact.used[0].units.map(u=>u.index),[9]);
 await files.parse('library',record.id,{}).done;
 assert.match(files.get('library',record.id).parsed.units[8].text,/zeolite/);
 const repeat=await readDocument({files,scope:'library',id:record.id,all:true,read});assert.equal(repeat.readUnits.length,0);
 await assert.rejects(readDocument({files,scope:'library',id:record.id,units:[10],read}),/不存在/);
});

test('detailed learning choices preserve their bridge, descriptions and actionable question',()=>{
 const value=guideOptions([{t:'guide',bridge:'电阻决定速度，接着比较条件变化：',options:[{label:'把电阻增大一倍，看看电压怎样变化',description:'固定电源和电容，在同一时刻计算电压并比较。',prompt:'把电阻增大一倍，在 t=1 ms 比较电压。'}]}]);
 assert.match(value.bridge,/电阻/);assert.match(value.options[0].description,/固定/);assert.match(value.options[0].prompt,/t=1 ms/);
 const prompt=guidedInstruction('hint','条件概率');assert.match(prompt,/提示阶段的选项不能/);assert.match(prompt,/不为后面的选项故意把答案留一半/);
});

test('API settings close only after a successful save or connection, never on initial paint or failed tests',async()=>{
 const source=await fs.readFile(new URL('../src/desktop/provider-form.js',import.meta.url),'utf8');
 const fields=Object.fromEntries(['baseUrl','model','apiKey','protocol','reasoningEffort','timeoutSeconds'].map(name=>[name,{value:name==='timeoutSeconds'?'600':name==='model'?'fixture':'fixture',addEventListener(){}}]));
 const listeners={},buttons=()=>({textContent:'',addEventListener(name,fn){this[name]=fn;}}),connect=buttons(),clear=buttons(),note={};let saved=0,fail=false;
 const form={isConnected:true,elements:[],querySelector:selector=>fields[selector.slice(1)],querySelectorAll:()=>[],addEventListener:(name,fn)=>listeners[name]=fn,reportValidity:()=>true};
 const window={};vm.runInNewContext(source,{window,document:{dispatchEvent(){}},CustomEvent:class{},setTimeout,clearTimeout,fetch:async(url,options)=>({ok:true,json:async()=>url.endsWith('/models')?{models:['fixture']}:url.endsWith('/test')?{ok:!fail,settings:{keySet:true,model:'fixture'},message:'模拟失败'}:{keySet:true,model:'fixture',baseUrl:'https://fixture.invalid',timeoutSeconds:600}})});
 const controller=window.VibeConnection.mount({form,fields:Object.fromEntries(Object.keys(fields).map(name=>[name,name])),saveButton:buttons(),connectButton:connect,clearButton:clear,note,onSaved:()=>saved++});
 await controller.load();assert.equal(saved,0);
 await listeners.submit({preventDefault(){}});assert.equal(saved,1);
 fail=true;await connect.click();assert.equal(saved,1);assert.match(note.textContent,/连接失败/);
 fail=false;await connect.click();assert.equal(saved,2);
});


test('explicit maintainer evaluation uses only three synthetic calls and never writes credentials or reasoning',async t=>{
 const {evaluateLearning}=await import('../src/desktop/evaluate-learning.mjs');const root=await temp(t);let calls=0;
 const result=await evaluateLearning({root,config,fetcher:async(_url,options)=>{const body=JSON.parse(options.body);if(isPlanPrompt(body.messages.at(-1).content))return planResponse();calls++;const content=Array.isArray(body.messages.at(-1).content)?'图表单位 min 与 mmol/L，蓝点17，ZETA-317':JSON.stringify({t:'text',md:'公式里的 \"x\" 与 {条件}：\n$$x=1$$' })+'\n'+JSON.stringify({t:'guide',bridge:'接着比较条件：',options:[{label:'比较相邻条件的变化',description:'固定其他量，通过一个具体例子解释。',prompt:'比较条件变化。'}]});return Response.json({choices:[{message:{content,reasoning_content:'UNEXPORTED-REASONING'}}]});}});
 assert.equal(calls,3);assert.deepEqual(result,{cases:3,completed:3});const report=await fs.readFile(path.join(root,'results.json'),'utf8');assert.doesNotMatch(report,/synthetic|UNEXPORTED-REASONING/);assert.match(report,/reference/);const parsed=JSON.parse(report);assert.equal(parsed.cases[0].format.textBlocks,1);assert.equal(parsed.cases[0].format.displayFormula,true);assert.equal(parsed.cases[0].format.hasDetailedChoices,true);
});

test('formatting evaluation uses synthetic learning tasks and avoids audit calls for concept examples',async t=>{
 const {evaluateFormatting}=await import('../src/desktop/evaluate-learning.mjs'),root=await temp(t);let calls=0;
 const result=await evaluateFormatting({root,config,fetcher:async(_url,options)=>{
  calls++;const body=JSON.parse(options.body),prompt=body.messages.at(-1).content;
  if(isPlanPrompt(prompt))return planResponse();
  const content=prompt.includes('【待核对问题与回答')?JSON.stringify({t:'numerical-audit',applicable:false,checks:[],issues:[]}):JSON.stringify({t:'text',md:'**BCD（概念）**和矩阵示例。\n\n$$x=1$$'});
  return Response.json({choices:[{message:{content,reasoning_content:'UNEXPORTED-THOUGHT'}}]});
 }});
 assert.equal(result.cases,4);assert.equal(result.completed,4);assert.equal(calls,10);
 const text=await fs.readFile(path.join(root,'formatting-results.json'),'utf8'),report=JSON.parse(text);
 assert.equal(report.cases.find(c=>c.id==='bcd').calls,2);assert.equal(report.cases.find(c=>c.id==='matrix').calls,2);
 assert.doesNotMatch(text,/synthetic|UNEXPORTED-THOUGHT/);
});

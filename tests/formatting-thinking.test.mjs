import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';

async function renderer(){
 const browser=vm.createContext({DOMPurify:{sanitize:html=>html}});browser.window=browser;
 for(const name of ['vendor/marked.min.js','vendor/katex/katex.min.js','math.js'])vm.runInContext(await fs.readFile(new URL('../src/engine/'+name,import.meta.url),'utf8'),browser);
 return browser.StudyMath;
}
test('engineering and medical formula fixtures render alongside Chinese emphasis',async t=>{
 const math=await renderer();
 const fixtures=[
  ['RC充电',String.raw`电压为\n\n$$v_C(t)=V_s\left(1-e^{-t/(RC)}\right)$$`],
  ['条件概率',String.raw`\[P(D\mid +)=\frac{0.99\times0.01}{0.99\times0.01+0.05\times0.99}\]`],
  ['矩阵',String.raw`$$\begin{pmatrix}1&2\\3&4\end{pmatrix}$$`],
  ['多行推导',String.raw`$$\begin{aligned}\tau&=RC\\v_C&=V_s(1-e^{-t/\tau})\end{aligned}$$`],
  ['指数与单位',String.raw`$k_B=1.380649\times10^{-23}\,\mathrm{J/K}$`],
  ['复变函数',String.raw`$\frac{1}{\Gamma(z)}=ze^{\gamma z}\prod_{n=1}^{\infty}\left(1+\frac{z}{n}\right)e^{-z/n}$`],
  ['CJK加粗和行内公式',String.raw`**条件（见 $x^{2}$）**成立。`],
  ['公式紧接正文',String.raw`公式$$x^2+y^2=z^2$$和结论。`],
 ];
 for(const [name,source] of fixtures)await t.test(name,()=>{const html=math.markdown(source.replaceAll('\\n','\n'));assert.match(html,/class="katex"/);assert.doesNotMatch(html,/math-fallback/);if(name.startsWith('CJK'))assert.match(html,/<strong>/);});
});
test('Chinese bracket boundaries render bold without changing code, escaped delimiters or standard emphasis',async()=>{
 const math=await renderer();
 for(const text of ['**BCD（二进制编码的十进制数）**在每个十进制位使用四位。','这里**（重要条件）**成立。','所以 8 位补码可表示 **−128～127**。','**代码 `**`**与中文。'])assert.match(math.markdown(text),/<strong>/,text);
 const source='`**BCD（中文）**` 与 \\*\\*字面星号\\*\\*，还有 ***重要***。\n\n```tex\n\\frac{a}{b}\n**不是加粗**\n```';
 const html=math.markdown(source);assert.match(html,/<code>\*\*BCD（中文）\*\*<\/code>/);assert.match(html,/\*\*字面星号\*\*/);assert.match(html,/<em><strong>重要<\/strong><\/em>/);assert.match(html,/\*\*不是加粗\*\*/);assert.doesNotMatch(html,/katex/);
 assert.match(math.markdown('$\\unknowncommand{x}$'),/公式未渲染/);
});
test('expanded reasoning follows the latest streamed text and scrolls to bottom when reopened',async()=>{
 let toggle;const browser=vm.createContext({window:{},setInterval(){},document:{addEventListener:(name,fn)=>{if(name==='toggle')toggle=fn;}}});
 vm.runInContext(await fs.readFile(new URL('../src/engine/thinking.js',import.meta.url),'utf8'),browser);
 const pre={textContent:'旧内容',scrollTop:0,scrollHeight:900},source={};const details={open:true,matches:selector=>selector==='.model-reasoning',querySelector:selector=>selector==='pre'?pre:source};
 browser.window.ThinkingStatus.updateReasoningText(details,{text:'追加后的思考',kind:'public-summary'});assert.equal(pre.textContent,'追加后的思考');assert.equal(pre.scrollTop,900);
 pre.scrollTop=0;toggle({target:details});assert.equal(pre.scrollTop,900);
 const summary={text:'公开摘要 <script>',kind:'public-summary'};
 assert.match(browser.window.ThinkingStatus.reasoningHTML(summary,null,{started:1}),/<details[^>]+ open>/);
 assert.match(browser.window.ThinkingStatus.reasoningHTML(summary,null,{started:1,phase:'正在接收正文'}),/<details[^>]+ open>/);
 const collapsed=browser.window.ThinkingStatus.reasoningHTML(summary,null);
 assert.doesNotMatch(collapsed,/<details[^>]+ open>/);assert.match(collapsed,/&lt;script&gt;/);
 assert.equal(browser.window.ThinkingStatus.reasoningHTML({text:'私有推理',kind:'reasoning'},null),'');
 const html=browser.window.ThinkingStatus.reasoningHTML(null,{status:'checked',checks:[{ok:true}]},{started:Date.now(),phase:'正在复算关键数值'});
 assert.match(html,/data-thinking/);assert.doesNotMatch(html,/思考概要/);assert.match(html,/正在复算/);assert.doesNotMatch(html,/class="numerical-audit|<li>/);
});

test('a final learning event containing audit metadata completes instead of being discarded as progress',async()=>{
 const template=await fs.readFile(new URL('../src/engine/template.html',import.meta.url),'utf8'),start=template.indexOf('    async function sample(question, opts) {'),end=template.indexOf('\n    return { db, sample, files };',start);
 const text='{"t":"text","md":"2+2=4。"}',audit={status:'checked',checks:[]};
 const events=[{delta:text},{audit},{done:true,text,audit,reasoning:{text:'核对符号。'},blocks:[{t:'text',md:'2+2=4。'}]}];
 const ctx=vm.createContext({TextDecoder,fetch:async()=>new Response(events.map(e=>JSON.stringify(e)).join('\n')+'\n'),body:(method,data)=>({method,body:JSON.stringify(data)}),fail:(code,extra)=>Object.assign(Error(code),extra)});
 vm.runInContext(template.slice(start,end)+'\nglobalThis.readSample=sample;',ctx);
 const result=await ctx.readSample('计算2+2',{});assert.equal(result.text,text);assert.equal(result.audit.status,'checked');assert.equal(result.blocks[0].md,'2+2=4。');
});

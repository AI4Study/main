import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import {asStatement,moderatedMap} from '../src/engine/perspectives.mjs';

const compatible=String.raw`S=\{\mathbf{x}:A\mathbf{x}=\mathbf{b}\}\neq\varnothing
\iff\operatorname{rank}A=\operatorname{rank}[A\mid\mathbf{b}]`;
const paragraph='解集由特解与核空间的平移组成；相容条件需要比较系数矩阵和增广矩阵的秩。';
const longAnswer='### 解集与秩\n\n'+paragraph.repeat(20)+'\n\n$$\n'+compatible+'\n$$\n\n**适用条件**：有限维线性方程组。';
async function browser(){
 const b=vm.createContext({DOMPurify:{sanitize:html=>html}});b.window=b;
 for(const name of ['vendor/marked.min.js','vendor/katex/katex.min.js','math.js'])vm.runInContext(await fs.readFile(new URL('../src/engine/'+name,import.meta.url),'utf8'),b);
 return b;
}

test('discussion normalization preserves complete long Markdown and formulas in each readable field',()=>{
 const role={id:'discipline-mathematics',name:'数学'};
 const detail=paragraph.repeat(7)+'\n\n$$\n'+compatible+'\n$$';
 const s=asStatement(role,{claim:longAnswer,evidence:[detail],scope:detail});
 assert.equal(s.claim,longAnswer,'the old 750-character cap cut off a valid formula');
 assert.equal(s.evidence[0],detail,'the old 300-character cap cut off evidence');
 assert.equal(s.scope,detail);
 for(const mode of ['cross','levels'])assert.equal(moderatedMap(mode,{recap:longAnswer},[s]).recap,longAnswer);
 const huge=asStatement(role,{claim:'x'.repeat(1000000)});assert.ok(huge.claim.length<=20000,'untrusted model output remains bounded');
});

test('discussion speakers render block Markdown with source anchors rather than flattening paragraphs',async()=>{
 const b=await browser();
 const page=await fs.readFile(new URL('../src/engine/discuss.html',import.meta.url),'utf8');
 const start=page.indexOf('  function branchCard('),end=page.indexOf('  function showStatements(',start);
 vm.runInContext("const mode='levels',saved={reasoning:{}},esc=s=>s,arr=v=>Array.isArray(v)?v:[],SourceUI={dialogueText:s=>s||''};function branchShell(name,content){return content;}\n"+page.slice(start,end)+'\nglobalThis.renderCard=branchCard;',b);
 const html=b.renderCard({id:'math',name:'数学',claim:longAnswer,evidence:['### 证据\n\n- **前提**成立\n- 需检查边界'],scope:'范围说明'});
 assert.match(html,/<h[1-6]>解集与秩<\/h[1-6]>/);
 assert.match(html,/<ul>/);assert.match(html,/<strong>前提<\/strong>/);
 assert.match(html,/id="s-math-claim-0"/);assert.match(html,/id="s-math-evidence-0"/);
 assert.equal((html.match(/class="katex-display"/g)||[]).length,1);assert.doesNotMatch(html,/math-fallback/);
 assert.doesNotMatch(html,/<p[^>]*>\s*<div/);
});

test('unfinished display math is visibly identified without fabricating a repaired equation or consuming the next paragraph',async()=>{
 const b=await browser(),math=b.StudyMath;
 for(const opener of ['$$','\\[']){
  const source='相容性：\n\n'+opener+'\n'+compatible+'\n\n### 下一段\n\n**继续学习**';
  const html=math.markdown(source);assert.match(html,/公式不完整/);assert.match(html,/math-source/);assert.match(html,/<h[1-6]>下一段<\/h[1-6]>/);assert.match(html,/<strong>继续学习<\/strong>/);assert.doesNotMatch(html,/class="katex"/);
 }
 const literal=math.markdown('`$$` 和 `\\mathbf{x}` 是源码。\n\n```tex\n$$\nx^2\n```');
 assert.doesNotMatch(literal,/math-fallback|class="katex"/);
 const complete=math.markdown('$$\n'+compatible+'\n$$');assert.match(complete,/class="katex"/);assert.doesNotMatch(complete,/math-fallback/);
});

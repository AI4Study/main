import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import vm from 'node:vm';
import {zipSync,strToU8} from 'fflate';
import {createCanvas} from '@napi-rs/canvas';
import {FileStore} from '../src/core/files.mjs';

const zip=entries=>Buffer.from(zipSync(Object.fromEntries(Object.entries(entries).map(([name,data])=>[name,typeof data==='string'?strToU8(data):data]))));
const pixel=()=>{const canvas=createCanvas(20,12);canvas.getContext('2d').fillRect(0,0,20,12);return canvas;};
function bmp(){
 const data=Buffer.alloc(58);data.write('BM');data.writeUInt32LE(58,2);data.writeUInt32LE(54,10);data.writeUInt32LE(40,14);data.writeInt32LE(1,18);data.writeInt32LE(1,22);data.writeUInt16LE(1,26);data.writeUInt16LE(24,28);data.writeUInt32LE(4,34);return data;
}

test('common images, text encodings and OpenDocument files retain usable sources',async t=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'yiwen-file-compat-'));
 t.after(()=>fs.rm(root,{recursive:true,force:true}));
 const store=new FileStore(root);
 const cases=[
  ['image.png',pixel().toBuffer('image/png')],['image.jpg',pixel().toBuffer('image/jpeg')],['image.webp',pixel().toBuffer('image/webp')],
  ['image.gif',Buffer.from('R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw==','base64')],['image.bmp',bmp()],
  ['bom.txt',Buffer.from('\uFEFFUTF-8 中文')],['gb18030.txt',Buffer.from('d6d0cec4','hex')],
  ['data.csv',Buffer.from('项目,电压\nA,12V')],['notes.md',Buffer.from('# 课题\n\n学习笔记')],['data.json',Buffer.from('{"topic":"电路"}')],
  ['source.tex',Buffer.from('\\frac{1}{2}')],['index.html',Buffer.from('<h1>可读正文</h1><script>FORBIDDEN-SCRIPT</script><style>FORBIDDEN-STYLE</style>')],
  ['notes.odt',zip({'content.xml':'<office:document-content xmlns:office="office" xmlns:text="text"><office:body><text:p>第一段内容</text:p><text:p>第二段内容</text:p></office:body></office:document-content>'})],
  ['slides.odp',zip({'content.xml':'<office:document-content xmlns:office="office" xmlns:draw="draw" xmlns:text="text"><office:body><draw:page><text:p>第一张内容</text:p></draw:page><draw:page><text:p>第二张内容</text:p></draw:page></office:body></office:document-content>'})],
  ['sheet.ods',zip({'content.xml':'<office:document-content xmlns:office="office" xmlns:table="table" xmlns:text="text"><office:body><table:table><table:table-row><table:table-cell><text:p>单元格内容</text:p></table:table-cell></table:table-row></table:table></office:body></office:document-content>'})],
 ];
 for(const [name,bytes] of cases)await t.test(name,async()=>{
  const record=store.uploadBytes('library',name,bytes);
  const parsed=await store.parse('library',record.id,{}).done;
  const visual=/\.(png|jpg|webp|gif|bmp)$/.test(name);
  const ctx=await store.prepareContext([{id:record.id,vision:visual}],name.endsWith('.odp')?'第2张幻灯片':'');
  assert.equal(store.get('library',record.id).status,'ready');
  assert.deepEqual(await fs.readFile(store.asset('library',record.id,'original').file),bytes);
  if(visual){assert.equal(ctx.images.length,1);assert.match(ctx.images[0].url,/^data:image\/jpeg;base64,/);}
  else{assert.ok(ctx.used[0].units.length);assert.ok(parsed.characters>0);}
  if(name==='gb18030.txt')assert.equal(parsed.units[0].text,'中文');
  if(name==='index.html'){assert.match(ctx.text,/可读正文/);assert.doesNotMatch(ctx.text,/FORBIDDEN-/);}
  if(name==='slides.odp')assert.deepEqual(ctx.used[0].units.map(u=>u.index),[2]);
 });
});

test('DOCX embedded images keep relationship prefixes and package-absolute image targets',async t=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'yiwen-docx-compat-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
 const store=new FileStore(root);
 for(const target of ['media/picture.png','/word/media/picture.png','media/picture%20one.png'])await t.test(target,async()=>{
  const bytes=zip({'word/document.xml':'<w:document xmlns:w="w" xmlns:a="a" xmlns:rel="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body><w:p><w:r><w:t>原理图说明</w:t></w:r><w:r><w:drawing><a:blip rel:embed="img1"/></w:drawing></w:r></w:p></w:body></w:document>',
   'word/_rels/document.xml.rels':'<Relationships><Relationship Id="img1" Target="'+target+'"/></Relationships>',[target.includes('%20')?'word/media/picture one.png':'word/media/picture.png']:pixel().toBuffer('image/png')});
  const record=store.uploadBytes('library','image.docx',bytes);const parsed=await store.parse('library',record.id,{}).done;
  assert.equal(parsed.images.length,1);
  const ctx=await store.prepareContext([{id:record.id,units:[1],vision:true}],'原理图');
  assert.equal(ctx.images.length,1);assert.equal(ctx.used[0].previews[0].unit,1);
 });
});

test('mathematical formats retain equations, code, links and ordinary prose',async t=>{
 const browser=vm.createContext({console,DOMPurify:{sanitize:html=>html}});browser.window=browser;
 for(const file of ['vendor/marked.min.js','vendor/katex/katex.min.js','math.js'])vm.runInContext(await fs.readFile(new URL('../src/engine/'+file,import.meta.url),'utf8'),browser);
 const cases=[
  ['inline','条件概率 $P(A\\mid B)=\\frac{P(A\\cap B)}{P(B)}$。'],
  ['matrix','$$\\begin{pmatrix}1&2\\\\3&4\\end{pmatrix}$$'],
  ['aligned','\\[\\begin{aligned}a&=b+c\\\\d&=e\\end{aligned}\\]'],
  ['integral','积分 $\\int_0^1 x^2\\,dx=\\frac{1}{3}$。'],
  ['bare','指数 e^{x} 与 \\frac{1}{2}。'],
 ];
 for(const [name,source] of cases)await t.test(name,()=>{const html=browser.StudyMath.markdown(source);assert.match(html,/class="katex"/);assert.doesNotMatch(html,/math-fallback/);});
 await t.test('literal and malformed content',()=>{
  const plain='价格 $20 and $30。`x^{2}`。\n\n```tex\n\\frac{a}{b}\n```\n\n[材料](https://example.test/report.pdf)';
  const html=browser.StudyMath.markdown(plain);assert.doesNotMatch(html,/class="katex"/);assert.match(html,/<a href="https:\/\/example.test\/report.pdf">材料<\/a>/);
  const bad=browser.StudyMath.markdown('$\\unknowncommand{x}$');assert.match(bad,/公式未渲染/);assert.match(bad,/unknowncommand/);
  assert.doesNotMatch(browser.StudyMath.formula('\\href{javascript:alert(1)}{x}',false,''),/<a\b/);
 });
});

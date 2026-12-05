import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs/promises';import path from 'node:path';import os from 'node:os';import {zipSync,strToU8} from 'fflate';import {createCanvas} from '@napi-rs/canvas';import {parseFile} from '../src/core/file-parser.mjs';import {FileStore} from '../src/core/files.mjs';import {complete} from '../src/core/provider.mjs';import {startLearningEngine} from '../src/engine/serve.mjs';
const cfg={baseUrl:'https://fake.test/v1',model:'vision-test',apiKey:'synthetic-v1-key'};
const zipped=entries=>Buffer.from(zipSync(Object.fromEntries(Object.entries(entries).map(([k,v])=>[k,typeof v==='string'?strToU8(v):v]))));
async function temp(t){const root=await fs.mkdtemp(path.join(os.tmpdir(),'yiwen-v1-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));return root;}
const png=()=>{const c=createCanvas(100,50);const x=c.getContext('2d');x.fillStyle='white';x.fillRect(0,0,100,50);x.fillStyle='black';x.fillText('RAM ROM',5,30);return c.toBuffer('image/png');};
function pdf(){const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 200] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];const stream='BT /F1 18 Tf 30 150 Td (RAM needs power. ROM retains data.) Tj ET';objects.push('<< /Length '+stream.length+' >>\nstream\n'+stream+'\nendstream');let out='%PDF-1.4\n',offset=[0];for(let i=0;i<objects.length;i++){offset.push(Buffer.byteLength(out));out+=(i+1)+' 0 obj\n'+objects[i]+'\nendobj\n';}const xref=Buffer.byteLength(out);out+='xref\n0 '+(objects.length+1)+'\n0000000000 65535 f \n'+offset.slice(1).map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF';return Buffer.from(out);}
const pptx=()=>zipped({'ppt/presentation.xml':'<p:presentation xmlns:p="p" xmlns:r="r"><p:sldIdLst><p:sldId r:id="r2"/><p:sldId r:id="r1"/></p:sldIdLst></p:presentation>','ppt/_rels/presentation.xml.rels':'<Relationships><Relationship Id="r1" Target="slides/slide1.xml"/><Relationship Id="r2" Target="slides/slide2.xml"/></Relationships>','ppt/slides/slide1.xml':'<p:sld xmlns:p="p" xmlns:a="a"><a:p><a:r><a:t>第二张 ROM</a:t></a:r></a:p></p:sld>','ppt/slides/slide2.xml':'<p:sld xmlns:p="p" xmlns:a="a"><a:p><a:r><a:t>第一张 RAM</a:t></a:r></a:p></p:sld>','ppt/slides/_rels/slide2.xml.rels':'<Relationships><Relationship Id="note" Target="../notesSlides/notesSlide1.xml"/><Relationship Id="pic" Target="../media/image1.png"/><Relationship Id="external" Target="https://example.invalid/remote.png" TargetMode="External"/></Relationships>','ppt/notesSlides/notesSlide1.xml':'<p:notes xmlns:p="p" xmlns:a="a"><a:p><a:r><a:t>讲者备注内容</a:t></a:r></a:p></p:notes>','ppt/media/image1.png':png()});
test('built-in parsers extract real PDF pages, ordered slides, notes, tables and images',async t=>{
 const root=await temp(t);
 async function parse(name,bytes){const f=path.join(root,name);await fs.writeFile(f,bytes);return parseFile(f,name,path.join(root,name+'-preview'));}
 await t.test('PDF text and raster page preview use the same page label',async()=>{const p=await parse('test.pdf',pdf());assert.match(p.units[0].text,/RAM needs power/);assert.equal(p.units[0].label,'第 1 页');assert.equal(p.images[0].label,'第 1 页');const image=await fs.readFile(path.join(root,'test.pdf-preview',p.images[0].name));assert.equal(image[0],255);});
 await t.test('PPTX follows presentation order and includes notes and embedded image, never external URLs',async()=>{const p=await parse('讲义.pptx',pptx());assert.match(p.units[0].text,/第一张 RAM/);assert.match(p.units[0].text,/讲者备注内容/);assert.match(p.units[1].text,/第二张 ROM/);assert.equal(p.images.length,1);assert.equal(p.images[0].label,'幻灯片 1 内图片');});
 await t.test('DOCX table paragraphs and XLSX shared/inline strings retain source labels',async()=>{
  const d=await parse('note.docx',zipped({'word/document.xml':'<w:document xmlns:w="w"><w:body><w:p><w:r><w:t>中文正文</w:t></w:r></w:p><w:tbl><w:tr><w:tc><w:p><w:r><w:t>表格内容</w:t></w:r></w:p></w:tc></w:tr></w:tbl></w:body></w:document>'}));assert.deepEqual(d.units.map(u=>u.text),['中文正文','表格内容']);
  const x=await parse('table.xlsx',zipped({'xl/workbook.xml':'<workbook xmlns:r="r"><sheets><sheet name="存储器" r:id="s1"/></sheets></workbook>','xl/_rels/workbook.xml.rels':'<Relationships><Relationship Id="s1" Target="worksheets/sheet1.xml"/></Relationships>','xl/sharedStrings.xml':'<sst><si><t>RAM</t></si></sst>','xl/worksheets/sheet1.xml':'<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1"><v>1024</v></c><c r="C1" t="inlineStr"><is><t>断电丢失</t></is></c></row></sheetData></worksheet>'}));assert.match(x.units[0].text,/A1: RAM.*B1: 1024.*C1: 断电丢失/);assert.match(x.units[0].label,/存储器/);
 });
 await t.test('legacy binary PPT reads text atoms and marks order limitations',async()=>{const CFB=(await import('cfb')).default,cfb=CFB.utils.cfb_new();const b=Buffer.from('旧版幻灯片文字','utf16le'),head=Buffer.alloc(8);head.writeUInt16LE(4000,2);head.writeUInt32LE(b.length,4);CFB.utils.cfb_add(cfb,'PowerPoint Document',Buffer.concat([head,b]));const p=await parse('old.ppt',CFB.write(cfb,{type:'buffer'}));assert.match(p.units[0].text,/旧版幻灯片文字/);assert.match(p.warnings.join(''),/顺序不保证/);});
 await t.test('spoofed images, invalid PDF and external XML entities are rejected',async()=>{await assert.rejects(parse('bad.png',Buffer.from('<svg/>')),/格式不符/);await assert.rejects(parse('bad.pdf',Buffer.from('no pdf')),/有效/);await assert.rejects(parse('bad.docx',zipped({'word/document.xml':'<!DOCTYPE d [<!ENTITY xx SYSTEM "file:///etc/passwd">]><d/>'})),/外部实体/);});
});
test('file context obeys explicit units and image opt-in and both API protocols carry actual image parts',async t=>{
 const root=await temp(t),store=new FileStore(root);await fs.mkdir(path.join(root,'sample'),{recursive:true});await fs.writeFile(path.join(root,'sample/topic.json'),'{}');
 const r=store.upload('library','图.png',png().toString('base64'));await store.parse('library',r.id,{}).done;
 assert.throws(()=>store.context([{id:r.id}],''),/开启原图/);const context=store.context([{id:r.id,vision:true}],'RAM');assert.equal(context.images.length,1);assert.match(context.images[0].url,/^data:image\/jpeg;base64/);
 const ref=store.copy({id:r.id,scope:'library',vision:true},'sample');assert.equal(ref.scope,'sample');assert.equal(store.get('sample',r.id).autoSelect,true);
 for(const protocol of ['chat','responses'])await complete({...cfg,protocol},{system:'s',user:'u',images:context.images},async(_u,o)=>{const b=JSON.parse(o.body),parts=protocol==='chat'?b.messages[1].content:b.input[0].content;assert.ok(parts.some(p=>p.type===(protocol==='chat'?'image_url':'input_image')));return new Response(JSON.stringify(protocol==='chat'?{choices:[{message:{content:'图片已收到'}}]}:{output:[{content:[{text:'图片已收到'}]}]}));});
 const tfile=store.upload('library','长文.txt',Buffer.from(Array.from({length:240},(_,i)=>'第'+i+'行').join('\n')).toString('base64'));await store.parse('library',tfile.id,{}).done;
 const ctx=store.context([{id:tfile.id,units:[3]}],'');assert.match(ctx.text,/第160行/);assert.ok(!ctx.text.includes('第0行'));assert.equal(ctx.used[0].units.length,1);
 assert.throws(()=>store.upload('../escape','x.txt','eA=='),/找不到/);const arbitrary = store.upload('library','data.unknown',Buffer.from([0,1,255]).toString('base64'),'课程/实践/data.unknown');
 assert.equal(arbitrary.opaque,true);
 assert.equal(arbitrary.relativePath,'课程/实践/data.unknown');
 assert.equal(arbitrary.status,'ready');
 assert.deepEqual(await fs.readFile(store.asset('library',arbitrary.id,'original').file),Buffer.from([0,1,255]));
 const metadata=store.context([{id:arbitrary.id}]);
 assert.match(metadata.text,/实践\/data\.unknown.*只提供文件名/);
 assert.equal(metadata.used[0].metadataOnly,true);
 assert.equal(metadata.images.length,0);
});
test('upload APIs run in background, ground learning/discussion/OCR in selected files and export original bytes',async t=>{
 const root=await temp(t);await fs.mkdir(path.join(root,'sample'),{recursive:true});await fs.writeFile(path.join(root,'sample/topic.json'),JSON.stringify({schema:2,slug:'sample',title:'文件验收'}));
 const calls=[];let model=cfg.model;const engine=await startLearningEngine({root,port:0,provider:{config:()=>({...cfg,model})},fetcher:async(_u,o)=>{const b=JSON.parse(o.body);calls.push(b);const p=typeof b.messages[1].content==='string'?b.messages[1].content:b.messages[1].content[0].text;let reply=p.includes('文件识图助手')?'图片中写着 RAM 和 ROM':p.includes('你只扮演')?JSON.stringify({claim:'基于文件的独立主张',premises:[],evidence:[],scope:'资料',uncertainty:'待核对'}):p.includes('你是整理者')?JSON.stringify({agreement:true,consensus:[{point:'一致',ids:['humanities','science','practice']}]}):'{"t":"text","md":"来自文件的学习回答"}';return new Response(JSON.stringify({choices:[{message:{content:reply}}]}));}});
 t.after(()=>engine.close());const post=(u,b,method='POST')=>fetch(engine.origin+u,{method,headers:{Origin:engine.origin,'Content-Type':'application/json'},body:JSON.stringify(b)});const get=u=>fetch(engine.origin+u).then(r=>r.json());
 async function wait(id){for(let i=0;i<300;i++){const j=await get('/api/tasks/'+id);if(j.status==='completed')return j;if(j.status==='failed')throw Error(j.error.message);await new Promise(r=>setTimeout(r,10));}throw Error('task did not complete');}
 const up=await (await post('/api/files?scope=sample',{name:'教材.pdf',base64:pdf().toString('base64')})).json();await wait(up.taskId);const f=await get('/api/files/'+up.id+'?scope=sample');assert.equal(f.status,'ready');assert.match(f.parsed.units[0].text,/ROM retains data/);
 await t.test('a file sent from the workbench belongs to the first turn and is not selected in the new composer',async()=>{
  const response=await post('/api/new',{q:'从教材开始',guided:true,background:true,files:[{scope:'sample',id:up.id,units:[1]}]});
  assert.equal(response.status,202);
  const {slug,taskId}=await response.json();
  const task=await wait(taskId);
  const question=await get('/'+slug+'/api/doc?path=qa/'+task.meta.qa.id);
  assert.equal(question.data.sources[0].name,'教材.pdf');
  assert.equal(question.data.sources[0].scope,slug);
  const project=await get('/api/files?scope='+slug);
  assert.equal(project.files[0].autoSelect,false);
 });
 const rows=(await (await post('/sample/api/ask',{turns:[{content:'断电会怎样？'}],qa:{id:'file-qa',q:'断电会怎样？'},files:[{scope:'sample',id:up.id,vision:true,units:[1]}]})).text()).trim().split('\n').map(JSON.parse);assert.ok(rows.some(r=>r.done));assert.equal(rows.find(r=>r.done).sources[0].units[0].label,'第 1 页');assert.ok(calls.at(-1).messages[1].content.some(p=>p.type==='image_url'));
 model='deepseek-flash';
 const visual=await post('/sample/api/ask',{question:'请说明第 1 页的图表',qa:{id:'auto-vision-qa'},files:[{scope:'sample',id:up.id}]});
 const visualResult=(await visual.text()).trim().split('\n').map(JSON.parse).at(-1);
 assert.equal(visualResult.done,true);
 assert.deepEqual(visualResult.sources[0].images,['第 1 页']);
 const modelInput=calls.findLast(call=>Array.isArray(call.messages.at(-1).content)).messages.at(-1).content;
 assert.ok(modelInput.some(part=>part.type==='image_url'));
 model=cfg.model;
 const discussion=(await (await post('/api/discuss',{question:'讨论教材',mode:'cross',files:[{scope:'sample',id:up.id,units:[1]}]})).text()).trim().split('\n').map(JSON.parse);assert.ok(discussion.some(r=>r.done),JSON.stringify(discussion));const roleCalls=calls.filter(c=>typeof c.messages[1].content==='string'&&c.messages[1].content.includes('你只扮演'));assert.equal(roleCalls.length,3);assert.ok(roleCalls.every(c=>c.messages[1].content.includes('ROM retains data')));
 const follow=await (await post('/api/followup',{id:discussion.find(r=>r.done).id,role:'science',question:'再引用教材解释一下'})).json();assert.ok(follow.text);assert.match(calls.at(-1).messages[1].content,/ROM retains data/);
 const ocr=await (await post('/api/files/'+up.id+'/ocr?scope=sample',{units:[1]})).json();await wait(ocr.taskId);assert.match((await get('/api/files/'+up.id+'?scope=sample')).parsed.ocr.text,/RAM 和 ROM/);
 const raw=await fetch(engine.origin+'/api/files/'+up.id+'/asset?scope=sample&name=original');assert.deepEqual(Buffer.from(await raw.arrayBuffer()),pdf());assert.match(raw.headers.get('content-disposition'),/attachment/);
 const zip=Buffer.from(await (await fetch(engine.origin+'/api/project/zip?slug=sample')).arrayBuffer());assert.ok(zip.includes(Buffer.from('source/'+up.id+'/original.pdf')));
 assert.equal((await post('/api/files/'+up.id+'?scope=sample',{},'DELETE')).status,200);assert.equal((await get('/api/files?scope=sample')).files.length,0);assert.ok((await fs.readdir(path.join(root,'_deleted','文件'))).length);
});


function longPdf(pages){
 const font=3;
 const objects=['<< /Type /Catalog /Pages 2 0 R >>',
  '<< /Type /Pages /Kids ['+pages.map((_,i)=>(4+i*2)+' 0 R').join(' ')+'] /Count '+pages.length+' >>',
  '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
 for(const [index,text] of pages.entries()){
  const contents=5+index*2;
  objects.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Resources << /Font << /F1 '+font+' 0 R >> >> /Contents '+contents+' 0 R >>');
  const stream=text?'BT /F1 15 Tf 15 120 Td ('+text+') Tj ET':'';
  objects.push('<< /Length '+stream.length+' >>\nstream\n'+stream+'\nendstream');
 }
 let raw='%PDF-1.4\n';
 const offsets=objects.map((object,index)=>{const offset=Buffer.byteLength(raw);raw+=(index+1)+' 0 obj\n'+object+'\nendobj\n';return offset;});
 const xref=Buffer.byteLength(raw);
 raw+='xref\n0 '+(objects.length+1)+'\n0000000000 65535 f \n'+offsets.map(offset=>String(offset).padStart(10,'0')+' 00000 n \n').join('')+
  'trailer\n<< /Size '+(objects.length+1)+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF';
 return Buffer.from(raw);
}

test('long PDFs recover old truncated indexes and fetch the exact question page or a related late page',async t=>{
 const root=await temp(t),store=new FileStore(root);
 const pages=Array.from({length:356},(_,index)=>index===316?'':index===350?'Rare zeolite crystallization evidence is here.':'Common chapter introduction and generic background.');
 const original=longPdf(pages);
 const file=store.upload('library','长文档.pdf',original.toString('base64'));
 const parsed=await store.parse('library',file.id,{}).done;
 assert.equal(parsed.pageCount,356);
 assert.equal(parsed.units.length,356);
 assert.equal(parsed.units[316].needsVision,true);
 assert.match(parsed.units[350].text,/zeolite/);
 const related=await store.prepareContext([{id:file.id}],'zeolite crystallization');
 assert.equal(related.used[0].units[0].index,351);
 const number=await store.prepareContext([{id:file.id}],'请解释第 351 页');
 assert.deepEqual(number.used[0].units.map(unit=>unit.index),[351]);
 assert.doesNotMatch(number.text,/generic background/);

 const legacy={...parsed,units:parsed.units.slice(0,300)};
 delete legacy.fullPageIndex;
 delete legacy.pageCount;
 store.write('library',file.id,{...store.get('library',file.id),parsed:legacy});
 const legacyRequest=await store.prepareContext([{id:file.id}],'阅读 PDF 第 351 页');
 assert.match(legacyRequest.text,/zeolite/);
 assert.equal(store.get('library',file.id).parsed.pageCount,356);
 assert.deepEqual(await fs.readFile(store.asset('library',file.id,'original').file),original);

 const noVision=await store.prepareContext([{id:file.id}],'第 317 页有什么图？');
 assert.equal(noVision.images.length,0);
 assert.deepEqual(noVision.used[0].missingPages,[317]);
 const scanned=await store.prepareContext([{id:file.id}],'讲讲第 317 页的图',{autoVision:true});
 assert.equal(scanned.images.length,1);
 assert.match(scanned.images[0].label,/第 317 页/);
 assert.match(scanned.used[0].previews[0].name,/^page-317\.jpg$/);
 assert.equal((await fs.readFile(store.asset('library',file.id,'page-317.jpg').file))[0],255);
 assert.throws(()=>store.asset('library',file.id,'../original.pdf'),/预览图片不存在/);
 const selected=await store.prepareContext([{id:file.id,units:[352]}],'第 351 页是什么');
 assert.deepEqual(selected.used[0].units,[]);
 assert.deepEqual(selected.used[0].missingPages,[351]);

 const preview=await store.parse('library',file.id,{renderPages:[355]}).done;
 assert.equal(preview.pageCount,356);
 assert.deepEqual(preview.images.map(image=>image.page),[355]);
});

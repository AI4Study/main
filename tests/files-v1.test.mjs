import test from 'node:test';import assert from 'node:assert/strict';
import {isPlanPrompt,planReply,planResponse} from './plan-helper.mjs';
import fs from 'node:fs/promises';import path from 'node:path';import os from 'node:os';import {zipSync,strToU8} from 'fflate';import {createCanvas} from '@napi-rs/canvas';import {parseFile} from '../src/core/file-parser.mjs';import {FileStore} from '../src/core/files.mjs';import {complete} from '../src/core/provider.mjs';import {startLearningEngine} from '../src/engine/serve.mjs';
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
 const calls=[];let model=cfg.model;const engine=await startLearningEngine({root,port:0,provider:{config:()=>({...cfg,model})},fetcher:async(_u,o)=>{const b=JSON.parse(o.body);calls.push(b);const p=typeof b.messages[1].content==='string'?b.messages[1].content:b.messages[1].content[0].text;if(isPlanPrompt(p))return new Response(JSON.stringify({choices:[{message:{content:planReply()}}]}),{headers:{'Content-Type':'application/json'}});let reply=p.includes('文件识图助手')?'图片中写着 RAM 和 ROM':p.includes('你只扮演')?JSON.stringify({claim:'基于文件的独立主张',premises:[],evidence:[],scope:'资料',uncertainty:'待核对'}):p.includes('你是整理者')?JSON.stringify({agreement:true,consensus:[{point:'一致',ids:['humanities','science','practice']}]}):'{"t":"text","md":"来自文件的学习回答"}';return new Response(JSON.stringify({choices:[{message:{content:reply}}]}));}});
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
 const discussion=(await (await post('/api/discuss',{question:'讨论教材',mode:'cross',files:[{scope:'sample',id:up.id,units:[1]}]})).text()).trim().split('\n').map(JSON.parse);assert.ok(discussion.some(r=>r.done),JSON.stringify(discussion));const roleCalls=calls.filter(c=>typeof c.messages[1].content==='string'&&c.messages[1].content.includes('你只扮演'));assert.equal(roleCalls.length,2);assert.ok(roleCalls.every(c=>c.messages[1].content.includes('ROM retains data')));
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


test('100 MB uploads support binary transport, exact boundaries and legacy JSON without model calls',async t=>{
 const {MAX_UPLOAD}=await import('../src/core/file-parser.mjs');
 const {request}=await import('node:http');
 const root=await temp(t),store=new FileStore(root);
 assert.equal(MAX_UPLOAD,100*1024*1024);
 const bytes=Buffer.alloc(MAX_UPLOAD+1,1);
 const exact=store.uploadBytes('library','boundary.bin',bytes.subarray(0,MAX_UPLOAD));
 assert.equal(exact.bytes,MAX_UPLOAD);
 assert.equal((await fs.stat(store.asset('library',exact.id,'original').file)).size,MAX_UPLOAD);
 assert.throws(()=>store.uploadBytes('library','too-big.bin',bytes),/100MB/);
 assert.throws(()=>store.upload('library','bad.bin','not base64!'),/编码/);
 const engine=await startLearningEngine({root,port:0});t.after(()=>engine.close());
 const response=await fetch(engine.origin+'/api/files?scope=library',{method:'POST',headers:{Origin:engine.origin,'Content-Type':'application/octet-stream','X-File-Name':encodeURIComponent('大文件.bin'),'X-File-Path':encodeURIComponent('课程/大文件.bin')},body:bytes.subarray(0,26*1024*1024)});
 assert.equal(response.status,201);
 const denied=await fetch(engine.origin+'/api/files',{method:'POST',headers:{Origin:'https://untrusted.invalid','Content-Type':'application/octet-stream'},body:Buffer.from('x')});
 assert.equal(denied.status,403);
 const wrongRoute=await fetch(engine.origin+'/api/new',{method:'POST',headers:{Origin:engine.origin,'Content-Type':'application/octet-stream'},body:Buffer.from('x')});
 assert.equal(wrongRoute.status,415);
 const uploaded=await response.json();
 assert.equal(store.get('library',uploaded.id).bytes,26*1024*1024);
 assert.equal(store.get('library',uploaded.id).relativePath,'课程/大文件.bin');
 assert.equal((await (await fetch(engine.origin+'/api/files')).json()).maxBytes,MAX_UPLOAD);
 const oversized=await new Promise((resolve,reject)=>{
  const req=request(engine.origin+'/api/files',{method:'POST',headers:{Origin:engine.origin,'Content-Type':'application/octet-stream','Content-Length':MAX_UPLOAD+1}},res=>{res.resume();res.on('end',()=>resolve(res.statusCode));});
  req.on('error',reject);req.end();
 });
 assert.equal(oversized,413);
 const legacy=await fetch(engine.origin+'/api/files',{method:'POST',headers:{Origin:engine.origin,'Content-Type':'application/json'},body:JSON.stringify({name:'old.bin',base64:'eA=='})});
 assert.equal(legacy.status,201);
});

test('Office context retains table rows and chart data and retrieves images from the requested late slide',async t=>{
 const root=await temp(t),store=new FileStore(root);
 const entries={'ppt/presentation.xml':'<p:presentation xmlns:p="p" xmlns:r="r"><p:sldIdLst>'+Array.from({length:12},(_,i)=>'<p:sldId r:id="r'+i+'"/>').join('')+'</p:sldIdLst></p:presentation>',
  'ppt/_rels/presentation.xml.rels':'<Relationships>'+Array.from({length:12},(_,i)=>'<Relationship Id="r'+i+'" Target="slides/slide'+i+'.xml"/>').join('')+'</Relationships>',
  'ppt/charts/chart1.xml':'<c:chartSpace xmlns:c="c"><c:ser><c:tx><c:v>电压</c:v></c:tx><c:cat><c:strCache><c:pt idx="0"><c:v>输入</c:v></c:pt><c:pt idx="1"><c:v>输出</c:v></c:pt></c:strCache></c:cat><c:val><c:numCache><c:pt idx="0"><c:v>12</c:v></c:pt><c:pt idx="1"><c:v>5</c:v></c:pt></c:numCache></c:val></c:ser></c:chartSpace>'};
 for(let i=0;i<12;i++){
  entries['ppt/slides/slide'+i+'.xml']='<p:sld xmlns:p="p" xmlns:a="a"><a:p><a:r><a:t>'+(i===11?'稀有主题：反馈电阻':'背景介绍')+'</a:t></a:r></a:p>'+(i===0?'<a:tbl><a:tr><a:tc><a:p><a:r><a:t>列 A</a:t></a:r></a:p></a:tc><a:tc><a:p><a:r><a:t>列 B</a:t></a:r></a:p></a:tc></a:tr></a:tbl>':'')+'</p:sld>';
  entries['ppt/slides/_rels/slide'+i+'.xml.rels']='<Relationships><Relationship Id="img" Target="../media/img'+i+'.png"/>'+(i===11?'<Relationship Id="chart" Target="../charts/chart1.xml"/>':'')+'</Relationships>';
  entries['ppt/media/img'+i+'.png']=png();
 }
 const file=store.uploadBytes('library','电路.pptx',zipped(entries));
 const parsed=await store.parse('library',file.id,{}).done;
 assert.equal(parsed.images.length,12);
 assert.match(parsed.units[0].text,/列 A \| 列 B/);
 assert.equal(parsed.images[11].unit,12);
 assert.match(parsed.units[11].text,/输入 \| 12/);
 assert.match(parsed.units[11].text,/输出 \| 5/);
 const context=await store.prepareContext([{id:file.id,vision:true}],'解释第12张幻灯片的图');
 assert.deepEqual(context.used[0].units.map(u=>u.index),[12]);
 assert.deepEqual(context.used[0].images,['幻灯片 12 内图片']);
 assert.equal(context.images.length,1);
 const related=await store.prepareContext([{id:file.id,vision:true}],'反馈电阻');
 assert.equal(related.used[0].previews[0].name,parsed.images[11].name);
 const excluded=await store.prepareContext([{id:file.id,vision:true,units:[1]}],'slide 12');
 assert.equal(excluded.images.length,0);
 assert.deepEqual(excluded.used[0].units,[]);
 const automatic=await store.prepareContext([{id:file.id}],'第12张图表',{autoVision:true});
 assert.equal(automatic.images.length,1);
 const partial=await store.prepareContext([{id:file.id}],'第12-13张幻灯片');
 assert.deepEqual(partial.used[0].missingPages,[13]);
 assert.match(partial.text,/请勿以这些页/);
 const summary=await store.prepareContext([{id:file.id}],'总结核心内容');
 assert.deepEqual(summary.used[0].units.slice(0,2).map(u=>u.index),[1,12]);
 const doc=store.uploadBytes('library','table.docx',zipped({'word/document.xml':'<w:document xmlns:w="w"><w:body><w:p><w:r><w:t>正文</w:t></w:r></w:p><w:tbl>'+[['项目','电压'],['A','12V'],['B','5V']].map(row=>'<w:tr>'+row.map(value=>'<w:tc><w:p><w:r><w:t>'+value+'</w:t></w:r></w:p></w:tc>').join('')+'</w:tr>').join('')+'</w:tbl><w:p><w:r><w:t>末段</w:t></w:r></w:p></w:body></w:document>'}));
 const d=await store.parse('library',doc.id,{}).done;
 assert.deepEqual(d.units.map(u=>u.text),['正文','项目 | 电压\nA | 12V\nB | 5V','末段']);
 assert.equal(d.units[1].label,'表格 1');
});


test('local folder import accepts a file above 25 MB and preserves original bytes',async t=>{
 const {WorkspaceFolders}=await import('../src/core/workspace-folders.mjs');
 const root=await temp(t),store=new FileStore(path.join(root,'data'));
 const source=path.join(root,'source');await fs.mkdir(source);
 const bytes=Buffer.alloc(26*1024*1024,65);await fs.writeFile(path.join(source,'large.md'),bytes);
 t.mock.method(store,'parse',()=>({done:Promise.resolve(),kill(){}}));
 const folders=new WorkspaceFolders(path.join(root,'data'),store);t.after(()=>folders.close());
 const {workspace}=await folders.connect(null,source);
 const list=await folders.list(workspace.id);assert.equal(list.entries[0].reason,undefined);
 const {results}=await folders.import(workspace.id,['large.md']);
 assert.equal(results[0].error,undefined);
 const record=store.get(workspace.id,results[0].id);assert.equal(record.bytes,bytes.length);
 assert.deepEqual(await fs.readFile(store.asset(workspace.id,record.id,'original').file),bytes);
 assert.deepEqual(await fs.readFile(path.join(source,'large.md')),bytes);
});

import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {DOMParser} from '@xmldom/xmldom';
import {unzipSync} from 'fflate';
import {extractPdf} from './pdf-document.mjs';
const require=createRequire(import.meta.url);
export const EXTENSIONS=['pdf','pptx','ppt','docx','doc','xlsx','odt','odp','ods','txt','md','csv','tsv','json','jsonl','yaml','yml','xml','html','htm','log','tex','bib','ini','toml','py','js','mjs','ts','java','c','cpp','h','cs','r','sql','ps1','sh','svg','png','jpg','jpeg','webp','gif','bmp'];
export const MAX_UPLOAD=100*1024*1024;
const MAX_IMAGES=48;
const elements=(node,local)=>Array.from(node.getElementsByTagName('*')).filter(n=>n.localName===local);
function xml(data){const s=Buffer.from(data||'').toString('utf8');if(/<!DOCTYPE|<!ENTITY/i.test(s))throw Error('文件包含不支持的 XML 外部实体');return new DOMParser({onError:()=>{throw Error('Office 文件 XML 损坏');}}).parseFromString(s,'application/xml');}
const paragraphs=doc=>elements(doc,'p').map(p=>elements(p,'t').map(n=>n.textContent).join('')).filter(Boolean).join('\n');
function contentParts(node){
 const parts=[];
 const walk=n=>{
  if(n.localName==='tbl'){
   const rows=Array.from(n.childNodes).filter(c=>c.localName==='tr');
   parts.push({node:n,table:true,text:rows.map(row=>Array.from(row.childNodes).filter(c=>c.localName==='tc').map(cell=>paragraphs(cell).replace(/\n/g,' / ')).join(' | ')).join('\n')});
  }else if(n.localName==='p')parts.push({node:n,text:elements(n,'t').map(t=>t.textContent).join('')});
  else for(const child of Array.from(n.childNodes||[]))walk(child);
 };
 walk(node);return parts;
}
function chartText(doc){
 return elements(doc,'ser').map((series,index)=>{
  const direct=name=>Array.from(series.childNodes).find(n=>n.localName===name);
  const title=(direct('tx')?elements(direct('tx'),'v')[0]?.textContent:'')||'系列 '+(index+1);
  const points=node=>new Map(elements(node||{getElementsByTagName:()=>[]},'pt').slice(0,600).map(p=>[p.getAttribute('idx'),elements(p,'v')[0]?.textContent||'']));
  const categories=points(direct('cat')||direct('xVal')),values=points(direct('val')||direct('yVal'));
  return values.size?'系列：'+title+'\n'+[...values].map(([key,value])=>(categories.get(key)||'点 '+(Number(key)+1))+' | '+value).join('\n'):'';
 }).filter(Boolean).join('\n');
}
function officeZip(buffer){
 let end=-1;for(let i=buffer.length-22;i>=Math.max(0,buffer.length-65557);i--)if(buffer.readUInt32LE(i)===0x06054b50){end=i;break;}
 if(end<0)throw Error('Office 文件不是有效的压缩文档');
 const count=buffer.readUInt16LE(end+10);let at=buffer.readUInt32LE(end+16),total=0;
 if(count>10000)throw Error('Office 文件内的条目过多');
 for(let i=0;i<count;i++){
  if(at+46>buffer.length||buffer.readUInt32LE(at)!==0x02014b50)throw Error('Office 压缩目录损坏');
  const size=buffer.readUInt32LE(at+24);total+=size;if(size>MAX_UPLOAD||total>200*1024*1024)throw Error('文件解压后过大，请拆成较小文件（单条目 100MB，总计 200MB）');
  at+=46+buffer.readUInt16LE(at+28)+buffer.readUInt16LE(at+30)+buffer.readUInt16LE(at+32);
 }
 return unzipSync(buffer,{filter:f=>/\.(xml|rels|png|jpe?g|webp|gif|bmp)$/i.test(f.name)});
}
function rels(z,file){if(!z[file])return new Map();return new Map(elements(xml(z[file]),'Relationship').filter(n=>n.getAttribute('TargetMode')!=='External').map(n=>[n.getAttribute('Id'),n.getAttribute('Target')]));}
function target(base,t){
 let decoded;try{decoded=decodeURIComponent(t);}catch{decoded=t;}
 return path.posix.normalize(decoded.startsWith('/')?decoded.slice(1):path.posix.join(base,decoded));
}
const relationshipValue=(node,name)=>Array.from(node.attributes||[]).find(attribute=>attribute.localName===name&&attribute.prefix)?.value||'';
function decode(buffer){try{return new TextDecoder('utf-8',{fatal:true}).decode(buffer);}catch{return new TextDecoder('gb18030').decode(buffer);}}
async function image(buffer){
 const {createCanvas,loadImage}=await import('@napi-rs/canvas');
 // Decode only local byte buffers, never URLs or SVG documents.
 let w=0,h=0;
 if(buffer.subarray(0,4).equals(Buffer.from([137,80,78,71]))&&buffer.length>=24){w=buffer.readUInt32BE(16);h=buffer.readUInt32BE(20);}
 if(buffer.subarray(0,3).toString()==='GIF'&&buffer.length>=10){w=buffer.readUInt16LE(6);h=buffer.readUInt16LE(8);}
 if(buffer[0]===255&&buffer[1]===216){for(let i=2;i+9<buffer.length;){if(buffer[i]!==255)break;const marker=buffer[i+1];if(marker===0xd9||marker===0xda)break;const len=buffer.readUInt16BE(i+2);if(len<2)break;if([0xc0,0xc1,0xc2,0xc3].includes(marker)){h=buffer.readUInt16BE(i+5);w=buffer.readUInt16BE(i+7);break;}i+=len+2;}}
 if(buffer.subarray(0,2).toString()==='BM'&&buffer.length>=26){w=Math.abs(buffer.readInt32LE(18));h=Math.abs(buffer.readInt32LE(22));}
 if(buffer.subarray(8,12).toString()==='WEBP'&&buffer.length>=30){const kind=buffer.subarray(12,16).toString();if(kind==='VP8X'){w=1+buffer.readUIntLE(24,3);h=1+buffer.readUIntLE(27,3);}else if(kind==='VP8L'){const bits=buffer.readUInt32LE(21);w=1+(bits&16383);h=1+((bits>>>14)&16383);}else if(kind==='VP8 '){w=buffer.readUInt16LE(26)&16383;h=buffer.readUInt16LE(28)&16383;}}
 if(w*h>32000000)throw Error('图片像素过大，请缩小到 3200 万像素以内');
 const im=await loadImage(buffer);if(!im.width||!im.height||im.width*im.height>32000000)throw Error('图片像素过大，请缩小到 3200 万像素以内');
 const scale=Math.min(1,1800/Math.max(im.width,im.height)),canvas=createCanvas(Math.max(1,Math.round(im.width*scale)),Math.max(1,Math.round(im.height*scale)));
 const ctx=canvas.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(im,0,0,canvas.width,canvas.height);
 return canvas.toBuffer('image/jpeg',85);
}
function raster(buffer){return buffer.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))||buffer.subarray(0,3).equals(Buffer.from([255,216,255]))||buffer.subarray(0,6).toString().startsWith('GIF8')||(buffer.subarray(0,4).toString()==='RIFF'&&buffer.subarray(8,12).toString()==='WEBP')||buffer.subarray(0,2).toString()==='BM';}
export async function parseFile(file,name,out,{renderPages=[]}={}){
 const buffer=fs.readFileSync(file),ext=path.extname(name).slice(1).toLowerCase();
 if(!EXTENSIONS.includes(ext))throw Error('暂不支持这个格式，请转换成 PDF、PPTX、DOCX 或常见图片');
 if(!buffer.length||buffer.length>MAX_UPLOAD)throw Error('文件为空或超过 100MB');
 fs.mkdirSync(out,{recursive:true});const units=[],images=[],warnings=[];let characters=0,truncated=false;
 const add=(label,value)=>{const text=String(value||'').replace(/\u0000/g,'').trim();characters+=text.length;units.push({index:units.length+1,label,text});};
 const addImage=async(bytes,label,unit)=>{if(images.length>=MAX_IMAGES){truncated=true;return;}if(!raster(bytes))return;const data=await image(bytes),name='image-'+(images.length+1)+'.jpg';fs.writeFileSync(path.join(out,name),data);images.push({name,label,mime:'image/jpeg',bytes:data.length,...(unit?{unit}:{})});};
 if(['png','jpg','jpeg','webp','gif','bmp'].includes(ext)){
  if(!raster(buffer))throw Error('文件内容与图片格式不符');await addImage(buffer,'图片 1');add('图片 1','');warnings.push('图片尚未转写；可发送原图给视觉模型，或点击「模型识图 / OCR」保存文字。');
 }else if(ext==='pdf'){
  return extractPdf(buffer,out,renderPages);
 }else if(['pptx','docx','xlsx','odt','odp','ods'].includes(ext)){
  const z=officeZip(buffer);
  if(ext==='pptx'){
   if(!z['ppt/presentation.xml'])throw Error('文件不是有效的 PPTX，或已加密');
   const links=rels(z,'ppt/_rels/presentation.xml.rels'),ids=elements(xml(z['ppt/presentation.xml']),'sldId');
   for(const [i,id] of ids.entries()){
    const t=links.get(relationshipValue(id,'id'));if(!t)continue;const slide=target('ppt',t);if(!z[slide])continue;
    const doc=xml(z[slide]);
    let text=contentParts(doc).map(part=>part.text).filter(Boolean).join('\n');const sr=rels(z,path.posix.join(path.posix.dirname(slide),'_rels',path.posix.basename(slide)+'.rels'));
    for(const t of sr.values()){
     const f=target(path.posix.dirname(slide),t);
     if(/notesSlide\d+\.xml$/.test(f)&&z[f])text+='\n讲者备注：\n'+paragraphs(xml(z[f]));
     if(/\/media\//.test(f)&&z[f])await addImage(Buffer.from(z[f]),'幻灯片 '+(i+1)+' 内图片',units.length+1);
     if(/\/charts\/chart\d+\.xml$/.test(f)&&z[f]){
      const data=chartText(xml(z[f]));
      if(data)text+='\n图表保存数据（未重新计算，最多每系列 600 点）：\n'+data;
     }
    }
    add('幻灯片 '+(i+1),text);
    if(!text.trim())units.at(-1).needsVision=true;
   }
   warnings.push('已提取幻灯片文字、表格行列、讲者备注、图表缓存数据和可识别图片；缓存可能过期，SmartArt、图表布局及动画请另存 PDF 核对。');
  }else if(ext==='docx'){
   if(!z['word/document.xml'])throw Error('文件不是有效的 DOCX，或已加密');
   const links=rels(z,'word/_rels/document.xml.rels');let paragraph=0,table=0;
   for(const part of contentParts(xml(z['word/document.xml']))){
    const label=part.table?'表格 '+(++table):'段落 '+(++paragraph);
    add(label,part.text);
    for(const blip of elements(part.node,'blip')){
     const t=links.get(relationshipValue(blip,'embed'));if(!t)continue;
     const f=target('word',t);if(z[f])await addImage(Buffer.from(z[f]),label+' 内图片',units.length);
    }
   }
   warnings.push('已按正文顺序保留段落与表格行列；合并单元格、复杂公式和浮动排版请核对原文件或另存 PDF。');
  }else if(ext==='xlsx'){
   if(!z['xl/workbook.xml'])throw Error('文件不是有效的 XLSX，或已加密');
   const strings=z['xl/sharedStrings.xml']?elements(xml(z['xl/sharedStrings.xml']),'si').map(n=>elements(n,'t').map(t=>t.textContent).join('')):[];
   const links=rels(z,'xl/_rels/workbook.xml.rels');
   for(const sheet of elements(xml(z['xl/workbook.xml']),'sheet')){
    const t=links.get(relationshipValue(sheet,'id'));if(!t)continue;const f=target('xl',t);if(!z[f])continue;
    const rows=elements(xml(z[f]),'row');for(let i=0;i<rows.length;i+=100){
     const text=rows.slice(i,i+100).map(row=>elements(row,'c').map(c=>{
      const v=elements(c,'v')[0]?.textContent||elements(c,'t').map(n=>n.textContent).join('');return c.getAttribute('r')+': '+(c.getAttribute('t')==='s'?strings[Number(v)]||'':v);
     }).join(' | ')).join('\n');add('工作表 '+sheet.getAttribute('name')+' · 行 '+(i+1)+'–'+Math.min(i+100,rows.length),text);
    }
   }
   warnings.push('读取单元格保存值；不执行公式、宏或外部数据连接。日期和格式可能以原始值显示。');
  }else{
   if(!z['content.xml'])throw Error('不是有效的 OpenDocument 文件');const doc=xml(z['content.xml']);
   const groups=ext==='odp'?elements(doc,'page'):ext==='ods'?elements(doc,'table'):elements(doc,'p');
   groups.forEach((n,i)=>add((ext==='odp'?'幻灯片 ':ext==='ods'?'工作表 ':'段落 ')+(i+1),n.textContent));
  }
 }else if(ext==='ppt'){
  const CFB=require('cfb'),cfb=CFB.read(buffer,{type:'buffer'}),entry=CFB.find(cfb,'PowerPoint Document');
  if(!entry)throw Error('不是可读取的旧版 PPT，可能已加密；请另存为 PPTX 或 PDF');
  const bytes=Buffer.from(entry.content);let text=[],section=1,records=0;
  function recordsAt(start,end,depth=0){if(depth>30)throw Error('PPT 记录嵌套过深');for(let at=start;at+8<=end;){if(++records>100000)throw Error('PPT 记录过多');const version=bytes.readUInt16LE(at)&15,type=bytes.readUInt16LE(at+2),length=bytes.readUInt32LE(at+4),next=at+8+length;if(next>end||next<at)break;
   if(type===1011&&text.length){add('PPT 文本段 '+section++,text.join('\n'));text=[];}
   if(version===15)recordsAt(at+8,next,depth+1);
   else if(type===4000)text.push(bytes.subarray(at+8,next).toString('utf16le'));
   else if(type===4008)text.push(decode(bytes.subarray(at+8,next)));
   at=next;
  }}recordsAt(0,bytes.length);if(text.length)add('PPT 文本段 '+section,text.join('\n'));
  warnings.push('旧版 PPT 为基础文本提取，可能包含历史版本或隐藏内容，顺序不保证等同放映页；建议另存 PPTX / PDF。');
 }else if(ext==='doc'){
  const WordExtractor=require('word-extractor'),doc=await new WordExtractor().extract(buffer);add('Word 正文',doc.getBody());warnings.push('旧版 DOC 提取正文；图片、复杂表格和页码请另存 DOCX / PDF 后核对。');
 }else{
  let text=decode(buffer);if(['html','htm'].includes(ext))text=text.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,'').replace(/<[^>]+>/g,' ').replace(/&nbsp;/g,' ').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&amp;/g,'&');
  const lines=text.split(/\r?\n/);for(let i=0;i<lines.length;i+=80)add('行 '+(i+1)+'–'+Math.min(i+80,lines.length),lines.slice(i,i+80).join('\n'));
 }
 if(!units.some(u=>u.text)&&!images.length)throw Error('没有提取到可用文字或图片，请转换为 PDF 或常见图片格式');
 if(truncated)warnings.push('只保留前 '+MAX_IMAGES+' 张内嵌图片，已解析的文字仍可全文检索；较后图片请将相应页面另存 PDF 或图片。');
 return {format:ext,parserVersion:2,tool:ext==='ppt'?'CFB / MS-PPT':ext==='doc'?'word-extractor':images.length&&units.every(u=>!u.text)?'内置图片解码器':'内置 Office / 文本解析器',units,images,warnings,characters};
}

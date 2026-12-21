import fs from 'node:fs/promises';
import path from 'node:path';
import {createRequire} from 'node:module';
import {randomUUID,createHash} from 'node:crypto';
const require=createRequire(import.meta.url);

async function withPdf(buffer,read){
  if(!buffer.subarray(0,1024).includes(Buffer.from('%PDF-')))throw Error('不是有效的 PDF 文件');
  const {getDocument}=await import('pdfjs-dist/legacy/build/pdf.mjs');
  const base=path.dirname(require.resolve('pdfjs-dist/package.json'))+path.sep;
  const task=getDocument({data:new Uint8Array(buffer),isEvalSupported:false,useSystemFonts:true,standardFontDataUrl:base+'standard_fonts/',cMapUrl:base+'cmaps/',cMapPacked:true,wasmUrl:base+'wasm/'});
  try{return await read(await task.promise);}
  catch(error){
    if(error.name==='PasswordException')throw Error('PDF 已加密，请先另存为不带密码的副本');
    throw error;
  }finally{await task.destroy();}
}

export const pdfPreviewName=page=>'page-'+page+'.jpg';

export function pdfRegion(value){
  const page=value?.page;
  if(!Number.isSafeInteger(page)||page<1)return null;
  const box=String(value.box||'').split(',').map(Number);
  if(box.length!==4||box.some(n=>!Number.isFinite(n)||n<0||n>1))return null;
  const [x,y,w,h]=box;
  if(w<.002||h<.002||x+w>1.0001||y+h>1.0001)return null;
  const normalized=[x,y,Math.min(w,1-x),Math.min(h,1-y)].map(n=>Number(n.toFixed(5)));
  const hash=createHash('sha256').update(normalized.join(',')).digest('hex').slice(0,16);
  return {page,box:normalized,name:'region-'+page+'-'+hash+'.jpg',label:'第 '+page+' 页 · 框选区域'};
}

export async function renderPdfRegion(file,out,value){
  const region=pdfRegion(value);
  if(!region)throw Error('PDF 框选范围无效');
  await fs.mkdir(out,{recursive:true});
  return withPdf(await fs.readFile(file),async doc=>{
    if(region.page>doc.numPages)throw Error('框选页码不存在');
    const page=await doc.getPage(region.page);
    const base=page.getViewport({scale:1});
    const [x,y,w,h]=region.box;
    const scale=Math.min(6,2000/Math.max(w*base.width,h*base.height));
    const viewport=page.getViewport({scale});
    const {createCanvas}=await import('@napi-rs/canvas');
    const canvas=createCanvas(Math.max(1,Math.ceil(w*viewport.width)),Math.max(1,Math.ceil(h*viewport.height)));
    await page.render({canvasContext:canvas.getContext('2d'),viewport,transform:[1,0,0,1,-x*viewport.width,-y*viewport.height]}).promise;
    const data=canvas.toBuffer('image/jpeg',90);
    const destination=path.join(out,region.name),staging=destination+'.'+randomUUID()+'.tmp';
    try{await fs.writeFile(staging,data);await fs.rename(staging,destination);}
    finally{await fs.rm(staging,{force:true});}
    return {name:region.name,label:region.label,unit:region.page,page:region.page};
  });
}

async function renderPage(page,out){
  const {createCanvas}=await import('@napi-rs/canvas');
  const box=page.getViewport({scale:1});
  const viewport=page.getViewport({scale:Math.min(3,2100/Math.max(box.width,box.height))});
  const canvas=createCanvas(Math.max(1,Math.ceil(viewport.width)),Math.max(1,Math.ceil(viewport.height)));
  await page.render({canvasContext:canvas.getContext('2d'),viewport}).promise;
  const name=pdfPreviewName(page.pageNumber);
  const data=canvas.toBuffer('image/jpeg',88);
  const destination=path.join(out,name);
  const staging=destination+'.'+randomUUID()+'.tmp';
  try{await fs.writeFile(staging,data);await fs.rename(staging,destination);}
  finally{await fs.rm(staging,{force:true});}
  return {name,label:'第 '+page.pageNumber+' 页',page:page.pageNumber,mime:'image/jpeg',bytes:data.length};
}

export async function extractPdf(buffer,out,renderPages){
  return withPdf(buffer,async doc=>{
    const selected=new Set(renderPages.length ? renderPages : Array.from({length:Math.min(3,doc.numPages)},(_,i)=>i+1));
    const units=[],images=[],warnings=[];
    let characters=0;
    for(let index=1;index<=doc.numPages;index++){
      const label='第 '+index+' 页';
      let page,text='',readError=false;
      try{
        page=await doc.getPage(index);
        const content=await page.getTextContent();
        text=content.items.map(item=>item.str===undefined?'':item.str+(item.hasEOL?'\n':' ')).join('').replace(/\u0000/g,'').trim();
      }catch{readError=true;}
      characters+=text.length;
      units.push({index,label,text,...(readError?{readError}:{}),...(text.length<20?{needsVision:true}:{})});
      if(page && selected.has(index) && images.length<8){
        try{images.push(await renderPage(page,out));}
        catch{warnings.push(label+'的视觉预览暂不可用。');}
      }
      page?.cleanup();
    }
    const imagePages=units.filter(unit=>unit.needsVision).length;
    const failed=units.filter(unit=>unit.readError).length;
    if(imagePages)warnings.push(imagePages+' 页文字较少或无法提取，可在提问时按页识图。');
    if(failed)warnings.push(failed+' 页的文字提取失败，仍保留 PDF 页码。');
    return {format:'pdf',tool:'PDF.js',units,images,warnings,characters,pageCount:doc.numPages,fullPageIndex:true};
  });
}

export async function renderPdfPages(file,out,pages){
  await fs.mkdir(out,{recursive:true});
  return withPdf(await fs.readFile(file),async doc=>{
    const images=[];
    for(const index of pages){
      if(index<1||index>doc.numPages)continue;
      let page;
      try{
        page=await doc.getPage(index);
        images.push(await renderPage(page,out));
      }catch{
        // The remaining pages are still useful if one page cannot render.
      }finally{page?.cleanup();}
    }
    return images;
  });
}

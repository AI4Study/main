import {lessonImageQuery} from '../core/interactive-blocks.mjs';
const MAX_IMAGE_BYTES=480*1024;
const COMMONS='https://commons.wikimedia.org';
const imageName=/\.(?:jpe?g|png|webp)$/i;
const USER_AGENT='Yiwen-Shengzhi/1.1 (https://github.com/AI4Study/main)';
const publicEntityQuery=value=>{
  if(typeof value!=='string')return '';
  const normalized=value.normalize('NFKC').trim();
  if(normalized.length>100||/[^\p{L}\p{N} .'’-]/u.test(normalized)||/(?:\d[ .-]*){4,}/.test(normalized))return '';
  const query=lessonImageQuery(normalized.replace(/['’]/g,''));
  return /\p{L}/u.test(query)&&query.split(' ').length<=8?query:'';
};
const description=text=>String(text??'').replace(/<[^>]*>/g,'').replace(/\s+/g,' ').trim().slice(0,180);

function commonsFile(value,hostnames,pathPrefix){
  try{
    const url=new URL(value);
    return url.protocol==='https:'&&hostnames.includes(url.hostname)&&!url.port&&!url.username&&!url.password&&url.pathname.startsWith(pathPrefix)?url.href:'';
  }catch{return '';}
}

export function createLessonImageLookup(fetcher=fetch){
  const cache=new Map();
  let active=0;
  return function lookup(value,{retry=false}={}){
    const query=publicEntityQuery(value),key=query.toLowerCase();
    if(query.length<2)return Promise.resolve(null);
    const cached=cache.get(key);
    if(cached&&cached.expires>Date.now()&&(!retry||cached.expires===Infinity))return cached.promise;
    if(active>=6)return Promise.resolve(null);
    if(cache.size>=48)cache.delete(cache.keys().next().value);
    const entry={expires:Infinity};
    active++;
    entry.promise=search(query,fetcher).catch(()=>null).then(image=>{
      active--;
      entry.expires=Date.now()+(image?30*60_000:5_000);
      return image;
    });
    cache.set(key,entry);
    return entry.promise;
  };
}

async function search(query,fetcher){
  const controller=new AbortController();
  const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(6500)]);
  const options={signal,redirect:'error',headers:{'User-Agent':USER_AGENT}};
  const shorter=query.replace(/\s+(?:apparatus|photograph|photo|picture|real life)\s*$/i,'');
  const simplify=value=>value.toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
  const exact=simplify(shorter);
  const tokens=(shorter.toLowerCase().match(/[\p{L}\p{N}]+/gu)||[])
    .filter(word=>word.length>2&&!['the','and','for','with','from','photo','image'].includes(word));
  const matchTitle=title=>{
    if(!imageName.test(title||'')||/(?:simulation|diagram|schematic|rendering)/i.test(title))return false;
    const core=simplify(title.replace(/^File:/i,'').replace(imageName,''));
    return exact.length>=3&&core.includes(exact)||tokens.length>0&&tokens.every(word=>core.includes(word));
  };
  const score=title=>{
    const core=simplify(String(title||'').replace(/^File:/i,''));
    return (exact.length>=3?(core.startsWith(exact)?10:core.includes(exact)?5:0):0)
      +tokens.filter(word=>word.length>2&&core.includes(word)).length
      +(/\.jpe?g$/i.test(title)?1:0)-(/(?:simulation|diagram|schematic|townscape)/i.test(title)?2:0);
  };
  async function request(endpoint,params){
    const response=await fetcher(new URL(COMMONS+endpoint+'?'+new URLSearchParams(params)),options);
    return response.ok ? response.json() : {};
  }
  const info={action:'query',format:'json',formatversion:'2',prop:'imageinfo',iiprop:'url|extmetadata',
    iiurlwidth:'480',iiextmetadatafilter:'Artist|LicenseShortName'};
  async function actionSearch(){
    const data=await request('/w/api.php',{...info,generator:'search',gsrnamespace:'6',gsrsearch:query,gsrlimit:'6'});
    const pages=(data?.query?.pages||[]).filter(page=>matchTitle(page.title)).sort((a,b)=>score(b.title)-score(a.title)||(a.index||0)-(b.index||0));
    return firstImage(pages,fetcher,options);
  }
  async function restSearch(){
    const data=await request('/w/rest.php/v1/search/page',{q:shorter,limit:'16'});
    const titles=[...new Set((data?.pages||[]).map(page=>page.title))]
      .filter(title=>typeof title==='string'&&title.startsWith('File:')&&matchTitle(title));
    const ranked=titles.sort((a,b)=>score(b)-score(a)).slice(0,8);
    if(!ranked.length)return null;
    const metadata=await request('/w/api.php',{...info,titles:ranked.join('|')});
    const indexed=new Map((metadata?.query?.pages||[]).map(page=>[page.title,page]));
    return firstImage(ranked.map(title=>indexed.get(title)).filter(Boolean),fetcher,options);
  }
  // Begin the independent search before a slow Action API call can use the whole deadline.
  let startFallback;
  const fallbackReady=new Promise(resolve=>{startFallback=resolve;});
  const timer=setTimeout(startFallback,650);
  const primary=actionSearch().catch(()=>null).then(image=>{
    if(!image)startFallback();
    return image;
  });
  const secondary=fallbackReady.then(()=>signal.aborted?null:restSearch());
  const requireImage=async pending=>{
    const image=await pending;
    if(!image)throw Error('No matching Commons photo');
    return image;
  };
  try{return await Promise.any([requireImage(primary),requireImage(secondary)]);}
  catch{return null;}
  finally{
    clearTimeout(timer);
    controller.abort();
    startFallback();
  }
}

async function firstImage(pages,fetcher,options){
  for(const page of pages){
    const file=page.imageinfo?.[0],meta=file?.extmetadata;
    const thumbnail=commonsFile(file?.thumburl||file?.url,['upload.wikimedia.org','thumb.wikimedia.org'],'/wikipedia/commons/');
    const source=commonsFile(file?.descriptionurl,['commons.wikimedia.org'],'/wiki/File:');
    const license=description(meta?.LicenseShortName?.value);
    if(!thumbnail||!source||!license||!imageName.test(page.title||''))continue;
    const image=await fetcher(thumbnail,options).catch(()=>null);
    if(!image)continue;
    const mime=image.headers.get('content-type')?.split(';')[0];
    if(!image.ok||!['image/jpeg','image/png','image/webp'].includes(mime)||Number(image.headers.get('content-length'))>MAX_IMAGE_BYTES){
      await image.body?.cancel();
      continue;
    }
    const chunks=[];
    let size=0;
    try{
      for await(const chunk of image.body||[]){
        size+=chunk.length;
        if(size>MAX_IMAGE_BYTES)break;
        chunks.push(chunk);
      }
    }catch{continue;}
    if(!size||size>MAX_IMAGE_BYTES)continue;
    const bytes=Buffer.concat(chunks,size);
    if(!validImageHeader(bytes,mime))continue;
    return {dataURL:'data:'+mime+';base64,'+bytes.toString('base64'),source,
      title:description(page.title?.replace(/^File:/i,'').replace(/\.[a-z]{2,5}$/i,'')),
      credit:description(meta?.Artist?.value),license};
  }
  return null;
}

function validImageHeader(bytes,mime){
  if(mime==='image/jpeg')return bytes[0]===0xff&&bytes[1]===0xd8&&bytes[2]===0xff;
  if(mime==='image/png')return bytes.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'));
  return bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP';
}

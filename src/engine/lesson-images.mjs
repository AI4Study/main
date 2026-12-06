const MAX_IMAGE_BYTES=480*1024;
const USER_AGENT='Yiwen-Shengzhi/1.1 (https://github.com/AI4Study/main)';
const description=text=>String(text??'').replace(/<[^>]*>/g,'').replace(/\s+/g,' ').trim().slice(0,180);

function commonsFile(value,hostname,pathPrefix){
  try{
    const url=new URL(value);
    return url.protocol==='https:'&&url.hostname===hostname&&!url.port&&!url.username&&!url.password&&url.pathname.startsWith(pathPrefix)?url.href:'';
  }catch{return '';}
}

export function lessonImageQuery(value){
  if(typeof value!=='string')return '';
  return value.normalize('NFKC').replace(/[^\p{L}\p{N}\s.-]/gu,' ').replace(/\s+/g,' ').trim().slice(0,100);
}

export function createLessonImageLookup(fetcher=fetch){
  const cache=new Map();
  let active=0;
  return function lookup(value){
    const query=lessonImageQuery(value),key=query.toLowerCase();
    if(query.length<2)return Promise.resolve(null);
    const cached=cache.get(key);
    if(cached&&cached.expires>Date.now())return cached.promise;
    if(active>=6)return Promise.resolve(null);
    if(cache.size>=48)cache.delete(cache.keys().next().value);
    const entry={expires:Infinity};
    active++;
    entry.promise=search(query,fetcher).catch(()=>null).then(image=>{
      active--;
      entry.expires=Date.now()+(image?30*60_000:30_000);
      return image;
    });
    cache.set(key,entry);
    return entry.promise;
  };
}

async function search(query,fetcher){
  const url=new URL('https://commons.wikimedia.org/w/api.php');
  url.search=new URLSearchParams({
    action:'query',format:'json',formatversion:'2',generator:'search',gsrnamespace:'6',
    gsrsearch:query,gsrlimit:'4',prop:'imageinfo',iiprop:'url|thumbmime|extmetadata',
    iiurlwidth:'640',iiextmetadatafilter:'Artist|LicenseShortName|LicenseUrl',
  });
  const options={signal:AbortSignal.timeout(4500),redirect:'error',headers:{'User-Agent':USER_AGENT}};
  const response=await fetcher(url,options);
  if(!response.ok)return null;
  const pages=(await response.json()).query?.pages||[];
  for(const page of pages.sort((a,b)=>(a.index||0)-(b.index||0))){
    const file=page.imageinfo?.[0],meta=file?.extmetadata;
    const thumbnail=commonsFile(file?.thumburl,'upload.wikimedia.org','/wikipedia/commons/');
    const source=commonsFile(file?.descriptionurl,'commons.wikimedia.org','/wiki/File:');
    const license=description(meta?.LicenseShortName?.value);
    if(!thumbnail||!source||!license)continue;
    const image=await fetcher(thumbnail,options);
    const mime=image.headers.get('content-type')?.split(';')[0];
    if(!image.ok||!['image/jpeg','image/png','image/webp'].includes(mime)||Number(image.headers.get('content-length'))>MAX_IMAGE_BYTES){
      await image.body?.cancel();
      continue;
    }
    const chunks=[];
    let size=0;
    for await(const chunk of image.body||[]){
      size+=chunk.length;
      if(size>MAX_IMAGE_BYTES)break;
      chunks.push(chunk);
    }
    if(!size||size>MAX_IMAGE_BYTES)continue;
    return {dataURL:'data:'+mime+';base64,'+Buffer.concat(chunks).toString('base64'),source,
      title:description(page.title?.replace(/^File:/i,'').replace(/\.[a-z]{2,5}$/i,'')),
      credit:description(meta?.Artist?.value),license};
  }
  return null;
}

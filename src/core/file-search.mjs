import MiniSearch from 'minisearch';

const segmenter=new Intl.Segmenter('zh',{granularity:'word'});
function tokenize(value){
  return Array.from(segmenter.segment(value.normalize('NFKC').toLowerCase()))
    .filter(word=>word.isWordLike).map(word=>word.segment);
}

const ordinal='(?:\\d{1,7}|[零〇一二两三四五六七八九十百千万]{1,12})';
function pageNumber(value){
 if(/^\d+$/.test(value))return Number(value);
 const digits={零:0,〇:0,一:1,二:2,两:2,三:3,四:4,五:5,六:6,七:7,八:8,九:9},powers={十:10,百:100,千:1000,万:10000};
 let total=0,section=0,number=0;
 for(const c of value){if(Object.hasOwn(digits,c))number=digits[c];else if(powers[c]===10000){section+=number;total+=(section||1)*10000;section=number=0;}else if(powers[c]){section+=(number||1)*powers[c];number=0;}else return 0;}
 return total+section+number;
}
function requestedUnits(question,format){
 const pages=new Set(),text=String(question||'').normalize('NFKC');
 const marker=/(?:\bPDF\b|\b(?:PPTX?|ODP)\b|幻灯片|slides?)/giu;
 const kind=value=>/pdf/i.test(value)?'pdf':'presentation';
 const pattern=new RegExp('(?:第\\s*)?('+ordinal+')(?:\\s*页)?\\s*(?:[-–—~～至到]\\s*(?:第\\s*)?('+ordinal+'))?\\s*(页|张(?:幻灯片)?)|\\b(page|pp?|slides?)\\.?\\s*('+ordinal+')(?:\\s*[-–—~]\\s*('+ordinal+'))?|幻灯片\\s*('+ordinal+')(?:\\s*[-–—~～至到]\\s*('+ordinal+'))?','giu');
 for(const match of text.matchAll(pattern)){
  if(match[1]&&!/^第/.test(match[0])&&(/(?:共|有|这份|这本|一个)\s*$/.test(text.slice(0,match.index))||/^的/.test(text.slice(match.index+match[0].length))))continue;
  let target=match[3]?.includes('张')||/^slide/i.test(match[4]||'')||match[7]?'presentation':'';
  const following=text.slice(match.index+match[0].length).match(/^\s*(?:[（(]|in\s+)?(PDF|PPTX?|ODP|幻灯片|slides?)(?=\b|[）)\s，。；、]|$)/i);
  if(!target&&following)target=kind(following[1]);
  if(!target){const previous=[...text.slice(0,match.index).matchAll(marker)].at(-1);if(previous)target=kind(previous[0]);}
  if(target&&target!==format)continue;
  const start=pageNumber(match[1]||match[5]||match[7]),end=pageNumber(match[2]||match[6]||match[8]||String(start));
  if(!start||end<start)continue;
  for(let n=start;n<=end&&pages.size<120;n++)pages.add(n);
  if(pages.size===120)break;
 }
 return pages;
}
export function pdfPagesFromQuestion(question){return requestedUnits(question,'pdf');}

export function createFileIndex(units){
  const index=new MiniSearch({fields:['text','label'],tokenize});
  const passages=[];
  for(const unit of units){
    if(!unit.text)continue;
    for(let offset=0;offset<unit.text.length;offset+=2400){
      passages.push({id:passages.length,unit:unit.index,label:unit.label||'',text:unit.text.slice(offset,offset+2700)});
      if(offset+2700>=unit.text.length)break;
    }
  }
  index.addAll(passages);
  return {index,passages};
}

export function rankFileUnits(units,fullIndex,query,requested){
  if(requested.size)return units.filter(unit=>requested.has(unit.index));
  if(!query || !fullIndex)return units;
  if(/全文|整[份本篇]|逐章|总结|概括|核心内容|主要内容|whole document|entire (?:file|document)|\b(?:overview|summary|summarize)\b/i.test(query)){
    // Sample evenly under the request budget when a full document will not fit.
    // The original page index remains available for targeted follow-ups.
    return coverageOrder(units);
  }
  const found=fullIndex.index.search(query,{combineWith:'OR',boost:{label:2}});
  if(!found.length)return units;
  const available=new Map(units.map(unit=>[unit.index,unit]));
  const selected=[];
  for(const {id} of found){
    const passage=fullIndex.passages[id];
    const unit=available.get(passage.unit);
    if(!unit)continue;
    available.delete(passage.unit);
    selected.push(unit.text.length>4000 ? {...unit,text:passage.text,excerpt:true} : unit);
  }
  return [...selected,...available.values()];
}

export function fileUnitsFromQuestion(question,format){
 if(format==='pdf')return pdfPagesFromQuestion(question);
 return ['pptx','ppt','odp'].includes(format)?requestedUnits(question,'presentation'):new Set();
}

function coverageOrder(units){
  if(units.length<4)return units;
  const ordered=[];
  const add=(first,last)=>{
    if(first>last)return;
    const middle=Math.floor((first+last)/2);
    ordered.push(units[middle]);
    intervals.push([first,middle-1],[middle+1,last]);
  };
  const intervals=[[1,units.length-2]];
  ordered.push(units[0],units.at(-1));
  for(let index=0;index<intervals.length;index++)add(...intervals[index]);
  return ordered;
}

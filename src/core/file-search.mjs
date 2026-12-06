import MiniSearch from 'minisearch';

const segmenter=new Intl.Segmenter('zh',{granularity:'word'});
function tokenize(value){
  return Array.from(segmenter.segment(value.normalize('NFKC').toLowerCase()))
    .filter(word=>word.isWordLike).map(word=>word.segment);
}

export function pdfPagesFromQuestion(question){
  const pages=new Set();
  const text=String(question||'').normalize('NFKC');
  for(const match of text.matchAll(/(?:第\s*)?(\d{1,7})(?:\s*页)?\s*(?:[-–—~～至到]\s*(?:第\s*)?(\d{1,7}))?\s*页|\b(?:page|pp?)\.?\s*(\d{1,7})(?:\s*[-–—~]\s*(\d{1,7}))?/giu)){
    if(match[1]&&!/^第/.test(match[0])&&(/(?:共|有|这份|这本|一个)\s*$/.test(text.slice(0,match.index))||/^的/.test(text.slice(match.index+match[0].length))))continue;
    const start=Number(match[1]||match[3]);
    const end=Number(match[2]||match[4]||start);
    if(!start||end<start)continue;
    for(let page=start;page<=end&&pages.size<120;page++)pages.add(page);
    if(pages.size===120)break;
  }
  return pages;
}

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
  const units=new Set();
  if(!['pptx','odp'].includes(format))return units;
  const text=String(question||'').normalize('NFKC');
  const pattern=/(?:第\s*(\d{1,7})(?:\s*[-–—~～至到]\s*(\d{1,7}))?\s*(?:张|页)(?:幻灯片)?|(?:幻灯片|slides?)\s*(\d{1,7})(?:\s*[-–—~～至到]\s*(\d{1,7}))?)/giu;
  for(const match of text.matchAll(pattern)){
    const start=Number(match[1]||match[3]),end=Number(match[2]||match[4]||start);
    for(let n=start;n>0&&n<=end&&units.size<120;n++)units.add(n);
  }
  return units;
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

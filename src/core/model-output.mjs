// Model responses sometimes include TeX escapes such as \( in JSON strings.
// Keep valid JSON unchanged; repair only invalid string escapes, never syntax.
export function parseModelObject(raw) {
  try { return JSON.parse(raw); } catch { /* Try preserving unknown escapes literally. */ }
  let repaired='',inString=false;
  for(let i=0;i<raw.length;i++){
    const c=raw[i];
    if(c==='"'){inString=!inString;repaired+=c;continue;}
    if(inString&&c==='\\'&&i+1<raw.length){
      const next=raw[++i];repaired+=(/["\\/bfnrtu]/.test(next)?'\\':'\\\\')+next;
    }else repaired+=c;
  }
  try { return JSON.parse(repaired); } catch { return null; }
}

export function scanModelObjects(raw,{positions=false}={}) {
  const text=String(raw??''),objects=[];let start=-1,depth=0,inString=false,escape=false;
  for(let i=0;i<text.length;i++){
    const c=text[i];
    if(inString){if(escape)escape=false;else if(c==='\\')escape=true;else if(c==='"')inString=false;continue;}
    if(c==='"'){if(depth)inString=true;continue;}
    if(c==='{'){if(!depth)start=i;depth++;}
    else if(c==='}'&&depth&&!--depth){const value=parseModelObject(text.slice(start,i+1));if(value&&typeof value==='object'&&!Array.isArray(value))objects.push(positions?{value,start,end:i+1}:value);}
  }
  return objects;
}

// A model may join adjacent blocks with a comma instead of closing the
// object. Split before JSON.parse discards the first "t". Also works on
// incomplete streams, so text stays visible while a figure is being written.
export function separateAnswerBlocks(raw) {
  if (!/,\s*"t"\s*:/.test(raw)) return raw;
  let depth=0, quoted=false, typed=false, start=0, result='';
  const type=/\s*"t"\s*:\s*"(?:text|view|visual|guide|saved)"/y;
  for(let i=0;i<raw.length;i++){
    const c=raw[i];
    if(quoted){
      if(c==='\\')i++;
      else if(c==='"')quoted=false;
      continue;
    }
    if(c==='"'&&depth){quoted=true;continue;}
    if(c==='{'||c==='['){
      if(!depth)typed=false;
      depth++;
    }else if(c==='}'||c===']'){
      if(depth)depth--;
    }
    if(depth!==1||(c!=='{'&&c!==','))continue;
    type.lastIndex=i+1;
    if(!type.test(raw))continue;
    if(typed){
      result+=raw.slice(start,i)+'}\n{';
      start=i+1;
    }
    typed=true;
  }
  return result+raw.slice(start);
}

// A leading figure can be built early, but it belongs after the first complete
// prose block. A finished, figure-only response may show its figure at once.
export function placeLeadingVisuals(source,{allowVisualOnly=false}={}) {
  if(!/"(?:view|visual|visual-slot)"/.test(source))return source;
  const records=scanModelObjects(source,{positions:true});
  const firstProse=records.find(({value})=>value.t==='text'&&typeof value.md==='string'&&value.md.trim());
  if(!firstProse&&allowVisualOnly)return source;
  const leading=records.filter(({value,start})=>['view','visual','visual-slot'].includes(value.t)&&(!firstProse||start<firstProse.start));
  if(!leading.length)return source;
  let prefix='',offset=0;
  for(const record of leading){prefix+=source.slice(offset,record.start);offset=record.end;}
  if(!firstProse)return prefix+source.slice(offset);
  return prefix+source.slice(offset,firstProse.end)+'\n'+leading.map(({start,end})=>source.slice(start,end)).join('\n')+'\n'+source.slice(firstProse.end);
}

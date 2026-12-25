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

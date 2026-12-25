import {parseModelObject} from './model-output.mjs';

// The model writes ordinary Markdown. Only standalone @@ records outside
// fenced code are controls. The existing client, audit and history formats
// still consume text/view/guide objects, including older JSONL answers.
export function createAnswerStream() {
  let pending='', fence='', open=false, legacy=false, first=true, sent=0;
  const quote=s=>JSON.stringify(s).slice(1,-1);
  function push(chunk,final=false){
    if(legacy)return chunk;
    pending+=chunk;
    let output='';
    function close(){
      if(open)output+='"}\n';
      open=false;
    }
    function prose(s){
      if(!s)return;
      if(!open)output+='{"t":"text","md":"';
      open=true;
      output+=quote(s);
    }
    if(first){
      const head=pending.trimStart();
      if(!final&&(!head||(/^\{\s*(?:"(?:t"?)?\s*:?\s*)?$/.test(head))))return '';
      first=false;
      if(/^\{\s*"t"\s*:/.test(head)){
        legacy=true;
        return pending;
      }
    }
    for(;;){
      const end=pending.indexOf('\n');
      const complete=end>=0||final;
      const line=end<0?pending:pending.slice(0,end+1);
      const trimmed=line.trimStart();
      const control=!fence&&trimmed.startsWith('@@{');
      if(control){
        if(!complete)break;
        const record=parseModelObject(trimmed.slice(2));
        if(['view','visual','guide'].includes(record?.t)){
          close();
          output+=JSON.stringify(record)+'\n';
        }
        // Never expose a malformed drawing request as prose.
      }else{
        if(!complete&&!fence&&'@@{'.startsWith(trimmed))break;
        prose(line.slice(sent));
        if(!complete){sent=line.length;break;}
        const marker=line.match(/^ {0,3}(`{3,}|~{3,})/u)?.[1];
        if(marker){
          if(!fence)fence=marker;
          else if(marker.startsWith(fence)&&line.trim()===marker)fence='';
        }
      }
      sent=0;
      pending=end<0?'':pending.slice(end+1);
      if(!pending)break;
    }
    if(final)close();
    return output;
  }
  return {push};
}

export function encodeAnswer(text){
  return createAnswerStream().push(text,true);
}

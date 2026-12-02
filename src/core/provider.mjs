export function endpoint(base,protocol='chat') {
  const u=new URL(base);u.pathname=u.pathname.replace(/\/+$/,'');
  const suffix=protocol==='responses'?'/responses':'/chat/completions';
  if(/\/(chat\/completions|responses)$/.test(u.pathname))u.pathname=u.pathname.replace(/\/(chat\/completions|responses)$/,suffix);
  else u.pathname+=suffix;return u.toString();
}
export function parseJSON(text){let s=text.trim().replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,'');try{return JSON.parse(s);}catch{throw new Error('模型返回的JSON格式不完整，请重试或调整Prompt；已有内容已保留');}}
export function safeError(error,key=''){let s=String(error?.message||error);if(key)s=s.split(key).join('[已隐藏密钥]');return s.replace(/Bearer\s+[^\s"']+/gi,'Bearer [已隐藏]').slice(0,400);}
export async function* sseData(body){const reader=body.getReader();const dec=new TextDecoder();let buffer='';try{while(true){const {done,value}=await reader.read();buffer+=dec.decode(value,{stream:!done});let at;while((at=buffer.search(/\r?\n\r?\n/))>=0){const m=buffer.slice(at).match(/^\r?\n\r?\n/)[0];const block=buffer.slice(0,at);buffer=buffer.slice(at+m.length);const data=block.split(/\r?\n/).filter(l=>l.startsWith('data:')).map(l=>l.slice(5).trimStart()).join('\n');if(data)yield data;}if(done){if(buffer.trim()){const data=buffer.split(/\r?\n/).filter(l=>l.startsWith('data:')).map(l=>l.slice(5).trimStart()).join('\n');if(data)yield data;}break;}if(buffer.length>2e6)throw new Error('API流式响应过大');}}finally{await reader.cancel().catch(()=>{});reader.releaseLock();}}
export async function complete(config,{system,user,signal,onDelta=()=>{},onStatus=()=>{},fast=false,images=[]},fetcher=fetch){
  if(!config.apiKey||!config.model)throw new Error('请先在设置中填写模型名称和API密钥');
  if(!Array.isArray(images)||images.length>6||images.some(i=>!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(i.url)||i.url.length>8e6))throw new Error('图片输入无效或过大');
  const protocol=config.protocol||'chat';
  const chatContent=images.length?[{type:'text',text:user},...images.flatMap(i=>[{type:'text',text:'以下图片来源：'+i.label},{type:'image_url',image_url:{url:i.url}}])]:user;
  const responseContent=images.length?[{role:'user',content:[{type:'input_text',text:user},...images.flatMap(i=>[{type:'input_text',text:'以下图片来源：'+i.label},{type:'input_image',image_url:i.url}])]}]:user;
  const messages=[{role:'system',content:system},{role:'user',content:chatContent}];
  const body=protocol==='responses'?{model:config.model,instructions:system,input:responseContent,stream:true}:{model:config.model,messages,stream:true};
  if(['low','medium','high','max'].includes(config.reasoningEffort)){
    if(protocol==='responses')body.reasoning={effort:config.reasoningEffort};
    else body.reasoning_effort=config.reasoningEffort;
  }
  // Only the official K3.1 Chat endpoint has a documented low-effort fast path.
  if((fast||!config.reasoningEffort)&&protocol==='chat'&&['api.moonshot.cn','api.moonshot.ai'].includes(new URL(config.baseUrl).hostname)&&/^kimi-k3\.1-pro(?:-highspeed)?$/.test(config.model))body.reasoning_effort='low';
  const timeoutSeconds=Number.isInteger(config.timeoutSeconds)&&config.timeoutSeconds>=30&&config.timeoutSeconds<=900?config.timeoutSeconds:600;
  const timeoutSignal=AbortSignal.timeout(timeoutSeconds*1000);
  try{
    onStatus('正在连接模型服务');
    const res=await fetcher(endpoint(config.baseUrl,protocol),{method:'POST',headers:{'Content-Type':'application/json','Authorization':`Bearer ${config.apiKey}`},body:JSON.stringify(body),signal:signal?AbortSignal.any([signal,timeoutSignal]):timeoutSignal,redirect:'error'});
    if(!res.ok){const label={400:images.length?'接口不接受本次图片请求，请确认模型支持视觉输入；可关闭原图发送，仅使用已解析文字':'请求参数不被接口接受，请检查协议、模型名和推理档位',401:'密钥无效或已过期',403:'接口拒绝访问',404:'接口路径或模型不存在',429:'请求过多或额度不足'}[res.status]||'服务端请求失败';throw Object.assign(new Error(`${label}（HTTP ${res.status}）`),{httpStatus:res.status,retryable:res.status===429||res.status>=500});}
    onStatus('服务已响应，等待正文');
    let text='';let ended=false;
    let thinking=false,writing=false;
    if(!(res.headers.get('content-type')||'').includes('text/event-stream')){const j=await res.json();text=j.choices?.[0]?.message?.content??j.output?.flatMap(o=>o.content||[]).map(c=>c.text||'').join('')??'';if(typeof text!=='string')throw new Error('接口响应缺少文本');onStatus('正在接收正文');onDelta(text);}
    else for await(const raw of sseData(res.body)){
      if(raw==='[DONE]'){ended=true;break;}const j=JSON.parse(raw);
      if(j.error||j.type==='error'||j.type==='response.failed')throw new Error('模型服务返回错误，请检查模型和额度');
      if(j.type==='response.incomplete')throw new Error('模型输出达到限制，内容尚未完整，请减少步数后重试');
      const choice=j.choices?.[0];if(choice?.finish_reason==='length')throw new Error('模型输出达到长度限制，请减少步数后重试');
      if(!thinking&&!writing&&(choice?.delta?.reasoning_content||j.type==='response.reasoning_summary_text.delta'||j.type==='response.reasoning_text.delta')){thinking=true;onStatus('模型正在推理，尚未返回正文');}
      if(choice?.finish_reason)ended=true;if(j.type==='response.completed')ended=true;
      const delta=protocol==='responses'?(j.type==='response.output_text.delta'?j.delta:''):(choice?.delta?.content||'');
      if(typeof delta==='string'&&delta){if(!writing){writing=true;onStatus('正在接收正文');}text+=delta;if(text.length>200000)throw new Error('模型输出过长');onDelta(delta);}
    }
    if(!text.trim())throw new Error('模型未返回可用文本');
    if((res.headers.get('content-type')||'').includes('text/event-stream')&&!ended)throw new Error('连接提前断开，请重试；已有内容已保留');
    return text;
  }catch(e){if(signal?.aborted)throw new Error('已停止生成');if(timeoutSignal.aborted||e.name==='TimeoutError')throw new Error(`模型响应超过 ${timeoutSeconds} 秒，请检查网络，或在高级设置中延长超时时间`);throw Object.assign(new Error(safeError(e,config.apiKey)),{httpStatus:e.httpStatus,retryable:e.retryable});}
}

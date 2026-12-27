import {AsyncLocalStorage} from 'node:async_hooks';
import {Context} from '@deepseek-ai/cordis';
import LlmRuntime,{BlockAssembler,LlmAdapter,LlmError} from '@deepseek-ai/dsh-llm';

export function modelsEndpoint(base) {
  const u=new URL(base);u.username='';u.password='';u.search='';u.hash='';
  let path=u.pathname.replace(/\/+$/,'').replace(/\/(chat\/completions|responses)$/,'');
  if(!path.endsWith('/models'))path+='/models';
  u.pathname=path.startsWith('/')?path:'/'+path;
  return u.toString();
}
export function modelIds(payload) {
  const rows=Array.isArray(payload?.data)?payload.data:Array.isArray(payload?.models)?payload.models:[];
  const ids=[];
  for(const row of rows){const id=(typeof row==='string'?row:row?.id||'').trim();if(id&&!ids.includes(id))ids.push(id);if(ids.length>=200)break;}
  return ids;
}
export async function listProviderModels({baseUrl,apiKey,fetcher=fetch,signal}) {
  let u;try{u=new URL(baseUrl);}catch{throw new Error('请输入有效的 OpenAI 格式接口地址');}
  const local=['localhost','127.0.0.1','[::1]'].includes(u.hostname);
  if(!['https:','http:'].includes(u.protocol)||u.protocol==='http:'&&!local||u.username||u.password)throw new Error('请填写 OpenAI 格式的 HTTPS 接口地址');
  const response=await fetcher(modelsEndpoint(baseUrl),{method:'GET',headers:{Authorization:'Bearer '+apiKey,Accept:'application/json'},signal});
  const text=await response.text();
  let payload={};try{payload=text?JSON.parse(text):{};}catch{payload={};}
  if(!response.ok)throw new Error(payload?.error?.message||payload?.message||('模型列表请求失败（'+response.status+'）'));
  const models=modelIds(payload);
  if(!models.length)throw new Error('接口没有返回可选模型');
  return models;
}
export function endpoint(base,protocol='chat') {
  const u=new URL(base),path=u.pathname.replace(/\/+$/,'');
  const suffix=protocol==='responses'?'/responses':'/chat/completions';
  // An empty URL pathname is normalized back to "/" by the setter. Compose
  // the final path first so a bare API host never receives a double slash.
  u.pathname=/\/(chat\/completions|responses)$/.test(path)?path.replace(/\/(chat\/completions|responses)$/,suffix):path+suffix;
  return u.toString();
}
export function parseJSON(text){let s=text.trim().replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,'');try{return JSON.parse(s);}catch{throw new Error('模型返回的JSON格式不完整，请重试或调整Prompt；已有内容已保留');}}
export function safeError(error,key=''){let s=String(error?.message||error);if(key)s=s.split(key).join('[已隐藏密钥]');return s.replace(/Bearer\s+[^\s"']+/gi,'Bearer [已隐藏]').slice(0,400);}
export async function* sseData(body){const reader=body.getReader();const dec=new TextDecoder();let buffer='';try{while(true){const {done,value}=await reader.read();buffer+=dec.decode(value,{stream:!done});let at;while((at=buffer.search(/\r?\n\r?\n/))>=0){const m=buffer.slice(at).match(/^\r?\n\r?\n/)[0];const block=buffer.slice(0,at);buffer=buffer.slice(at+m.length);const data=block.split(/\r?\n/).filter(l=>l.startsWith('data:')).map(l=>l.slice(5).trimStart()).join('\n');if(data)yield data;}if(done){if(buffer.trim()){const data=buffer.split(/\r?\n/).filter(l=>l.startsWith('data:')).map(l=>l.slice(5).trimStart()).join('\n');if(data)yield data;}break;}if(buffer.length>2e6)throw new Error('API流式响应过大');}}finally{await reader.cancel().catch(()=>{});reader.releaseLock();}}
const configuredRequest=new AsyncLocalStorage();
const CHAT='studio-chat';
const RESPONSES='studio-responses';
const textBlock=text=>({type:'text',text});
const messageText=message=>message.content.filter(block=>block.type==='text').map(block=>block.text).join('\n');

export const providerRoute=config=>config.protocol==='responses'?RESPONSES:CHAT;

function hostnameOf(config){try{return new URL(config.baseUrl).hostname.toLowerCase();}catch{return '';}}
function isMoonshotKimi(config){
  return providerRoute(config)===CHAT&&['api.moonshot.cn','api.moonshot.ai'].includes(hostnameOf(config))&&/^kimi-k3\.1-pro(?:-highspeed)?$/.test(config.model);
}
// Alibaba Cloud MaaS hosts DeepSeek hybrid models that think by default. With no level chosen,
// low keeps the first visible sentence fast; callers retry without it if the endpoint rejects the field.
export function usesAliyunDeepSeek(config){
  const host=hostnameOf(config);
  return providerRoute(config)===CHAT&&(host==='aliyuncs.com'||host.endsWith('.aliyuncs.com'))&&/^deepseek-/i.test(String(config.model||''));
}
// Model Studio's DeepSeek Chat guide explicitly renders this deployment's
// reasoning_content in the client. Other Chat gateways have no such contract.
// https://help.aliyun.com/zh/model-studio/deepseek-api
function hasPublishedAliyunThinking(config){
  if(!usesAliyunDeepSeek(config)||!/^deepseek-v4\.1-flash(?:-1017|-1214)?$/.test(config.model))return false;
  const url=new URL(config.baseUrl);
  return url.protocol==='https:'&&!url.port&&!url.username&&!url.password&&
    url.hostname.endsWith('.maas.aliyuncs.com')&&/^\/compatible-mode\/v1(?:\/chat\/completions)?\/?$/.test(url.pathname);
}
export function resolveReasoningEffort(config,{fast=false,auto=true}={}){
  const chosen=['low','medium','high','max'].includes(config.reasoningEffort)?config.reasoningEffort:undefined;
  if((fast||(auto&&!chosen))&&isMoonshotKimi(config))return 'low';
  if(auto&&!chosen&&usesAliyunDeepSeek(config))return 'low';
  return chosen;
}

export function withModelProvider(config,options,run) {
  return configuredRequest.run({config,fetcher:options.fetcher??fetch,onStatus:options.onStatus??(()=>{}),onReasoning:options.onReasoning??(()=>{}),onFirstBody:options.onFirstBody,onDeltaTiming:options.onDeltaTiming,images:options.images??[]},run);
}

export async function attachLlm(context,fibers=null) {
  const runtime=context.plugin(LlmRuntime);
  fibers?.push(runtime);
  await runtime.await();
  context.llm.registerAdapter([CHAT,RESPONSES],new StudioAdapter());
  return context.llm;
}

function usageOf(data) {
  const usage=data.usage ?? data.response?.usage;
  const input=usage?.prompt_tokens ?? usage?.input_tokens;
  const output=usage?.completion_tokens ?? usage?.output_tokens;
  if(!Number.isInteger(input)||!Number.isInteger(output)||input<0||output<0)return;
  const cached=usage.prompt_tokens_details?.cached_tokens ?? usage.input_tokens_details?.cached_tokens;
  const cacheReadTokens=Number.isInteger(cached)&&cached>0&&cached<=input ? cached : 0;
  return {inputTokens:input-cacheReadTokens,outputTokens:output,totalTokens:input+output,...(cacheReadTokens ? {cacheReadTokens} : {})};
}

function wireBody(options,images) {
  const protocol=options.provider===RESPONSES?'responses':'chat';
  const system=[options.system,...options.messages.filter(message=>message.role==='system').map(messageText)].filter(Boolean).join('\n\n');
  const messages=[];
  for(const message of options.messages){
    if(message.role!=='user'&&message.role!=='assistant')continue;
    const content=messageText(message);
    const preceding=messages.at(-1);
    if(preceding?.role===message.role)preceding.content+='\n\n'+content;
    else messages.push({role:message.role,content});
  }
  const last=messages.at(-1);
  if(images.length && last?.role==='user'){
    last.content=protocol==='chat'
      ? [textBlock(last.content),...images.flatMap(i=>[textBlock('以下图片来源：'+i.label),{type:'image_url',image_url:{url:i.url}}])]
      : [{type:'input_text',text:last.content},...images.flatMap(i=>[{type:'input_text',text:'以下图片来源：'+i.label},{type:'input_image',image_url:i.url}])];
  }
  const body=protocol==='responses'
    ? {model:options.model,instructions:system,input:messages.length===1&&typeof last.content==='string'?last.content:messages,stream:true}
    : {model:options.model,messages:[...(system?[{role:'system',content:system}]:[]),...messages],stream:true};
  if(options.reasoningEffort){
    if(protocol==='responses')body.reasoning={effort:options.reasoningEffort};
    else body.reasoning_effort=options.reasoningEffort;
  }
  if(options.maxTokens)body[protocol==='responses'?'max_output_tokens':'max_tokens']=options.maxTokens;
  return {protocol,body};
}

function providerFailure(status,images) {
  const label={400:images.length?'接口不接受本次图片请求，请确认模型支持视觉输入；可关闭原图发送，仅使用已解析文字':'请求参数不被接口接受，请检查协议、模型名和推理档位',401:'密钥无效或已过期',403:'接口拒绝访问',404:'接口路径或模型不存在',429:'请求过多或额度不足'}[status]||'服务端请求失败';
  const code={400:'INVALID_REQUEST',401:'AUTH',403:'AUTH',404:'MODEL_NOT_FOUND',429:'RATE_LIMIT'}[status]||'PROVIDER_ERROR';
  return new LlmError(label+'（HTTP '+status+'）',code,{status});
}

class StudioAdapter extends LlmAdapter {
  async resolveModel(provider,model) {
    return {...await super.resolveModel(provider,model),reasoning:{efforts:['low','medium','high','max'].map(id=>({id,name:id}))}};
  }

  async *stream(options) {
    const {config,fetcher,onStatus,onReasoning,onFirstBody,onDeltaTiming,images}=configuredRequest.getStore();
    const requestImages=options.purpose==='compaction'?[]:images;
    const {protocol,body}=wireBody(options,requestImages);
    const publishesChatThinking=protocol==='chat'&&hasPublishedAliyunThinking(config);
    onStatus('正在连接模型服务');
    const sentAt=performance.now();
    let firstBody=false;
    const response=await fetcher(endpoint(config.baseUrl,protocol),{
      method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+config.apiKey},
      body:JSON.stringify(body),signal:options.signal,redirect:'error',
    });
    if(!response.ok)throw providerFailure(response.status,requestImages);
    onStatus('服务已响应，等待正文');
    const streaming=(response.headers.get('content-type')||'').includes('text/event-stream');
    let ended=!streaming,finish={kind:'stop'},length=0,thinking=false;
    let privateReasoningLength=0;
    const summaryParts=new Map();
    function reportPrivateReasoning(text){
      if(typeof text!=='string'||!text||privateReasoningLength>=30000)return;
      const delta=text.slice(0,30000-privateReasoningLength);
      privateReasoningLength+=delta.length;
      onReasoning(delta,'reasoning');
    }
    function reportSummary(text,outputIndex,summaryIndex,complete=false){
      if(typeof text!=='string'||!text)return;
      const key=String(outputIndex??0)+':'+String(summaryIndex??0);
      const previous=summaryParts.get(key)||'';
      const delta=complete?(text.startsWith(previous)?text.slice(previous.length):''):text;
      if(!delta)return;
      summaryParts.set(key,previous+delta);
      onReasoning(delta,'summary');
    }
    function reportResponseSummary(output,{includePrivate=false}={}){
      for(const [i,item] of (Array.isArray(output)?output:[]).entries()){
        if(item.type!=='reasoning')continue;
        if(includePrivate)for(const block of item.content||[]){
          if(block.type==='reasoning_text')reportPrivateReasoning(block.text);
        }
        const published=item.summary?.length?item.summary:item.content||[];
        for(const [j,block] of published.entries()){
          if(block.type==='summary_text')reportSummary(block.text,i,j,true);
        }
      }
    }
    const packets=streaming?sseData(response.body):[await response.json()];
    for await(const packet of packets){
      if(packet==='[DONE]'){ended=true;break;}
      const data=typeof packet==='string'?JSON.parse(packet):packet;
      if(data.error||data.type==='error'||data.type==='response.failed')throw Error('模型服务返回错误，请检查模型和额度');
      const choice=data.choices?.[0];
      if(data.type==='response.incomplete'||choice?.finish_reason==='length'){
        finish={kind:'max-tokens'};
        ended=true;
      }
      const publicDelta=protocol==='responses'&&data.type==='response.reasoning_summary_text.delta';
      const publicDone=protocol==='responses'&&data.type==='response.reasoning_summary_text.done';
      const reasoningDelta=protocol==='responses'
        ? data.type==='response.reasoning_text.delta'?data.delta:''
        : streaming?choice?.delta?.reasoning_content:choice?.message?.reasoning_content;
      if(!thinking&&!length&&(reasoningDelta||publicDelta||publicDone)){
        thinking=true;
        onStatus('正在思考并组织语言');
      }
      if(publishesChatThinking&&typeof reasoningDelta==='string'&&reasoningDelta)onReasoning(reasoningDelta,'published');
      else reportPrivateReasoning(reasoningDelta);
      if(publicDelta||publicDone)reportSummary(publicDelta?data.delta:data.text,data.output_index,data.summary_index,publicDone);
      if(protocol==='responses'){
        if(data.type==='response.reasoning_summary_part.done'&&data.part?.type==='summary_text'){
          reportSummary(data.part.text,data.output_index,data.summary_index,true);
        }
        if(data.type==='response.completed')reportResponseSummary(data.response?.output);
        else if(!streaming)reportResponseSummary(data.output,{includePrivate:true});
      }
      const delta=streaming
        ? protocol==='responses' ? (data.type==='response.output_text.delta'?data.delta:'') : choice?.delta?.content
        : choice?.message?.content??data.output?.filter(item=>item.type!=='reasoning').flatMap(item=>item.content||[]).map(block=>block.text||'').join('');
      if(typeof delta==='string'&&delta){
        const elapsed=Math.round(performance.now()-sentAt);
        onDeltaTiming?.(elapsed);
        if(!firstBody&&delta.trim()){
          firstBody=true;
          onFirstBody?.(elapsed);
        }
        if(!length)onStatus('正在接收正文');
        length+=delta.length;
        if(length>200000)throw Error('模型输出过长');
        yield {type:'text-delta',index:0,text:delta};
      }
      const usage=usageOf(data);
      if(usage)yield {type:'usage',usage};
      if(choice?.finish_reason||data.type==='response.completed')ended=true;
    }
    if(!ended)throw Error('连接提前断开，请重试；已有内容已保留');
    yield {type:'finish',reason:finish};
  }
}

let sharedLlm;
export async function complete(config,{
  system,user,history=[],signal,onDelta=()=>{},onStatus=()=>{},onReasoning=()=>{},onFirstBody,requestId,onUsage=()=>{},fast=false,images=[],autoEffort=true,
},fetcher=fetch){
  if(!config.apiKey||!config.model)throw Error('请先在设置中填写模型名称和API密钥');
  if(!Array.isArray(images)||images.length>6||images.some(i=>!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(i.url)||i.url.length>8e6))throw Error('图片输入无效或过大');
  const timeoutSeconds=Number.isInteger(config.timeoutSeconds)&&config.timeoutSeconds>=30&&config.timeoutSeconds<=900?config.timeoutSeconds:600;
  const timeout=AbortSignal.timeout(timeoutSeconds*1000);
  const reasoningEffort=resolveReasoningEffort(config,{fast,auto:autoEffort});
  const assembler=new BlockAssembler();
  try {
    sharedLlm??=attachLlm(new Context());
    const llm=await sharedLlm;
    const options={
      provider:providerRoute(config),model:config.model,system,reasoningEffort,
      messages:[...history,{role:'user',content:[textBlock(user)]}],
      signal:signal?AbortSignal.any([signal,timeout]):timeout,
    };
    let arrivalMs;
    await withModelProvider(config,{fetcher,onStatus,onReasoning,onFirstBody:ms=>onFirstBody?.(ms,requestId),onDeltaTiming:ms=>{arrivalMs=ms;},images},async()=>{
      for await(const chunk of llm.stream(options)){
        assembler.push(chunk);
        if(chunk.type==='text-delta')onDelta(chunk.text,arrivalMs);
      }
    });
    const {finish,usage}=assembler;
    if(finish.kind==='error'||finish.kind==='aborted')throw LlmError.fromFailure(finish.failure);
    if(finish.kind==='max-tokens')throw Error('模型输出达到长度限制，请减少步数后重试');
    const text=assembler.blocks().filter(block=>block.type==='text').map(block=>block.text).join('');
    if(!text.trim())throw Error('模型未返回可用文本');
    if(usage)onUsage(usage);
    return text;
  }catch(error){
    if(signal?.aborted)throw Error('已停止生成');
    if(timeout.aborted||error.name==='TimeoutError')throw Error('模型响应超过 '+timeoutSeconds+' 秒，请检查网络，或在高级设置中延长超时时间');
    const httpStatus=error.failure?.status;
    throw Object.assign(Error(safeError(error,config.apiKey)),{httpStatus,retryable:httpStatus===429||httpStatus>=500});
  }
}

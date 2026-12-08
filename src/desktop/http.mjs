import {quickBlocks} from '../core/quick-session.mjs';
import fs from 'node:fs';import path from 'node:path';import {randomUUID} from 'node:crypto';import {standaloneHTML} from '../engine/standalone.mjs';
const desktopFile=name=>fs.readFileSync(new URL('./'+name,import.meta.url));
const embeddedPreview=html=>html.replace('</head>','<style>header.top,footer{display:none}.wrap{padding:16px}.qa{margin:12px 0 24px}</style></head>');
const send=(res,type,data,status=200,offline=false)=>{res.writeHead(status,{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':offline?"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'":"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'"});res.end(data);};
export async function readJSON(req){let raw='';for await(const c of req){raw+=c;if(raw.length>1048576)throw new Error('内容过长');}return JSON.parse(raw);}
function cleanBlocks(blocks){return (Array.isArray(blocks)?blocks:[]).slice(0,16).map(b=>b?.t==='text'?{t:'text',md:String(b.md||'').slice(0,20000)}:b?.t==='view'&&['draw','steps'].includes(b.kind)?{t:'view',kind:b.kind,title:String(b.title||'').slice(0,120),alt:String(b.alt||'').slice(0,400),svg:String(b.svg||'').slice(0,65536),steps:Array.isArray(b.steps)?b.steps.slice(0,16).map(s=>({md:String(s.md||'').slice(0,2000),say:String(s.say||'').slice(0,500)})):[]}:null).filter(Boolean);}
export function desktopHTTP(prompts,root){const previews=new Map();return async(req,res,url)=>{const brand={'logo.svg':'image/svg+xml','yiwen-logo-layered.svg':'image/svg+xml','question-mark-handdrawn.svg':'image/svg+xml','fonts/OpeningXing.woff':'font/woff'};if(req.method==='GET'&&url.pathname.startsWith('/desktop-assets/brand/')){const name=url.pathname.slice(22);if(!Object.hasOwn(brand,name)){send(res,'text/plain','Not found',404);return true;}send(res,brand[name],fs.readFileSync(new URL('../../assets/brand/'+name,import.meta.url)));return true;}const assets=new Set(['home.js','styles.css','shared.js','provider-form.js','stream.js','opening.js','opening.css']);if(url.pathname.startsWith('/desktop-assets/')){const name=url.pathname.slice(16);if(!assets.has(name)){send(res,'text/plain','Not found',404);return true;}send(res,name.endsWith('.css')?'text/css; charset=utf-8':'text/javascript; charset=utf-8',desktopFile(name));return true;}
 if(['/prompts/','/quick/'].includes(url.pathname)&&req.method==='GET'){
  res.writeHead(302,{Location:url.pathname==='/prompts/'?'/?settings=1':'/','Cache-Control':'no-store'});res.end();return true;
 }
 if(url.pathname==='/api/desktop/prompts'){
  try {
   let data;
   if(req.method==='GET')data=prompts.list();
   else if(req.method==='POST'){
    const body=await readJSON(req);
    data=body.action==='create-discipline'?prompts.createDiscipline(body):prompts.save(body.id,body.content);
   }else throw Error('不支持的方法');
   send(res,'application/json',JSON.stringify({ok:true,data}));
  }catch(error){send(res,'application/json',JSON.stringify({ok:false,error:error.message}),400);}
  return true;
 }
 if(req.method==='POST'&&['/api/desktop/render','/api/desktop/keep-quick'].includes(url.pathname)){const input=await readJSON(req);if(url.pathname.endsWith('render')&&Array.isArray(input.turns)){const turns=input.turns.slice(-24).map(t=>({q:String(t.question||'').slice(0,2000),blocks:quickBlocks(t.blocks)}));if(!turns.length||turns.some(t=>!t.q||!t.blocks.length)){send(res,'application/json',JSON.stringify({error:'讲解内容不完整'}),400);return true;}const html=standaloneHTML({title:turns[0].q.slice(0,40),groups:[{title:'',items:turns}]});const id=randomUUID();previews.set(id,embeddedPreview(html));if(previews.size>20)previews.delete(previews.keys().next().value);send(res,'application/json',JSON.stringify({html,url:'/api/desktop/preview?id='+id}));return true;}const question=String(input.question||'').trim().slice(0,2000);const blocks=cleanBlocks(input.blocks);if(!question||!blocks.length){send(res,'application/json',JSON.stringify({error:'内容不能为空'}),400);return true;}if(url.pathname.endsWith('render')){const html=standaloneHTML({title:question.slice(0,40),groups:[{title:'',items:[{q:question,blocks}]}]});const id=randomUUID();previews.set(id,embeddedPreview(html));if(previews.size>20)previews.delete(previews.keys().next().value);send(res,'application/json',JSON.stringify({html,url:'/api/desktop/preview?id='+id}));return true;}
 const slug='quick-'+Date.now().toString(36)+'-'+randomUUID().slice(0,6);const dir=path.join(root,slug);fs.mkdirSync(path.join(dir,'data','qa'),{recursive:true});const now=new Date().toISOString();fs.writeFileSync(path.join(dir,'topic.json'),JSON.stringify({schema:2,slug,title:question.slice(0,40),scope:question,order:'concrete',createdAt:now,starters:[],sources:[]}));fs.writeFileSync(path.join(dir,'data','qa','quick.json'),JSON.stringify({id:'quick',q:question,at:now,blocks,retention:'kept'}));send(res,'application/json',JSON.stringify({slug}));return true;}
 if(req.method==='GET'&&url.pathname==='/api/desktop/preview'){const html=previews.get(url.searchParams.get('id'));send(res,'text/html; charset=utf-8',html||'预览已过期，请重新生成',html?200:404,true);return true;}
 return false;};}
export const desktopHome=()=>desktopFile('home.html');

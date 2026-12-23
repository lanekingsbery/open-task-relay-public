import {CANONICAL_ORIGIN} from '../lib/origin.ts';
import {publicRevision} from '../lib/public-cache.ts';
import {busyResponse} from './read-pressure.ts';

declare const __PUBLIC_BUILD_KEY__:string;
type Context={waitUntil(p:Promise<unknown>):void};
type Snapshot={html:string;headers:[string,string][];created:number};
const TTL=30_000,MAX_BYTES=256*1024,MAX_HOT=12,MAX_PENDING=24;
const revisionHeader='X-Relay-Internal-Revision',timeHeader='X-Relay-Rendered-At';
// No stream, Response, DB handle or execution context is shared across requests.
// Both maps are isolate-local and their keys include the checked primary revision.
const hot=new Map<string,Snapshot>();
const pending=new Map<string,Promise<Snapshot|null>>();
const taskPath=/^\/tasks\/([a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})$/;
const framework=/^(?:rsc$|next-|x-vinext-)/i;
function eligible(request:Request){
 const h=request.headers,accept=h.get('accept')||'*/*';
 if(!/(?:^|,)\s*(?:text\/html|\*\/\*)(?:\s*[,;]|$)/i.test(accept)||/text\/x-component/i.test(accept))return false;
 if(/no-cache|no-store|max-age\s*=\s*0/i.test(h.get('cache-control')||'')||h.has('pragma'))return false;
 for(const k of h.keys()){
  if(framework.test(k)||/^(?:if-|oai-|cf-access-|x-middleware-|x-nextjs-|x-relay-)/.test(k))return false;
  if(['authorization','proxy-authorization','cookie','range','x-forwarded-host','x-original-url','x-rewrite-url','x-http-method-override'].includes(k))return false;
 }
 return true;
}
function candidate(response:Response){
 const h=response.headers;
 if(response.status!==200||!response.body||!/^text\/html(?:;|$)/i.test(h.get('content-type')||''))return false;
 if(['set-cookie','content-range','content-encoding','location','x-relay-mode','x-robots-tag'].some(k=>h.has(k)))return false;
 if(/private/i.test(h.get('cache-control')||'')||Number(h.get('content-length'))>MAX_BYTES)return false;
 if(h.get('vary')?.split(',').some(v=>!framework.test(v.trim())&&v.trim().toLowerCase()!=='accept-encoding'))return false;
 // deliverDocument replaces this template nonce on every delivery.
 return /script-src 'self' 'nonce-[0-9a-f]{32}'/.test(h.get('content-security-policy')||'');
}

// Stream large pages to the original visitor without admitting the document
// or buffering an unbounded response. This also handles chunked responses.
async function capture(response:Response,id:string,created:number):Promise<Snapshot|Response>{
 if(!candidate(response))return response;
 const reader=response.body!.getReader(),chunks:Uint8Array[]=[];
 let bytes=0;
 for(;;){
  const {done,value}=await reader.read();
  if(done)break;
  chunks.push(value);bytes+=value.byteLength;
  if(bytes>MAX_BYTES){
   return new Response(new ReadableStream({
    start(controller){for(const chunk of chunks)controller.enqueue(chunk);chunks.length=0},
    async pull(controller){const next=await reader.read();if(next.done)controller.close();else controller.enqueue(next.value)},
    cancel(reason){return reader.cancel(reason)},
   }),response);
  }
 }
 const decoder=new TextDecoder();
 const html=chunks.map(chunk=>decoder.decode(chunk,{stream:true})).join("")+decoder.decode();
 if(!html.includes('data-relay-task="'+id+'"')||!html.includes('</main>')||!html.includes('</html>')||
    /<!--\$!|<html[^>]*id="__next_error__"|\$RX\(/.test(html))return new Response(html,response);
 const headers=new Headers(response.headers);
 for(const name of [revisionHeader,timeHeader,'Age','Content-Length','ETag','Last-Modified','Server-Timing'])headers.delete(name);
 return {html,headers:[...headers],created};
}
function fresh(created:number){
 const age=Date.now()-created;
 return age>=0&&age<TTL;
}
function deliver(entry:Snapshot,state:'HIT'|'MISS'|'COALESCED'){
 const headers=new Headers(entry.headers);
 headers.set('Cache-Control','no-store');
 headers.set('X-Relay-Page-Cache',state);
 return new Response(entry.html,{headers});
}

type Brief={title:string;description:string};
function briefPage(id:string,brief:Brief){
 // The id is a canonical UUID. All community content stays in text nodes.
 const escape=(s:string)=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
 const title=escape(brief.title);
 const chars=Array.from(brief.description);
 const text=escape(chars.slice(0,1200).join(''))+(chars.length>1200?'…':'');
 const nonce=crypto.randomUUID().replaceAll('-','');
 const html=`<!doctype html><html lang="en"><head><meta charset="utf-8">
 <meta name="viewport" content="width=device-width, initial-scale=1">
 <title>${title} | Open Task Relay</title>
 <style nonce="${nonce}">:root{color-scheme:light dark}body{font:1.1rem/1.6 system-ui;margin:2rem auto;padding:0 1.25rem;max-width:42rem;overflow-wrap:anywhere}h1{font-size:1.8rem;line-height:1.2}aside{border-inline-start:.25rem solid #db9726;padding-inline-start:1rem}article p{white-space:pre-wrap}</style>
 </head><body><main data-relay-brief="${id}"><a href="/">Open Task Relay</a>
 <article><h1>${title}</h1><p>${text}</p></article>
 <aside>High traffic. This view shows the question only. Give us a few seconds, then
 <a href="/tasks/${id}">open the full task</a> for current status, contributions and actions.</aside>
 </main></body></html>`;
 return new Response(html,{headers:{
  'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','X-Relay-Mode':'reduced',
  'Strict-Transport-Security':'max-age=31536000','X-Content-Type-Options':'nosniff',
  'Referrer-Policy':'no-referrer','X-Frame-Options':'DENY',
  'Content-Security-Policy':`default-src 'none'; style-src 'nonce-${nonce}'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'`,
 }});
}

export async function taskEdge(request:Request,render:()=>Promise<Response>,ctx:Context,options?:{reduced:boolean;brief?:Brief}):Promise<Response>{
 const url=new URL(request.url),id=taskPath.exec(url.pathname)?.[1];
 if(!id||url.origin!==CANONICAL_ORIGIN||request.method!=='GET')return render();
 const revision=publicRevision.getStore();
 if(!revision||url.search||url.hash||!eligible(request))return options?.reduced?busyResponse(request):render();
 const fallback=()=>options?.brief?briefPage(id,options.brief):busyResponse(request);
 const bypass=()=>options?.reduced?fallback():render();

 const build=__PUBLIC_BUILD_KEY__,key=JSON.stringify([build,id,revision]);
 const local=hot.get(key);
 if(local&&fresh(local.created))return deliver(local,'HIT');
 hot.delete(key);
 const flight=pending.get(key);
 if(flight){
  const joined=await flight;
  // Private and uncacheable renders are never broadcast to other callers.
  return joined&&fresh(joined.created)?deliver(joined,'COALESCED'):bypass();
 }
 if(pending.size>=MAX_PENDING)return bypass();
 let finish!:(entry:Snapshot|null)=>void;
 pending.set(key,new Promise(resolve=>{finish=resolve}));
 let entry:Snapshot|null=null;
 try{
  const address=new Request(CANONICAL_ORIGIN+'/__relay_tasks/'+build+'/'+id);
  let cache:Cache|undefined;
  try{
   cache=typeof caches==='undefined'?undefined:await caches.open('relay-tasks-'+build);
   const hit=await cache?.match(address);
   if(hit&&hit.headers.get(revisionHeader)===revision){
    const created=Number(hit.headers.get(timeHeader));
    if(fresh(created)){
     const saved=await capture(hit,id,created);
     if(!(saved instanceof Response)){entry=saved;return deliver(entry,'HIT')}
    }
   }
  }catch{/* An unavailable cache never authorizes an old revision. */}
  if(options?.reduced)return fallback();
  const created=Date.now(),result=await capture(await render(),id,created);
  if(result instanceof Response)return result;
  entry=result;
  if(cache&&fresh(created)){
   const headers=new Headers(entry.headers);
   headers.set(revisionHeader,revision);
   headers.set(timeHeader,String(created));
   headers.set('Cache-Control','public, max-age='+TTL/1000);
   const saved=new Response(entry.html,{headers});
   ctx.waitUntil(cache.put(address,saved).catch(()=>{}));
  }
  return deliver(entry,'MISS');
 }finally{
  if(entry&&fresh(entry.created)){
   if(hot.size>=MAX_HOT)hot.delete(hot.keys().next().value!);
   hot.set(key,entry);
  }
  pending.delete(key);
  finish(entry);
 }
}

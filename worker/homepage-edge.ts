import {publicRevision} from '../lib/public-cache.ts';
import type {DB} from '../lib/commons.ts';
import {requestTiming} from '../lib/request-timing.ts';
import {CANONICAL_ORIGIN} from '../lib/origin.ts';
declare const __PUBLIC_BUILD_KEY__:string;
const FRESH=45_000, RETAIN=165_000;
// Only the named Worker cache can check the current database revision.
const policy='no-store';
const revisionHeader='X-Relay-Internal-Revision';
type Context={waitUntil(p:Promise<unknown>):void};
let generation=0;
const refreshing=new Set<string>();
function keyFor(origin:string){return new Request(origin+'/__relay_home/'+__PUBLIC_BUILD_KEY__);}
async function edge(){try{return typeof caches==='undefined'?null:await caches.open('relay-home-'+__PUBLIC_BUILD_KEY__);}catch{return null;}}
export async function invalidateHomepageHTML(origin:string){generation++;const cache=await edge();try{await cache?.delete(keyFor(origin));}catch{/* Short expiry bounds other locations and cache failures. */}}
function eligible(request:Request){const url=new URL(request.url);return url.origin===CANONICAL_ORIGIN&&url.pathname==='/'&&!url.search&&request.method==='GET'&&!['authorization','cookie','range','cf-access-jwt-assertion'].some(h=>request.headers.has(h))&&![...request.headers.keys()].some(k=>k==='rsc'||k.startsWith('next-')||k.startsWith('x-vinext-'));}
export async function homepageEdge(request:Request,render:()=>Promise<Response>,ctx:Context,db:DB):Promise<Response>{
 const path=new URL(request.url).pathname.replace(/\.rsc$/,'');
 if(!['GET','HEAD'].includes(request.method)||!/^\/(?:index|tasks(?:\/.*)?|trophy-case(?:\/.*)?)?$/.test(path)){
  return publicRevision.run(null,render);
 }
 // Every moderation decision appends an event in the same D1 batch. Reading
 // the last row uses the rowid index even when timestamps tie. Unrelated
 // events merely cause a conservative refresh. Never expose event IDs.
 let revision:string|null=null;
 try{
  const record=await db.prepare('SELECT rowid AS seq, hex(id) AS tag FROM events ORDER BY rowid DESC LIMIT 1').first<{seq:number;tag:string}>();
  revision=record?record.seq+'-'+record.tag:'empty';
 }catch{/* No revision means no cache, including in-memory projections. */}
 if(revision===null||!eligible(request))return publicRevision.run(revision,render);
 return publicRevision.run(revision,()=>cachedHome(request,render,ctx,revision));
}
async function cachedHome(request:Request,render:()=>Promise<Response>,ctx:Context,version:string):Promise<Response>{
 const start=performance.now(),cache=await edge(),key=keyFor(new URL(request.url).origin);
 const refresh=/(?:no-cache|no-store|max-age=0)/i.test(request.headers.get('cache-control')||'');
 const deliver=(response:Response,state:string,cached=false)=>{const h=new Headers(response.headers);h.set('Cache-Control',policy);h.delete(revisionHeader);h.set('X-Relay-Page-Cache',state);if(cached){h.delete('Server-Timing');h.set('Age',String(Math.max(0,Math.floor((Date.now()-Number(h.get('X-Relay-Rendered-At')))/1000))));}h.append('Server-Timing',`worker;dur=${(performance.now()-start).toFixed(1)}, home_cache;desc="${state}"`);return new Response(response.body,{status:response.status,headers:h});};
 const fill=async(background=false)=>{
  const revision=generation;
  const response=await requestTiming.run({d1:0,queries:0,data:0},async()=>{
   const rendered=await render();
   if(rendered.status!==200||rendered.headers.has('set-cookie')||!rendered.headers.get('content-type')?.includes('text/html')||rendered.headers.get('vary')?.includes('*')||/private/i.test(rendered.headers.get('cache-control')||''))return rendered;
   const body=await rendered.arrayBuffer(),h=new Headers(rendered.headers),t=requestTiming.getStore()!;
   // A partial home page can still render with status 200. Do not replace a
   // healthy snapshot with a temporary failure or cache it in a browser.
   if(t.incomplete){
    h.set('Cache-Control','no-store');
    return new Response(body,{status:200,headers:h});
   }
   h.set('X-Relay-Rendered-At',String(Date.now()));h.set('Cache-Control',policy);
   h.append('Server-Timing',`home_render;dur=${(performance.now()-start).toFixed(1)}, home_data;dur=${t.data.toFixed(1)}, d1;dur=${t.d1.toFixed(1)};desc="${t.queries} queries; summed wall time"`);
   return new Response(body,{status:200,headers:h});
  });
  if(response.headers.has('X-Relay-Rendered-At')&&cache&&revision===generation){
   const saved=response.clone();
   saved.headers.set(revisionHeader,version);
   saved.headers.set('Cache-Control',`public, max-age=${RETAIN/1000}`);
   const persist=async()=>{
    try{await cache.put(key,saved);if(revision!==generation)await cache.delete(key);}
    catch{/* Storage is optional. */}
   };
   // A cold visitor need not wait for storage. A background refresh keeps
   // its lock until the new entry is readable by the next request.
   if(background)await persist();
   else ctx.waitUntil(persist());
  }
  return response;
 };
 if(cache&&!refresh){try{const hit=await cache.match(key);if(hit?.headers.get(revisionHeader)===version){const age=Date.now()-Number(hit.headers.get('X-Relay-Rendered-At'));if(age>=0&&age<RETAIN){if(age>=FRESH&&!refreshing.has(key.url)){refreshing.add(key.url);ctx.waitUntil(fill(true).then(()=>{},()=>{}).finally(()=>refreshing.delete(key.url)));}return deliver(hit,age<FRESH?'HIT':'STALE',true);}}}catch{/* Render on cache failures. */}}
 const response=await fill();if(!response.headers.has('X-Relay-Rendered-At'))return response;
 return deliver(response,cache?'MISS':'BYPASS');
}

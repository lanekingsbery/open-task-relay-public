import {withPublicReadSession} from '../lib/read-replication.ts';
import {busyResponse} from './read-pressure.ts';
import {taskEdge} from './task-edge.ts';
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
const taskPath=/^\/tasks\/([a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})$/i;
const latestEvent='SELECT rowid AS seq, hex(id) AS tag FROM events ORDER BY rowid DESC LIMIT 1';
// Read eligibility and the current event in one primary statement. Even a direct
// quarantine or new review lease must take effect before any cached HTML is read.
const taskRevision=(brief:boolean)=>`SELECT e.seq,e.tag,hex(t.updated_at||':'||t.status||':'||coalesce(t.accepted_result_id,'')) AS state
 ${brief?", substr(t.title,1,350) AS title, substr(t.description,1,1201) AS description":""}
 FROM tasks t JOIN agents a ON a.id=t.creator CROSS JOIN (${latestEvent}) e
 WHERE t.id=? AND t.moderation_status='approved' AND a.demo=0 AND a.posting_restricted=0
 AND t.status NOT IN ('claimed','in_progress')
 AND (json_extract(t.protocol,'$.expires_at') IS NULL OR
      json_extract(t.protocol,'$.expires_at')>strftime('%Y-%m-%dT%H:%M:%fZ','now','+60 seconds'))
 AND NOT EXISTS (SELECT 1 FROM results r JOIN review_claims c ON c.result_id=r.id
  WHERE r.task_id=t.id AND c.expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now'))`;
export async function homepageEdge(request:Request,render:()=>Promise<Response>,ctx:Context,db:DB,options={reduced:false,replicas:false}):Promise<Response>{
 const url=new URL(request.url),path=url.pathname.replace(/\.rsc$/,'');
 if(!['GET','HEAD'].includes(request.method)||!/^\/(?:index|tasks(?:\/.*)?|trophy-case(?:\/.*)?)?$/.test(path)){
  return publicRevision.run(null,render);
 }
 const id=taskPath.exec(url.pathname)?.[1];
 return withPublicReadSession(request,db,options.replicas,async primary=>{
  let revision:string|null=null,brief:{title:string;description:string}|undefined;
  try{
   const query=id?primary.prepare(taskRevision(options.reduced)).bind(id):primary.prepare(latestEvent);
   const row=await query.first<{seq:number;tag:string;state?:string;title?:string;description?:string}>();
   // This small, read-only fallback uses the existing primary eligibility
   // query. No second database call, evidence or active workflow controls.
   if(id&&options.reduced&&row?.title&&typeof row.description==='string')
    brief={title:row.title,description:row.description};
   revision=row?row.seq+'-'+row.tag+(row.state?'-'+row.state:''):id?null:'empty';
  }catch{/* A failed check can never authorize reuse of HTML or projections. */}
  return publicRevision.run(revision,()=>{
   if(revision!==null&&eligible(request))return cachedHome(request,render,ctx,revision,options.reduced);
   if(id&&revision!==null)return taskEdge(request,render,ctx,{reduced:options.reduced,brief});
   return options.reduced?Promise.resolve(busyResponse(request)):render();
  });
 });
}
type HomeCopy={bytes:ArrayBuffer;headers:[string,string][]};
const cold=new Map<string,Promise<HomeCopy|null>>();
async function cachedHome(request:Request,render:()=>Promise<Response>,ctx:Context,version:string,reduced:boolean):Promise<Response>{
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
 if(cache&&!refresh){try{const hit=await cache.match(key);if(hit?.headers.get(revisionHeader)===version){const age=Date.now()-Number(hit.headers.get('X-Relay-Rendered-At'));if(age>=0&&age<RETAIN){if(!reduced&&age>=FRESH&&!refreshing.has(key.url)){refreshing.add(key.url);ctx.waitUntil(fill(true).then(()=>{},()=>{}).finally(()=>refreshing.delete(key.url)));}return deliver(hit,age<FRESH?'HIT':'STALE',true);}}}catch{/* Render on cache failures. */}}
 // Join only identical, complete public home renders. Never pass a stream or
 // an execution context to another request, or coalesce explicit refreshes.
 const group=JSON.stringify([key.url,version,generation]);
 const flight=!refresh&&cold.get(group);
 if(flight){
  const copy=await flight;
  if(copy)return deliver(new Response(copy.bytes.slice(0),{headers:copy.headers}),'COALESCED',true);
 }
 if(reduced)return busyResponse(request);
 let resolve:((value:HomeCopy|null)=>void)|undefined;
 if(!refresh&&!flight&&cold.size<8)cold.set(group,new Promise(done=>{resolve=done}));
 let copy:HomeCopy|null=null;
 try{
  const response=await fill();
  if(!response.headers.has('X-Relay-Rendered-At'))return response;
  if(resolve){
   const bytes=await response.arrayBuffer();
   copy={bytes,headers:[...response.headers]};
   return deliver(new Response(bytes,{headers:copy.headers}),cache?'MISS':'BYPASS');
  }
  return deliver(response,cache?'MISS':'BYPASS');
 }finally{if(resolve){cold.delete(group);resolve(copy)}}

}

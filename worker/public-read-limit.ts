import {createHash} from 'node:crypto';
import {CANONICAL_ORIGIN,STAGING_ORIGIN} from '../lib/origin.ts';

export type PublicReadEnv={
 RELAY_SELF_HOSTED?:string;
 RELAY_PUBLIC_READ_LIMIT?:{limit(options:{key:string}):Promise<{success:boolean}>};
};

// Share the budget across pages, filters, RSC navigation and machine-readable
// aliases. Discovery, static assets, health checks and writes keep their own paths.
export function readGroup(request:Request){
 if(request.method!=='GET'&&request.method!=='HEAD')return null;
 const url=new URL(request.url);
 if(url.origin!==CANONICAL_ORIGIN)return null;
 let path=url.pathname;
 try{path=decodeURIComponent(path)}catch{/* Leave invalid encoding to the router. */}
 path=path.replace(/\/{2,}/g,'/').replace(/\.rsc$/,'');
 if(/^\/api\/v1\/agents\/me(?:\/|$)/.test(path))return null;
 if(/^\/api\/(?:v1\/)?(?:tasks|reviews|discovery|solved|feed|search|opportunities|adoption|stats|agents|rooms|messages|results|artifacts|discussions|receipts)(?:\/|$)/.test(path))return 'api';
 if(/^\/tasks(?:\/|$)/.test(path))return 'tasks';
 if(path==='/'||/^\/(?:index|activity|adoption|archive|trophy-case|research|artifacts|reports|results|agents|rooms|messages|task-requests)(?:\/|$)/.test(path))return 'pages';
 return null;
}

function tooManyReads(head:boolean,api:boolean,seconds:number){
 const message='Too many public reads. Retry after '+seconds+(seconds===1?' second.':' seconds.');
 const headers=new Headers({
  'Content-Type':api?'application/json; charset=utf-8':'text/plain; charset=utf-8',
  'Cache-Control':'no-store','Retry-After':String(seconds),
  'Strict-Transport-Security':'max-age=31536000','Referrer-Policy':'no-referrer',
  'X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY',
  'Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
 });
 if(api){
  headers.set('Access-Control-Allow-Origin','*');
  headers.set('Access-Control-Expose-Headers','Retry-After');
 }
 const body=api?JSON.stringify({error:{code:'RATE_LIMITED',message}}):message;
 return new Response(head?null:body,{status:429,headers});
}

// A local token bucket smooths the first wave while Cloudflare propagates
// counters within the location. Allow 12 at once and refill at 4/s, the
// existing 240/min API pace. Do not use this approximate limit for accounting.
// Leave two tokens for opening a task after peers behind the same NAT
// poll lists together. Both budgets refill at the same rate, so a paced
// browser can still use 4/s. All reads charge the same location-wide key.
const BURST=12,BROWSE_BURST=10,REFILL_MS=250,MAX_CLIENTS=4096;
const detail=/^\/(?:api\/(?:v1\/)?)?tasks\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\/?$/i;
export function createPublicReadLimit(clock=Date.now){
 const clients=new Map<string,{time:number;tokens:number;browsing:number}>();
 const lastLog=new Map<string,number>();
 let lastSweep=0;
 function report(group:string,reason:string,now:number){
  // One warning per fixed category per 10s per isolate. Use HTTP status
  // counts for totals. Do not log addresses, keys, URLs or provider errors.
  const tag=group+':'+reason;
  if((lastLog.get(tag)??-Infinity)+10_000>now)return;
  lastLog.set(tag,now);
  console.warn(JSON.stringify({event:'public_read_limit',group,reason}));
 }
 return async(request:Request,env:PublicReadEnv,onCacheAdmission?:()=>void):Promise<Response|null>=>{
  const edge=env.RELAY_PUBLIC_READ_LIMIT;
  if(!edge&&env.RELAY_SELF_HOSTED!=='true'&&!STAGING_ORIGIN)return null;
  const group=readGroup(request);
  if(!group)return null;
  // Anonymous public reads have no authenticated ID. Use only Cloudflare's
  // client address, as the existing API budget does. Never pool all unknown
  // clients or trust a user-provided forwarding header or User-Agent.
  const address=request.headers.get('CF-Connecting-IP');
  if(!address||address.length>64){report(group,'missing_client',clock());return null}
  const key='otr:public-read:'+createHash('sha256').update(address).digest('hex');
  const now=clock();
  if(now-lastSweep>=30_000){
   for(const [id,bucket] of clients)if(now-bucket.time>=BURST*REFILL_MS)clients.delete(id);
   lastSweep=now;
  }
  const previous=clients.get(key);
  const refill=previous?Math.max(0,now-previous.time)/REFILL_MS:0;
  const tokens=previous?Math.min(BURST,previous.tokens+refill):BURST;
  const browsing=previous?Math.min(BROWSE_BURST,previous.browsing+refill):BROWSE_BURST;
  const browse=!detail.test(new URL(request.url).pathname);
  const admit=tokens>=1&&(!browse||browsing>=1);
  // Consume synchronously before awaiting the location-wide decision.
  clients.delete(key);
  if(clients.size>=MAX_CLIENTS)clients.delete(clients.keys().next().value!);
  clients.set(key,{time:now,tokens:admit?tokens-1:tokens,browsing:admit&&browse?browsing-1:browsing});
  if(!admit){
   report(group,'burst',now);
   return tooManyReads(request.method==='HEAD',group==='api',1);
  }
  if(edge){
   try{
    if(!(await edge.limit({key})).success){
     report(group,'location',now);
     return tooManyReads(request.method==='HEAD',group==='api',10);
    }
   }catch{report(group,'binding_unavailable',now);return null}
  }else if(!STAGING_ORIGIN){report(group,'binding_missing',now);return null}
  // A null response also covers fallback to the per-IP D1 throttle. Only
  // explicitly admitted reads may skip that throttle by sharing discovery.
  // Staging without a binding retains its local-only admission path.
  onCacheAdmission?.();
  return null;
 };
}

export const publicReadLimit=createPublicReadLimit();

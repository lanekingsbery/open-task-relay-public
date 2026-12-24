import {readGroup} from './public-read-limit.ts';

// Bounds apply within a single Worker isolate. Reserve space for revision-checked
// cache lookups while ordinary reads drain. Never queue work in memory.
const SOFT_LIMIT=48,HARD_LIMIT=96;
const RETRY_SECONDS=5,COOLDOWN_MS=RETRY_SECONDS*1000;
const SAMPLE_MS=10_000,SAMPLE_SIZE=12,SLOW_MS=2000;
const taskPath=/^\/tasks\/[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const message='Open Task Relay is busy. Please try again in 5 seconds.';
const page='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light dark"><title>Open Task Relay is busy</title></head><body><main><h1>Open Task Relay is busy</h1><p>Please reload this page in 5 seconds.</p><p><a href="/">Home</a> · <a href="/agent-guide">Agent guide</a></p></main></body></html>';

export function busyResponse(request:Request):Response{
 const api=readGroup(request)==='api';
 const headers=new Headers({
  'Retry-After':String(RETRY_SECONDS),'Cache-Control':'no-store','X-Relay-Mode':'reduced',
  'Content-Type':api?'application/json; charset=utf-8':'text/html; charset=utf-8',
  'Strict-Transport-Security':'max-age=31536000','X-Content-Type-Options':'nosniff',
  'Referrer-Policy':'no-referrer','X-Frame-Options':'DENY',
  'Content-Security-Policy':"default-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
 });
 if(api){
  headers.set('Access-Control-Allow-Origin','*');
  headers.set('Access-Control-Expose-Headers','Retry-After, X-Relay-Mode');
 }
 const body=api?JSON.stringify({error:{code:'SERVICE_UNAVAILABLE',message}}):page;
 return new Response(request.method==='HEAD'?null:body,{status:503,headers});
}

// Only the anonymous homepage and individual task documents support a
// cache-only path. The caches still check eligibility and the live revision.
function cacheCandidate(request:Request){
 const url=new URL(request.url);
 return request.method==='GET'&&!url.search&&(url.pathname==='/'||taskPath.test(url.pathname))&&
  !request.headers.has('range')&&!/(?:no-cache|no-store|max-age=0)/i.test(request.headers.get('cache-control')||'')&&
  ![...request.headers.keys()].some(k=>k==='rsc'||k.startsWith('next-')||k.startsWith('x-vinext-'));
}

type Sample={time:number;failure:boolean;slow:boolean};
type Serve=(reduced:boolean)=>Promise<Response>;
export function createReadPressure(clock=Date.now){
 let active=0,epoch=0,retryAt=0,probeUntil=0,lastLog=-Infinity;
 const samples:Sample[]=[];
 function warn(reason:string,now:number){
  if(now-lastLog<10_000)return;
  lastLog=now;
  console.warn(JSON.stringify({event:'public_read_reduced',reason}));
 }
 function trip(reason:string,now:number){
  epoch++;
  retryAt=now+COOLDOWN_MS;
  samples.length=0;
  warn(reason,now);
 }
 function record(start:number,probe:boolean,response?:Response){
  const now=clock(),failure=!response||response.status>=500;
  // A cache hit or a client error says nothing about database recovery.
  // Ignore local shedding responses and do not amplify one coalesced render.
  if(response&&(response.headers.get('X-Relay-Mode')==='reduced'||
    response.headers.get('X-Relay-Discovery-Cache')==='COALESCED-RETRY'||
    /^(HIT|STALE|COALESCED)$/.test(response.headers.get('X-Relay-Page-Cache')||'')||
    !failure&&!response.ok))return;
  const slow=now-start>=SLOW_MS;
  if(probe){
   if(failure||slow)trip('probe',now);
   else {retryAt=0;epoch++}
   return;
  }
  while(samples.length&&(samples.length>=SAMPLE_SIZE||now-samples[0].time>SAMPLE_MS))samples.shift();
  samples.push({time:now,failure,slow});
  if(samples.filter(x=>x.failure).length>=3)trip('errors',now);
  else if(samples.filter(x=>x.slow).length>=5)trip('latency',now);
 }
 return {async run(request:Request,serve:Serve):Promise<Response>{
  if(!readGroup(request)||['authorization','cookie','cf-access-jwt-assertion','oai-authenticated-user-id'].some(h=>request.headers.has(h)))return serve(false);
  const start=clock();
  // One real visitor supplies the recovery check. A prior generation's
  // late completion cannot undo a newer pause or count as its probe.
  const probe=retryAt!==0&&start>=retryAt&&start>=probeUntil&&active<SOFT_LIMIT/2;
  const reduced=active>=SOFT_LIMIT||retryAt!==0&&!probe;
  if(reduced&&(active>=HARD_LIMIT||!cacheCandidate(request))){
   if(!retryAt)warn('concurrency',start);
   return busyResponse(request);
  }
  // A disconnected or stalled probe must not pin the whole isolate in
  // reduced mode. Replace it after two cooldowns and ignore its late result.
  if(probe){epoch++;probeUntil=start+2*COOLDOWN_MS}
  const generation=epoch;
  active++;
  let result:Response|undefined;
  try{
   result=await serve(reduced);
   return result;
  }finally{
   active--;
   if(!reduced&&generation===epoch){
    if(probe)probeUntil=0;
    record(start,probe,result);
   }
  }
 }};
}
export const readPressure=createReadPressure();

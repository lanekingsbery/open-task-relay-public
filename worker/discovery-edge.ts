import {createHash} from 'node:crypto';
import {completionReviewWhere} from '../lib/acceptance-readiness.ts';
import {firstReviewWhere} from '../lib/first-review.ts';
import type {DB} from '../lib/commons.ts';
import {CANONICAL_ORIGIN,STAGING_ORIGIN} from '../lib/origin.ts';

declare const __PUBLIC_BUILD_KEY__:string;
const TASKS='/api/tasks?view=summary&max_leg_minutes=5&limit=10';
const REVIEWS='/api/reviews?limit=10';
export const DISCOVERY_CHANGES='/api/discovery/changes';
const TTL_MS=12_000, MAX_BYTES=192*1024, POLL_SECONDS=900, LIMIT=10;
const frameworkVary=new Set(['rsc','next-router-state-tree','next-router-prefetch','next-router-segment-prefetch','next-url','x-vinext-interception-context','x-vinext-interception-id','x-vinext-mounted-slots','x-vinext-rsc-render-mode','x-vinext-rsc-state-fingerprint']);
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const stamp=/^[a-zA-Z0-9_-]{16}$/;
const cursorEntry=/^[tr]:[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
type Row={completion_review_needed?:boolean;relay_leg?:{related_result_id?:string};id?:string;task_id?:string;result_id?:string;kind?:string;status?:string;review_status?:string;task_title?:string;title?:string;detail_url?:string;review_expires_at?:string};
type Member={task:string;status?:string;completion?:boolean;result?:string;reviewExpires?:string};
type Snapshot={body:string;headers:[string,string][];revision:string;created:number;members:Member[]};
type Context={waitUntil(p:Promise<unknown>):void};
type Canonical=typeof TASKS|typeof REVIEWS;
type Read=(request:Request)=>Promise<Response>;
type DeltaItem={key:string;task_id:string;result_id?:string;kind:string;status?:string;title?:string;detail_url:string};
type Cursor={v:1;entries:[string,string][]};

function listPath(url:URL):Canonical|null{
 const query=url.searchParams, keys=[...query.keys()];
 if(url.pathname==='/api/reviews'&&keys.length>=1&&keys.length<=2&&new Set(keys).size===keys.length&&
  keys.every(x=>x==='limit'||x==='kind')&&query.get('limit')==='10'&&(query.get('kind')??'all')==='all')return REVIEWS;
 if(url.pathname==='/api/tasks'&&keys.length===3&&query.get('view')==='summary'&&query.get('limit')==='10'&&query.get('max_leg_minutes')==='5')return TASKS;
 return null;
}

function shared(request:Request){
 if(request.method!=='GET')return false;
 for(const name of request.headers.keys()){
  if(/^(?:cf-access-|oai-|x-middleware-|next-|x-nextjs-|x-vinext-|x-relay-)/.test(name)||
    ['authorization','proxy-authorization','cookie','range','rsc','pragma','x-original-url','x-rewrite-url','x-http-method-override','x-forwarded-host'].includes(name))return false;
 }
 return !/no-cache|no-store|max-age\s*=\s*0/i.test(request.headers.get('cache-control')||'');
}

function responseOK(r:Response){
 return r.status===200&&r.headers.get('content-type')?.toLowerCase().startsWith('application/json')&&
  !['set-cookie','content-range','content-encoding','location'].some(k=>r.headers.has(k))&&
  // Vinext adds its HTML navigation selectors even to JSON route responses.
  // shared() rejects each of them on requests admitted to this cache.
  !r.headers.get('vary')?.split(',').some(v=>!frameworkVary.has(v.trim().toLowerCase()))&&
  !/private/i.test(r.headers.get('cache-control')||'');
}
function unpack(body:string,kind:Canonical):{rows:Row[];members:Member[]}|null{
 try {
  const rows=JSON.parse(body)?.data?.items;
  if(!Array.isArray(rows)||rows.length>LIMIT)return null;
  const members:Member[]=[];
  for(const row of rows){
   const id=row?.[kind===REVIEWS?'task_id':'id'];
   if(kind===TASKS&&typeof row?.status!=='string')return null;
   if(typeof id!=='string'||!uuid.test(id)||kind===REVIEWS&&(typeof row.result_id!=='string'||!uuid.test(row.result_id)))return null;
   members.push(kind===REVIEWS
    ?{task:id,result:row.result_id,completion:row.kind==='completion',reviewExpires:row.review_expires_at??undefined}
    :{task:id,status:row.status,completion:Boolean(row.completion_review_needed),result:row.completion_review_needed?row.relay_leg?.related_result_id:undefined});
  }
  return {rows,members};
 }catch{return null;}
}

// The mutation journal invalidates across isolates. The exact cached member
// visibility check also catches a direct quarantine or owner demo-state change
// without a journal event. Never reuse a snapshot when primary validation fails.
async function revision(db:DB,members:Member[]){
 try{
  // Ignore a short tail of new account registrations. Bound the reverse
  // rowid seek even during signup bursts. A distinct fallback namespace
  // invalidates older snapshots when the relevant event leaves the window.
  const journal=`SELECT coalesce((
    SELECT rowid||'-'||hex(id) FROM events
    WHERE rowid>=(SELECT max(rowid) FROM events)-8 AND NOT (entity_type='agents' AND action='registered')
    ORDER BY rowid DESC LIMIT 1
   ),(SELECT 'tail-'||rowid||'-'||hex(id) FROM events ORDER BY rowid DESC LIMIT 1),'empty') AS revision`;
  if(!members.length)return (await db.prepare(journal).first<{revision:string}>())?.revision??null;
  // Only compile the review predicates for pages that actually carry
  // result IDs. Completion starters use their exact latest candidate.
  const resultCheck=members.some(member=>member.result)?`EXISTS(
      SELECT 1 FROM results r WHERE r.id=json_extract(i.value,'$.result') AND r.task_id=t.id
      AND CASE WHEN json_extract(i.value,'$.completion') THEN (${completionReviewWhere}) ELSE (${firstReviewWhere}) END
      AND coalesce(json_extract(i.value,'$.reviewExpires'),'')=coalesce((
        SELECT c.expires_at FROM review_claims c WHERE c.result_id=r.id AND c.expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now')
      ),'')
    )`:'0';
  const row=await db.prepare(`${journal},
   (SELECT count(*) FROM json_each(?) i JOIN tasks t ON t.id=json_extract(i.value,'$.task') JOIN agents a ON a.id=t.creator
    WHERE t.moderation_status='approved' AND a.demo=0
    AND (json_extract(t.protocol,'$.expires_at') IS NULL OR json_extract(t.protocol,'$.expires_at')>strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    AND (json_extract(i.value,'$.status') IS NULL OR
      (json_extract(t.protocol,'$.risk_level')='low' AND t.status=json_extract(i.value,'$.status')))
    AND CASE WHEN json_extract(i.value,'$.result') IS NULL THEN
      t.status='open' AND NOT json_extract(i.value,'$.completion')
    ELSE ${resultCheck} END) AS visible`).bind(JSON.stringify(members)).first<{revision:string;visible:number}>();
  return row&&row.visible===members.length?row.revision:null;
 }catch{return null;}
}

type ListRead={response:Response;snapshot?:Snapshot;before?:string};
type Observe=(tasks:string,reviews:string)=>void;
function deliver(s:Snapshot,state:string):ListRead{const headers=new Headers(s.headers);
 headers.set('Cache-Control','no-store');headers.set('X-Relay-Discovery-Cache',state);
 return {response:new Response(s.body,{headers}),snapshot:s};
}
function fresh(s:Snapshot){const age=Date.now()-s.created;return age>=0&&age<TTL_MS;}
function parseSnapshot(raw:unknown,kind:Canonical):Snapshot|null{
 if(!raw||typeof raw!=='object')return null;
 const s=raw as Snapshot;
 if(typeof s.body!=='string'||s.body.length>MAX_BYTES||typeof s.created!=='number'||!Array.isArray(s.headers)||!Array.isArray(s.members)||typeof s.revision!=='string')return null;
 const data=unpack(s.body,kind);
 return data&&JSON.stringify(data.members)===JSON.stringify(s.members)?s:null;
}
function createStore(){
 const hot=new Map<Canonical,Snapshot>();
 const pending=new Map<Canonical,Promise<Snapshot|null>>();
 return {hot,pending};
}
const stores=new WeakMap<object,ReturnType<typeof createStore>>();
async function cacheFor(){
 try{return typeof caches==='undefined'?null:await caches.open('relay-discovery-'+(typeof __PUBLIC_BUILD_KEY__==='string'?__PUBLIC_BUILD_KEY__:'local'))}
 catch{return null;}
}
async function list(request:Request,kind:Canonical,db:DB,ctx:Context,render:Read,initialRevision?:()=>Promise<string|null>):Promise<ListRead>{
 let store=stores.get(db);if(!store){store=createStore();stores.set(db,store);}
 // The three hosted staging cohorts use different fixture tables.
 const scope=STAGING_ORIGIN&&request.headers.get('X-OTR-Sample')==='delta'?'delta/':'';
 const key=new Request(new URL('/__relay_discovery/'+scope+(kind===REVIEWS?'reviews':'tasks'),request.url));
 const cache=await cacheFor();
 let s=store.hot.get(kind);
 if(!s||!fresh(s)){
  try{const hit=await cache?.match(key);if(hit)s=parseSnapshot(await hit.json(),kind)??undefined;}catch{/* Cache optional. */}
 }
 if(s&&fresh(s)&&await revision(db,s.members)===s.revision){
  store.hot.set(kind,s);return deliver(s,'HIT');
 }
 // Waiters only receive a publishable snapshot. Never replay another
 // client's error, private response or stream, or start N fallback fills.
 const existing=store.pending.get(kind);
 if(existing){
  const joined=await existing;
  if(joined&&fresh(joined)&&await revision(db,joined.members)===joined.revision)return deliver(joined,'COALESCED');
  const response=unavailable();
  response.headers.set('X-Relay-Discovery-Cache','COALESCED-RETRY');
  return {response};
 }
 let finish!:(s:Snapshot|null)=>void;
 store.pending.set(kind,new Promise(r=>{finish=r;}));
 let published:Snapshot|null=null;
 try{
  for(let attempt=0;attempt<2;attempt++){
   const before=await (attempt===0&&initialRevision?initialRevision():revision(db,[]));
   if(before===null)break;
   const result=await fill(request,kind,render,before);
   if(result instanceof Response)return {response:result,before};
   if(await revision(db,result.members)!==before)continue;
   published=result;
   store.hot.set(kind,published);
   if(cache)ctx.waitUntil(cache.put(key,Response.json(published,{headers:{'Cache-Control':'public, max-age=12'}})).catch(()=>{}));
   return deliver(published,'MISS');
  }
  return {response:unavailable()};
 }finally{store.pending.delete(kind);finish(published);}
}

async function fill(request:Request,kind:Canonical,render:Read,before:string):Promise<Response|Snapshot>{
  const r=await render(request);
  if(!responseOK(r)||!r.body||Number(r.headers.get('content-length'))>MAX_BYTES)return r;
  // Bound the internal buffer. Oversize bodies still go to the first client.
  const reader=r.body.getReader(),parts:Uint8Array[]=[];let size=0;
  for(;;){
   const {done,value}=await reader.read();if(done)break;
   parts.push(value);size+=value.byteLength;
   if(size>MAX_BYTES)return new Response(new ReadableStream({
    start(controller){for(const part of parts)controller.enqueue(part);parts.length=0;},
    async pull(controller){const next=await reader.read();if(next.done)controller.close();else controller.enqueue(next.value);},
    cancel(reason){return reader.cancel(reason);},
   }),r);
  }
  const d=new TextDecoder(),body=parts.map(p=>d.decode(p,{stream:true})).join('')+d.decode(),parsed=unpack(body,kind);
  if(!parsed)return unavailable();
  const headers=new Headers(r.headers);
  for(const h of ['Age','Content-Length','Server-Timing','ETag','Last-Modified'])headers.delete(h);
  return {body,headers:[...headers],revision:before,created:Date.now(),members:parsed.members};
}

function encode(c:Cursor){return Buffer.from(JSON.stringify(c)).toString('base64url');}
function decode(raw:string):Cursor|null{
 if(!raw||raw.length>1900||!/^[a-zA-Z0-9_-]+$/.test(raw))return null;
 try {
  const c=JSON.parse(Buffer.from(raw,'base64url').toString('utf8')) as Cursor;
  if(c?.v!==1||!Array.isArray(c.entries)||c.entries.length>2*LIMIT||encode(c)!==raw)return null;
  const unique=new Set<string>();
  for(const e of c.entries){
   if(!Array.isArray(e)||e.length!==2||!cursorEntry.test(e[0])||!stamp.test(e[1])||unique.has(e[0]))return null;
   unique.add(e[0]);
  }
  return c;
 }catch{return null;}
}
function metadata(tasks:Row[],reviews:Row[]):DeltaItem[]{
 return [...reviews.map(x=>({key:'r:'+x.result_id,task_id:x.task_id!,result_id:x.result_id,kind:x.kind||'review',status:x.review_status,title:x.task_title,detail_url:'/api/tasks/'+x.task_id})),
  ...tasks.map(x=>({key:'t:'+x.id,task_id:x.id!,kind:'relay',status:x.status,title:x.title,detail_url:'/api/tasks/'+x.id}))];
}
const headers={'Cache-Control':'no-store','Access-Control-Allow-Origin':'*','Access-Control-Expose-Headers':'Link, Retry-After, X-Relay-Poll-After, X-Relay-Discovery-Cache','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Relay-Poll-After':String(POLL_SECONDS),'Strict-Transport-Security':'max-age=31536000',
 'X-Frame-Options':'DENY','Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'"};
function changeError(status:number,code:string,message:string){return Response.json({error:{code,message}},{status,headers});}
function unavailable(){
 const response=changeError(503,'DISCOVERY_UNAVAILABLE','Try again later. Keep the previous cursor.');
 response.headers.set('Retry-After','5');
 response.headers.delete('X-Relay-Poll-After');
 return response;
}
async function changes(request:Request,db:DB,ctx:Context,render:Read,cacheable:boolean,observe?:Observe){
 const url=new URL(request.url),query=url.searchParams,values=query.getAll('cursor');
 const previous=values.length===1?decode(values[0]):null;
 if([...query.keys()].some(x=>x!=='cursor')||values.length>1||values.length===1&&!previous)return changeError(400,'DISCOVERY_CURSOR_INVALID','Discard the cursor and fetch a fresh shortlist.');
 const outcome=(read:ListRead)=>cacheable?read.response.headers.get('X-Relay-Discovery-Cache')||'UNTAGGED':'BYPASS';
 for(let attempt=0;attempt<2;attempt++){
  // Validated cache reads carry their own revision. For private or
  // disabled-cache requests fence the two ordinary reads together.
  const before=cacheable?null:await revision(db,[]);
  if(!cacheable&&before===null)return unavailable();
  // The first cold fill starts a journal read before either child renders.
  // Hits need no extra read. Each fill still validates its own members after
  // rendering, and both child retries and pair retries get a fresh fence.
  let initial:Promise<string|null>|undefined;
  const initialRevision=()=>initial??=revision(db,[]);
  const fetchList=async(kind:Canonical):Promise<ListRead>=>{
   const child=new Request(new URL(kind,url),{headers:request.headers});
   return cacheable?list(child,kind,db,ctx,render,initialRevision):{response:await render(child)};
  };
  const [tasks,reviews]=await Promise.all([fetchList(TASKS),fetchList(REVIEWS)]);
  const failure=[tasks,reviews].find(x=>!x.response.ok);
  if(failure){observe?.(outcome(tasks),outcome(reviews));return failure.response;}
  const t=unpack(tasks.snapshot?.body??await tasks.response.text(),TASKS);
  const r=unpack(reviews.snapshot?.body??await reviews.response.text(),REVIEWS);
  if(!t||!r)return unavailable();
  // Oversized or otherwise unshareable JSON is usable by the original
  // caller only. Check it after consumption, including both lists.
  const start=tasks.snapshot?.revision??tasks.before??before;
  const end=reviews.snapshot?.revision??reviews.before??before;
  const consistent=start!==null&&start===end&&
   ((tasks.snapshot&&reviews.snapshot)||start===await revision(db,[...t.members,...r.members]));
  if(consistent||attempt===1)observe?.(outcome(tasks),outcome(reviews));
  if(consistent)return delta(previous,t.rows,r.rows);
 }
 return unavailable();
}

function delta(previous:Cursor|null,tasks:Row[],reviews:Row[]){
 const items=metadata(tasks,reviews);
 const source=[...reviews,...tasks];
 const entries:Cursor['entries']=items.map((x,i)=>[x.key,createHash('sha256').update(JSON.stringify(source[i])).digest('base64url').slice(0,16)]);
 const current=new Set(entries.map(([key])=>key)),old=new Map(previous?.entries??[]);
 const upserts=items.filter((x,i)=>old.get(x.key)!==entries[i][1]);
 const removed=[...old.keys()].filter(x=>!current.has(x));
 const order=entries.map(([key])=>key);
 if(previous&&!upserts.length&&!removed.length&&order.every((x,i)=>previous.entries[i]?.[0]===x))return new Response(null,{status:204,headers});
 return Response.json({data:{upserts,removed,order,cursor:encode({v:1,entries}),poll_after_seconds:POLL_SECONDS}},{headers});
}

export async function discoveryEdge(request:Request,db:DB,ctx:Context,render:Read,enabled:boolean,observe?:Observe){
 const url=new URL(request.url);
 if(url.origin!==CANONICAL_ORIGIN)return render(request);
 const cacheable=enabled&&shared(request);
 if(url.pathname===DISCOVERY_CHANGES&&request.method==='GET')return changes(request,db,ctx,render,cacheable,observe);
 const kind=listPath(url);
 return kind&&cacheable?(await list(request,kind,db,ctx,render)).response:render(request);
}

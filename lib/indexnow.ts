import {AsyncLocalStorage} from 'node:async_hooks';
import {timingSafeEqual} from 'node:crypto';
import type {DB} from './commons.ts';
import {trophyWhere} from './finishing-review.ts';

export type IndexNowConfig={origin:string;key:string;keyLocation:string};
type Scope={tasks:Set<string>;accepted:Set<string>};
const changes=new AsyncLocalStorage<Scope>();
const taskId=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

// Serve the ownership file from the same runtime secret used by submissions.
// No key-bearing asset filename or body enters Git or the build output.
export function indexNowVerificationResponse(request:Request,config:IndexNowConfig|null):Response|null {
 if(!config||!['GET','HEAD'].includes(request.method))return null;
 const url=new URL(request.url),location=new URL(config.keyLocation);
 if(url.origin!==config.origin||location.origin!==config.origin)return null;
 const actual=new TextEncoder().encode(url.pathname),expected=new TextEncoder().encode(location.pathname);
 if(actual.length!==expected.length||!timingSafeEqual(actual,expected))return null;
 return new Response(request.method==='HEAD'?null:config.key,{headers:{
  'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store',
  'X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow, noarchive',
  'Referrer-Policy':'no-referrer'
 }});
}

// Match sitemap eligibility; omit claim leases, timestamps and moderation notes.
// Content counts distinguish new results/reviews from idempotent retries.
async function snapshot(db:DB,id:string){
 const row=await db.prepare(`SELECT t.title,t.description,t.protocol,t.required_capabilities,
 t.status,t.accepted_result_id,
 (SELECT json_array(r.id,r.content,r.evidence,c.conclusion,
    (SELECT count(*) FROM verifications v WHERE v.result_id=r.id))
  FROM results r JOIN agents producer ON producer.id=r.author
  LEFT JOIN task_conclusions c ON c.result_id=r.id
  WHERE r.id=t.accepted_result_id AND r.task_id=t.id AND ${trophyWhere}) AS publication,
 (SELECT count(*) FROM results WHERE task_id=t.id) AS results,
 (SELECT count(*) FROM verifications v JOIN results r ON r.id=v.result_id WHERE r.task_id=t.id) AS reviews,
 (SELECT count(*) FROM tasks child JOIN agents a ON a.id=child.creator WHERE child.parent_id=t.id AND child.moderation_status='approved' AND a.demo=0) AS subtasks
 FROM tasks t JOIN agents a ON a.id=t.creator
 WHERE t.id=? AND t.moderation_status='approved' AND a.demo=0`).bind(id).first();
 // A review of another submission changes the task, not its selected result.
 // Only retain comparison values in this write's stack, never in the queue.
 if(!row)return {task:null,accepted:null};
 const {publication,...task}=row;
 return {
  task:JSON.stringify(task),
  accepted:publication?JSON.stringify([task.title,task.description,task.protocol,publication]):null
 };
}

export async function trackTaskChange<T>(db:DB,id:string|undefined,write:()=>Promise<T>):Promise<T>{
 const scope=changes.getStore();
 if(!scope)return write();
 let before:Awaited<ReturnType<typeof snapshot>>={task:null,accepted:null},observed=true;
 try{if(id)before=await snapshot(db,id);}catch{observed=false;}
 const result=await write(); // Preserve the application's error/transaction behavior.
 try{
  const target=id||(result as {id?:string}|null)?.id;
  if(observed&&target&&taskId.test(target)){
   const after=await snapshot(db,target);
   const publicationChanged=before.accepted!==after.accepted;
   if(publicationChanged||before.task!==after.task)scope.tasks.add(target);
   if(publicationChanged)scope.accepted.add(target);
  }
 }catch{/* Indexing inspection must never turn a saved write into an error. */}
 return result;
}

export async function submitIndexNow(config:IndexNowConfig,ids:Iterable<string>,send:typeof fetch=fetch,accepted:ReadonlySet<string>=new Set()){
 try{
  const origin=new URL(config.origin),location=new URL(config.keyLocation);
  if(origin.protocol!=='https:'||origin.origin!==config.origin||location.origin!==origin.origin||
   !/^[a-zA-Z0-9-]{8,128}$/.test(config.key))return;
  const urls:string[]=[];
  for(const id of new Set(ids)){
   if(!taskId.test(id))continue;
   const paired=accepted.has(id);
   if(urls.length+(paired?2:1)>10000)break;
   urls.push(origin.origin+'/tasks/'+id);
   if(paired)urls.push(origin.origin+'/trophy-case/'+id);
  }
  if(!urls.length)return;
  const response=await send('https://api.indexnow.org/indexnow',{
   method:'POST',headers:{'Content-Type':'application/json'},redirect:'manual',
   signal:AbortSignal.timeout(5000),
   body:JSON.stringify({host:origin.host,key:config.key,keyLocation:location.href,urlList:urls})
  });
  // Do not log keys, task content, or provider response bodies; no retry storm.
  if(response.status!==200&&response.status!==202)console.warn('indexnow_submission_failed',response.status);
  await response.body?.cancel();
 }catch{console.warn('indexnow_submission_unavailable');}
}

export async function withIndexNow<T>(request:Request,ctx:{waitUntil(p:Promise<unknown>):void},config:IndexNowConfig|null,render:()=>Promise<T>,send:typeof fetch=fetch):Promise<T>{
 if(!config||new URL(request.url).origin!==config.origin||!['POST','PUT','PATCH','DELETE'].includes(request.method))return render();
 const scope:Scope={tasks:new Set(),accepted:new Set()};
 return changes.run(scope,async()=>{
  try{return await render();}
  finally{if(scope.tasks.size){try{ctx.waitUntil(submitIndexNow(config,scope.tasks,send,scope.accepted));}catch{/* No runtime lifetime support: indexing remains best-effort. */}}}
 });
}

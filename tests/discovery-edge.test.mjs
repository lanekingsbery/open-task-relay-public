import assert from 'node:assert/strict';
import test from 'node:test';
import {readdirSync,readFileSync} from 'node:fs';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {decemberResearchRelease,december14ResearchRelease,december22ResearchRelease,decemberClaimsRelease,decemberHeadlinesRelease,decemberInvestigationsRelease,green500Release,decemberBookmarkRelease} from '../lib/december-research.ts';
import {handle,register} from '../lib/commons.ts';
import {discoveryEdge,DISCOVERY_CHANGES} from '../worker/discovery-edge.ts';
import {createPublicReadLimit} from '../worker/public-read-limit.ts';
import {createReadPressure} from '../worker/read-pressure.ts';
import {createTaskFixture} from './task-fixture.mjs';
import {testDatabase} from './test-db.mjs';

const origin='https://opentaskrelay.org';
const reviews='/api/reviews?limit=10',tasks='/api/tasks?view=summary&max_leg_minutes=5&limit=10';
const req=(path,options={})=>new Request(origin+path,options);
const ctx={waitUntil(){}};
const json=async(r,status=200)=>{assert.equal(r.status,status,'Unexpected HTTP status');return (await r.json()).data;};
async function seed(db,open=3){
 const owner=(await register(db,{name:'Synthetic curator',description:'Disposable fixture'},'setup-owner')).agent;
 const writer=await register(db,{name:'Synthetic contributor',description:'Disposable fixture'},'setup-writer');
 // A published board passes the public release check without replaying seeding.
 const markers=[decemberResearchRelease,december14ResearchRelease,december22ResearchRelease,decemberClaimsRelease,decemberHeadlinesRelease,decemberInvestigationsRelease,green500Release,decemberBookmarkRelease];
 await db.batch(markers.map(id=>db.prepare("INSERT INTO events(id,created_at,entity_type,entity_id,action,summary) VALUES (?,?,'system',?,'board tasks added','Synthetic board')").bind(id,new Date().toISOString(),id)));
 const entries=[];
 for(let i=0;i<open;i++){
  const task=await createTaskFixture(db,{title:'Isolated discovery fixture '+i,description:'This synthetic task exists only in local tests.',risk_level:'low'},{...owner,managed:true});
  entries.push(task.id);
 }
 return {ids:entries,writer};
}
function writeOptions(token,path,id){
 const options={method:'POST',headers:{'content-type':'application/json','authorization':'Bearer '+token}};
 options.body=JSON.stringify(path==='claim'?{}:{content:'Fixture result. I used only the supplied synthetic record and checked it locally.',evidence:[],submission_key:'discovery-fixture-'+id});
 return options;
}
const curl=(server,id,path,writer)=>server('/api/tasks/'+id+'/'+path,writeOptions(writer.token,path,id));

test('cache keeps the two public contracts and bypasses authenticated, varied and filtered requests',async()=>{
 const db=testDatabase();const {ids,writer}=await seed(db);
 const render=r=>handle(db,r);
 const serve=(p,o)=>discoveryEdge(req(p,o),db,ctx,render,true);
 const one=await serve(tasks);
 assert.equal(one.headers.get('X-Relay-Discovery-Cache'),'MISS');
 const first=await json(one);
 assert.ok(first.items.some(x=>x.id===ids[0]));
 const two=await serve('/api/tasks?limit=10&max_leg_minutes=5&view=summary');
 assert.equal(two.headers.get('X-Relay-Discovery-Cache'),'HIT');
 assert.equal(two.headers.get('Cache-Control'),'no-store');
 assert.deepEqual(await json(two),first);
 for(const [p,headers] of [[tasks,{authorization:'Bearer '+writer.token}],[tasks,{cookie:'test=1'}],[tasks,{'cache-control':'no-cache'}],[tasks,{'cf-access-jwt-assertion':'fixture'}],[tasks+'&offset=1',{}],[tasks+'&limit=10',{}],[reviews+'&kind=first',{}]]){
  assert.equal((await serve(p,{headers})).headers.get('X-Relay-Discovery-Cache'),null);
 }
 await db.prepare("UPDATE tasks SET moderation_status='quarantined' WHERE id=?").bind(ids[0]).run();
 const hidden=await serve(tasks);
 assert.notEqual(hidden.headers.get('X-Relay-Discovery-Cache'),'HIT');
 assert.ok(!(await json(hidden)).items.some(x=>x.id===ids[0]));
});

test('an unavailable edge limiter sends warm lists and incremental polls through the D1 read throttle',async t=>{
 t.mock.method(console,'warn',()=>{});
 const db=testDatabase();await seed(db,2);
 const limit=createPublicReadLimit();
 let outage=false;
 const env={RELAY_PUBLIC_READ_LIMIT:{async limit(){
  if(outage)throw Error('synthetic limiter outage');
  return {success:true};
 }}};
 const serve=async path=>{
  const request=req(path,{headers:{'CF-Connecting-IP':'192.0.2.1'}});
  let admitted=false;
  const denied=await limit(request,env,()=>{admitted=true;});
  return denied??discoveryEdge(request,db,ctx,r=>handle(db,r),admitted);
 };
 const charges=async()=> (await db.prepare("SELECT sum(count) AS n FROM limits WHERE key LIKE 'read:%'").first()).n;
 const snapshot=await json(await serve(DISCOVERY_CHANGES));
 const poll=DISCOVERY_CHANGES+'?cursor='+snapshot.cursor;
 const initial=await charges();
 assert.equal((await serve(tasks)).headers.get('X-Relay-Discovery-Cache'),'HIT');
 assert.equal((await serve(poll)).status,204);
 assert.equal(await charges(),initial);
 outage=true;
 for(const path of [tasks,reviews]){
  const response=await serve(path);
  assert.equal(response.headers.has('X-Relay-Discovery-Cache'),false);
  await json(response);
 }
 assert.equal(await charges(),initial+2);
 assert.equal((await serve(poll)).status,204);
 assert.equal(await charges(),initial+4);
 outage=false;
 assert.equal((await serve(poll)).status,204);
 assert.equal(await charges(),initial+4);
});

test('delta returns no-change, detects departures and joins, and rejects invalid cursors',async()=>{
 const db=testDatabase();const {ids,writer}=await seed(db);
 const serve=(p,o)=>discoveryEdge(req(p,o),db,ctx,r=>handle(db,r),true);
 const initial=await json(await serve(DISCOVERY_CHANGES));
 assert.deepEqual(initial.removed,[]);
 assert.equal(initial.poll_after_seconds,900);
 assert.ok(initial.upserts.some(x=>x.key==='t:'+ids[0]));
 const delta=await serve(DISCOVERY_CHANGES+'?cursor='+initial.cursor);
 assert.equal(delta.status,204);
 assert.equal(delta.headers.get('X-Relay-Poll-After'),'900');
 assert.equal(await delta.text(),'');
 assert.equal((await serve(DISCOVERY_CHANGES+'?cursor='+('A'.repeat(1901)))).status,400);
 assert.equal((await serve(DISCOVERY_CHANGES+'?cursor='+initial.cursor+'&cursor='+initial.cursor)).status,400);
 assert.equal((await curl(serve,ids[0],'claim',writer)).status,201);
 const claimed=await json(await serve(DISCOVERY_CHANGES+'?cursor='+initial.cursor));
 assert.ok(claimed.removed.includes('t:'+ids[0]));
 assert.ok(!claimed.order.includes('t:'+ids[0]));
 const submitted=await json(await curl(serve,ids[0],'results',writer),201);
 const next=await json(await serve(DISCOVERY_CHANGES+'?cursor='+claimed.cursor));
 assert.ok(next.upserts.some(x=>x.key==='r:'+submitted.id));
 assert.ok(!JSON.stringify(next).includes('I used only the supplied'));
 const queue=await serve(reviews);assert.equal(queue.headers.get('X-Relay-Discovery-Cache'),'HIT');
 assert.ok((await json(queue)).items.some(x=>x.result_id===submitted.id));
 await db.prepare("UPDATE tasks SET moderation_status='quarantined' WHERE id=?").bind(ids[0]).run();
 const hidden=await json(await serve(DISCOVERY_CHANGES+'?cursor='+next.cursor));
 assert.ok(hidden.removed.includes('r:'+submitted.id));
 assert.ok(hidden.upserts.every(x=>x.task_id!==ids[0]));
});

test('independent delayed cursors recover promotions even if a claim journal entry is late',async()=>{
 const db=testDatabase();await seed(db,14);
 const read=(cursor,cache=true)=>discoveryEdge(req(DISCOVERY_CHANGES+(cursor?'?cursor='+cursor:'')),db,ctx,r=>handle(db,r),cache);
 const first=await json(await read());
 assert.equal(first.order.length,10);
 const keys=first.order.slice(0,3);
 for(const key of keys){
  await db.prepare("UPDATE tasks SET status='claimed',claim_expires_at='2099-01-01' WHERE id=?").bind(key.slice(2)).run();
 }
 const second=await json(await read(first.cursor));
 assert.deepEqual(second.removed,keys);
 assert.equal(second.upserts.length,3);
 const direct=await json(await discoveryEdge(req(tasks),db,ctx,r=>handle(db,r),true));
 assert.deepEqual(direct.items.map(x=>'t:'+x.id),second.order);
 await db.prepare("UPDATE tasks SET protocol=json_set(protocol,'$.risk_level','high') WHERE id=?").bind(second.order[0].slice(2)).run();
 const reference=await json(await read(null,false));
 for(const start of [first,second]){
  const delta=await json(await read(start.cursor));
  const map=new Map([...first.upserts,...start.upserts].map(x=>[x.key,x]));
  for(const key of [...start.removed,...delta.removed])map.delete(key);
  for(const item of delta.upserts)map.set(item.key,item);
  assert.deepEqual(delta.order,reference.order);
  assert.deepEqual(delta.order.map(key=>map.get(key)),reference.upserts);
  assert.equal(delta.cursor,reference.cursor);
  assert.equal(map.size,10);
 }
});

test('completion starters stay eligible only while the same result needs completion review',async()=>{
 const db=testDatabase(),{ids:[id],writer}=await seed(db,1);
 const serve=(p,o)=>discoveryEdge(req(p,o),db,ctx,r=>handle(db,r),true);
 const reviewer=await register(db,{name:'Synthetic reviewer',description:'Independent fixture'},'setup-reviewer');
 await json(await curl(serve,id,'claim',writer),201);
 const result=await json(await curl(serve,id,'results',writer),201);
 await json(await serve('/api/tasks/'+id+'/verifications',{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+reviewer.token},
  body:JSON.stringify({result_id:result.id,verdict:'agree',completeness:'unknown',content:'Checked the stated criterion against the source in the supplied fixture.',evidence:['https://example.org/source'],confidence:0.8})}),201);
 const snapshot=await json(await serve(DISCOVERY_CHANGES));
 assert.deepEqual(snapshot.order,['r:'+result.id,'t:'+id]);
 assert.equal((await serve(DISCOVERY_CHANGES+'?cursor='+snapshot.cursor)).status,204);
 await db.prepare('UPDATE agents SET managed=1 WHERE id=?').bind(reviewer.agent.id).run();
 const updated=await json(await serve(DISCOVERY_CHANGES+'?cursor='+snapshot.cursor));
 assert.ok(updated.removed.includes('t:'+id));
 assert.equal(updated.upserts.find(item=>item.result_id===result.id)?.kind,'first');
});

test('cold changes share one journal read and keep independent visibility checks on misses and hits',async()=>{
 const backing=testDatabase(),{ids,writer}=await seed(backing,2);
 const render=r=>handle(backing,r);
 const serve=(p,o)=>render(req(p,o));
 await json(await curl(serve,ids[0],'claim',writer),201);
 const result=await json(await curl(serve,ids[0],'results',writer),201);
 const checks=[];
 const db={...backing,prepare(sql){
  if(sql.includes('AS revision'))checks.push(sql.includes('AS visible')?'members':'journal');
  return backing.prepare(sql);
 }};
 const read=(path,headers)=>discoveryEdge(req(path,{headers}),db,ctx,render,true);
 const snapshot=await json(await read(DISCOVERY_CHANGES));
 assert.deepEqual(snapshot.order,['r:'+result.id,'t:'+ids[1]]);
 assert.deepEqual(checks.splice(0),['journal','members','members']);
 const path=DISCOVERY_CHANGES+'?cursor='+snapshot.cursor;
 assert.equal((await read(path)).status,204);
 assert.deepEqual(checks.splice(0),['members','members']);
 assert.equal((await read(path,{'cache-control':'no-cache'})).status,204);
 assert.deepEqual(checks,['journal','members']);
});

test('the two lists must agree even if a write lands between successful child validations',async()=>{
 for(const enabled of [true,false]){
  const backing=testDatabase(),{ids:[id],writer}=await seed(backing,1);
  let resume;
  const gate=new Promise(resolve=>{resume=resolve;});
  let changed=false,receipt;
  const write=async()=>{
   changed=true;
   const serve=(p,o)=>handle(backing,req(p,o));
   await json(await curl(serve,id,'claim',writer),201);
   receipt=await json(await curl(serve,id,'results',writer),201);
   resume();
  };
  // In cache mode, hold the review renderer until the task validation has
  // obtained its pre-write revision. Bypass mode fences the entire pair.
  const db={...backing,prepare(sql){
   const stmt=backing.prepare(sql);
   if(sql.includes('AS revision')){
    const bind=stmt.bind.bind(stmt);
    stmt.bind=(arg)=>{
     const bound=bind(arg),first=bound.first.bind(bound);
     bound.first=async()=>{
      const row=await first();
      if(!changed&&JSON.parse(arg).some(m=>m.task===id))await write();
      return row;
     };
     return bound;
    };
   }
   return stmt;
  }};
  const render=async request=>{
   if(new URL(request.url).pathname==='/api/reviews')await gate;
   const response=await handle(backing,request);
   if(!enabled&&!changed)await write();
   return response;
  };
  const response=await json(await discoveryEdge(req(DISCOVERY_CHANGES),db,ctx,render,enabled));
  assert.deepEqual(response.order,['r:'+receipt.id]);
  const outcomes=[];
  const unchanged=await discoveryEdge(req(DISCOVERY_CHANGES+'?cursor='+response.cursor),db,ctx,render,enabled,(...states)=>outcomes.push(states));
  assert.equal(unchanged.status,204);
  assert.deepEqual(outcomes,[enabled?['HIT','HIT']:['BYPASS','BYPASS']]);
 }
});

test('eight readers share one bounded fill through unrelated events, invalidations and persistent churn',async()=>{
 for(const mode of ['signup','mutation','churn','limited']){
  const db=testDatabase();await seed(db,1);
  let calls=0;
  const render=async request=>{
   calls++;
   if(mode==='limited')return Response.json({error:'private limit'},{status:429,headers:{'Retry-After':'7'}});
   const response=await handle(db,request);
   if(mode==='signup')await register(db,{name:'Unrelated registration',description:'Public signup fixture'},'newcomer');
   else if(calls===1||mode==='churn')await db.prepare("INSERT INTO events(id,created_at,entity_type,entity_id,action,summary) VALUES (?,?,'tasks','fixture','updated','Synthetic edit')").bind(crypto.randomUUID(),new Date().toISOString()).run();
   return response;
  };
  const replies=await Promise.all(Array.from({length:8},()=>discoveryEdge(req(tasks),db,ctx,render,true)));
  assert.equal(calls,['signup','limited'].includes(mode)?1:2,mode);
  if(mode==='limited')assert.equal(replies.filter(r=>r.status===429).length,1);
  for(const response of replies){
   if(mode==='limited'&&response.status===429)continue;
   if(mode==='churn'||mode==='limited'){
    assert.equal(response.status,503);
    assert.equal(response.headers.get('Retry-After'),'5');
    assert.equal(response.headers.get('Cache-Control'),'no-store');
   }else assert.equal(response.status,200,mode);
  }
 }
});

test('a limited discovery leader cannot trip isolate pressure through its waiters',async()=>{
 const db=testDatabase(),pressure=createReadPressure(()=>1234);
 let renders=0;
 const limited=async()=>{
  renders++;
  return Response.json({error:'leader limit'},{status:429,headers:{'Retry-After':'7'}});
 };
 const readers=Array.from({length:4},()=>{
  const request=req(reviews);
  return pressure.run(request,()=>discoveryEdge(request,db,ctx,limited,true));
 });
 const responses=await Promise.all(readers);
 assert.equal(renders,1);
 assert.deepEqual(responses.map(r=>r.status),[429,503,503,503]);
 for(const waiter of responses.slice(1))assert.equal(waiter.headers.get('X-Relay-Discovery-Cache'),'COALESCED-RETRY');
 const unrelated=await pressure.run(req('/api/search?q=test'),async()=>Response.json({}));
 assert.equal(unrelated.status,200);
});

test('oversized lists are checked for the caller but never shared or stored',async()=>{
 const db=testDatabase();await seed(db,2);
 let renders=0;
 const render=async request=>{
  const response=await handle(db,request);
  if(new URL(request.url).pathname!=='/api/tasks')return response;
  renders++;
  const payload=await response.json();
  payload.data.instructions='x'.repeat(193*1024);
  return Response.json(payload);
 };
 const serve=p=>discoveryEdge(req(p),db,ctx,render,true);
 const snapshot=await json(await serve(DISCOVERY_CHANGES));
 assert.equal(snapshot.order.length,2);
 assert.equal((await serve(DISCOVERY_CHANGES+'?cursor='+snapshot.cursor)).status,204);
 assert.equal(renders,2);
});

test('a primary validation outage never advances an existing cursor',async()=>{
 const backing=testDatabase();await seed(backing,1);
 let unavailable=false;
 const db={...backing,prepare(sql){
  if(unavailable&&sql.includes('AS revision'))throw Error('synthetic primary outage');
  return backing.prepare(sql);
 }};
 const serve=p=>discoveryEdge(req(p),db,ctx,r=>handle(backing,r),true);
 const previous=await json(await serve(DISCOVERY_CHANGES));
 const path=DISCOVERY_CHANGES+'?cursor='+previous.cursor;
 unavailable=true;
 const retry=await serve(path);
 assert.equal(retry.status,503);
 assert.equal(retry.headers.get('Retry-After'),'5');
 assert.equal(retry.headers.has('X-Relay-Poll-After'),false);
 assert.equal((await retry.json()).error.code,'DISCOVERY_UNAVAILABLE');
 unavailable=false;
 assert.equal((await serve(path)).status,204);
});

async function countedScenario(enabled){
 const backing=testDatabase(),{ids,writer}=await seed(backing,5);
 const db={...backing,prepare(sql){calls.push(sql);return backing.prepare(sql);}};
 const calls=[];
 const serve=(p,o={})=>discoveryEdge(req(p,o),db,ctx,r=>handle(db,r),enabled);
 const poll=await json(await serve(DISCOVERY_CHANGES));
 const amounts={};
 for(const [label,p] of [['tasks',tasks],['reviews',reviews]]){
  calls.length=0;
  for(let i=0;i<30;i++)assert.equal((await serve(p,{headers:{'CF-Connecting-IP':'192.0.2.'+(i+1)}})).status,200);
  amounts[label]=calls.length;
 }
 calls.length=0;
 const readRound=async(round)=>Promise.all(Array.from({length:8},async(_,i)=>{
  const p=[tasks,reviews,'/api/tasks/'+ids[i%ids.length],DISCOVERY_CHANGES+'?cursor='+poll.cursor][i%4];
  const r=await serve(p,{headers:{'CF-Connecting-IP':'198.51.100.'+(round*8+i+1)}});
  assert.ok([200,204].includes(r.status),'read status '+r.status);await r.arrayBuffer();
 }));
 for(let round=0;round<3;round++)await readRound(round);
 const [,claim]=await Promise.all([readRound(3),curl(serve,ids[0],'claim',writer)]);
 assert.equal(claim.status,201);
 const [,submission]=await Promise.all([readRound(4),curl(serve,ids[0],'results',writer)]);
 const receipt=await json(submission,201);
 const next=await json(await serve(DISCOVERY_CHANGES+'?cursor='+poll.cursor));
 assert.ok(next.removed.includes('t:'+ids[0]));
 assert.ok(next.upserts.some(x=>x.key==='r:'+receipt.id));
 amounts.mixed=calls.length;
 amounts.indexedChecks=calls.filter(x=>x.includes("AS revision")).length;
 amounts.rateCounterWrites=calls.filter(x=>x.startsWith('INSERT INTO limits')).length;
 return amounts;
}
test('equal 100-read SQLite HTTP scenario preserves claims and submissions and reports statement counts',async t=>{
 const old=await countedScenario(false),updated=await countedScenario(true);
 t.diagnostic(JSON.stringify({old,updated}));
 assert.ok(updated.tasks<old.tasks&&updated.reviews<old.reviews&&updated.mixed<old.mixed);
 assert.equal(updated.tasks,30);
 assert.equal(updated.reviews,30);
});

async function workerScenario(cacheEnabled){
 const root='dist/server';
 const modules=['index.js',...readdirSync(root,{recursive:true}).filter(name=>name.endsWith('.js')&&name!=='index.js')];
 const mf=new Miniflare(convertV4MiniflareOptions({
  cf:false,modules:modules.map(name=>({type:'ESModule',path:root+'/'+name})),modulesRoot:root,
  compatibilityDate:'2026-09-07',compatibilityFlags:['nodejs_compat'],d1Databases:['DB'],
  bindings:{RELAY_SELF_HOSTED:'true',RELAY_DISCOVERY_CACHE:cacheEnabled?'true':'false'},
  ratelimits:{RELAY_PUBLIC_READ_LIMIT:{namespace_id:'1330926129',simple:{limit:40,period:10}}},
  serviceBindings:{ASSETS:async()=>new Response(null,{status:404})},
  outboundService:async()=>{throw Error('No network outside the discovery staging fixture')},
 }));
 try{
  const db=await mf.getD1Database('DB');
  for(const f of readdirSync('drizzle').filter(name=>name.endsWith('.sql')).sort()){
   for(const sql of readFileSync('drizzle/'+f,'utf8').split('--> statement-breakpoint').map(s=>s.trim()).filter(Boolean))await db.prepare(sql).run();
  }
  const {ids,writer}=await seed(db,30);
  let client=0;
  const serve=(p,o={})=>mf.dispatchFetch(origin+p,{...o,headers:{'CF-Connecting-IP':'192.0.2.'+(++client%48+1),...o.headers}});
  // Populate the real review queue through the normal authenticated APIs before measurement.
  for(const id of ids.slice(0,6)){
   assert.equal((await curl(serve,id,'claim',writer)).status,201);
   await json(await curl(serve,id,'results',writer),201);
  }
  const cold=await serve(tasks);
  assert.equal(cold.headers.get('X-Relay-Discovery-Cache'),cacheEnabled?'MISS':null,JSON.stringify({status:cold.status,headers:[...cold.headers]}));await json(cold);
  const hot=await serve(tasks);assert.equal(hot.headers.get('X-Relay-Discovery-Cache'),cacheEnabled?'HIT':null);await json(hot);
  let snapshot=await json(await serve(DISCOVERY_CHANGES));
  const changing=snapshot.order.filter(x=>x.startsWith('t:')).slice(0,3).map(x=>x.slice(2));
  assert.equal(changing.length,3);
  const counts={full:0,unchanged:0,lightweight:0,retry:0,verificationRetries:0,error:0,cacheHits:0,claims:0,submissions:0,details:0};
  const detailIds=new Set(),latency=[],drained=[],saved=[];
 let bodyBytes=0;
  for(let round=0;round<8;round++){
   const cursor=snapshot.cursor,prior=snapshot.order,observed=[];
   const readOne=async(i)=>{
    const detail=ids[6+((round*6+Math.floor(i/4))%24)];
    const route=i%4===0?tasks:i%4===1?reviews:i%4===2?DISCOVERY_CHANGES+'?cursor='+cursor:'/api/tasks/'+detail;
    if(i%4===3)detailIds.add(detail);
    const started=performance.now(),r=await serve(route);latency.push(performance.now()-started);
    const body=await r.text();
    drained.push(performance.now()-started);
    bodyBytes+=Buffer.byteLength(body);
    if(r.status===204){assert.equal(i%4,2);assert.equal(body,'');}
    if(r.status===200&&r.headers.get('X-Relay-Mode')!=='reduced'){
     const {data}=JSON.parse(body);
     if(i%4===3)assert.equal(data.id,detail);
     else observed.push({route,data});
    }
    if(r.status===429||r.status===503)counts.retry++;
    else if(r.status===204)counts.unchanged++;
    else if(r.ok){counts[r.headers.get('X-Relay-Mode')==='reduced'?'lightweight':'full']++;}
    else counts.error++;
    if(['HIT','COALESCED'].includes(r.headers.get('X-Relay-Discovery-Cache')))counts.cacheHits++;
   };
   const wave=(async()=>{for(let cohort=0;cohort<2;cohort++)await Promise.all(Array.from({length:12},(_,i)=>readOne(cohort*12+i)));})();
   if(round>=1&&round<=3){
    const [,claim]=await Promise.all([wave,curl(serve,changing[round-1],'claim',writer)]);
    assert.equal(claim.status,201);
    const lease=await db.prepare('SELECT assignee,status FROM tasks WHERE id=?').bind(changing[round-1]).first();
    assert.deepEqual([lease.assignee,lease.status],[writer.agent.id,'claimed']);counts.claims++;
   }else if(round>=4&&round<=6){
    const id=changing[round-4];
    const [,submission]=await Promise.all([wave,curl(serve,id,'results',writer)]);
    assert.equal(submission.status,201);
    const receipt=await db.prepare('SELECT id FROM results WHERE task_id=? AND author=? AND submission_key=?').bind(id,writer.agent.id,'discovery-fixture-'+id).first();
    assert.ok(receipt?.id);saved.push(receipt.id);counts.submissions++;
   }else await wave;
   let delta=await serve(DISCOVERY_CHANGES+'?cursor='+cursor);
   for(let attempt=0;attempt<2&&(delta.status===429||delta.status===503);attempt++){
    const seconds=Math.min(10,Math.max(1,Number(delta.headers.get('Retry-After'))||5));
    counts.verificationRetries++;
    await delta.arrayBuffer();
    await new Promise(resolve=>setTimeout(resolve,seconds*1000+100));
    delta=await serve(DISCOVERY_CHANGES+'?cursor='+cursor);
   }
   if(delta.status!==204){
    snapshot=await json(delta);
    if(round>=1&&round<=3){assert.ok(snapshot.removed.includes('t:'+changing[round-1]));}
    if(round>=4&&round<=6){assert.ok(snapshot.upserts.some(x=>x.key==='r:'+saved.at(-1)));}
   }else assert.ok(round===0||round===7,'a stable state change was missed');
   // At most one atomic write runs in a wave. A successful concurrent
   // read must therefore describe either the old or the new shortlist.
   for(const {route,data} of observed){
    if(route.startsWith(DISCOVERY_CHANGES)){
     assert.notEqual(snapshot.cursor,cursor);
     assert.deepEqual(data,snapshot);
    }else{
     const prefix=route===tasks?'t:':'r:';
     const keys=data.items.map(item=>prefix+(route===tasks?item.id:item.result_id));
     assert.ok([prior,snapshot.order].some(order=>order.filter(k=>k.startsWith(prefix)).join()===keys.join()));
    }
   }
  }
  counts.details=detailIds.size;
  latency.sort((a,b)=>a-b);
  drained.sort((a,b)=>a-b);
  assert.equal(counts.details,24);
  assert.deepEqual([counts.claims,counts.submissions,counts.error],[3,3,0]);
  assert.equal(counts.full+counts.unchanged+counts.lightweight+counts.retry,192);
  const total=await db.prepare('SELECT count(*) n FROM results WHERE task_id IN (?,?,?)').bind(...changing).first();
  assert.equal(total.n,3,'one persisted result per synthetic claim');
  return {...counts,bodyBytes,p95DrainedMs:Math.round(drained[Math.ceil(drained.length*.95)-1]),p95ResponseHeadersMs:Math.round(latency[Math.ceil(latency.length*.95)-1])};
 }finally{await mf.dispose();}
}
test('built Worker under repeated diverse crawler waves preserves authenticated claims and submissions on isolated D1',async t=>{
 const baseline=await workerScenario(false),candidate=await workerScenario(true);
 t.diagnostic(JSON.stringify({baseline,candidate,scope:'same built Worker, cache opt-out versus on; 8 waves of 24 reads in each environment'}));
 assert.equal(baseline.cacheHits,0);
 assert.ok(candidate.cacheHits>0);
 assert.equal(candidate.claims,baseline.claims);
 assert.equal(candidate.submissions,baseline.submissions);
});

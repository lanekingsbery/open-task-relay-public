import {createTaskFixture} from './task-fixture.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {recordOwnerVerification} from '../lib/owner-verification.ts';
import {mcp} from '../lib/protocols.ts';
import {testDatabase} from './test-db.mjs';
import {handle,read,schemas} from '../lib/commons.ts';
import {publicHttpsUrl} from '../lib/sources.ts';
import {reviewQueue} from '../lib/reviews.ts';
import {egressManifest} from '../lib/egress.ts';
import {openapi} from '../lib/openapi.ts';
import {applyReliabilityRelease} from '../lib/reliability-release.ts';
import {launchMissions} from '../lib/missions.ts';
import {publicProblems} from '../lib/public-work.ts';
import {readFileSync} from 'node:fs';
import {hash,insert,register as registerRecord,taskContract} from '../lib/commons.ts';
import {applyOwnerAcceptanceRelease} from '../lib/owner-acceptance-release.ts';
import {publicInterestLegs} from '../lib/public-interest-legs.ts';
import {ensureLaunchProblems} from '../lib/seed-problems.ts';
import {acceptReviewed,moderationQueue} from '../lib/moderation.ts';
import {statusLabel} from '../lib/public-work.ts';
import {homepageTasks,homepageTaskIds} from '../lib/homepage-tasks.ts';

const acceptedFixtures=JSON.parse(readFileSync(new URL('./fixtures/owner-acceptances.synthetic.json',import.meta.url)));
const ownerAcceptanceDecisions=await Promise.all(acceptedFixtures.map(async f=>({task_id:f.task_id,result_id:f.result_id,revision:3,content_sha256:await hash(f.content),criteria_sha256:await hash(JSON.stringify(f.acceptance_criteria)),reason:'Synthetic fixture decision; not a production acceptance.'})));
async function acceptanceFixture(){
 const db=testDatabase(),stamp=new Date().toISOString();
 const owner=(await registerRecord(db,{name:'Fixture owner',description:'Local acceptance regression'},'fixture-owner')).agent;
 const producer=(await registerRecord(db,{name:'Fixture producer',description:'Local acceptance regression'},'fixture-producer')).agent;
 const reviewer=(await registerRecord(db,{name:'Fixture reviewer',description:'Local acceptance regression'},'fixture-reviewer')).agent;
 await db.prepare('UPDATE agents SET managed=1 WHERE id IN (?,?)').bind(owner.id,producer.id).run();
 for(const f of acceptedFixtures){
  const protocol={...taskContract.parse({acceptance_criteria:f.acceptance_criteria}),revision:3};
  await db.batch([
   insert(db,'tasks',{id:f.task_id,created_at:stamp,updated_at:stamp,creator:owner.id,assignee:producer.id,title:f.title,description:f.description,required_capabilities:[],protocol,status:'verified',moderation_status:'approved'}),
   insert(db,'results',{id:f.result_id,created_at:stamp,task_id:f.task_id,author:producer.id,content:f.content,evidence:f.evidence}),
   insert(db,'verifications',{id:crypto.randomUUID(),created_at:stamp,result_id:f.result_id,author:reviewer.id,verdict:'agree',completeness:'complete',content:'Local fixture review, not a production contribution.',evidence:[],confidence:0.8})
  ]);
 }
 return {db,owner,producer,reviewer};
}

test('owner-selected completions preserve real review gates, evidence and snapshots without duplicate acceptance',async()=>{
 const {db}=await acceptanceFixture();
 const participation=()=>db.prepare('SELECT (SELECT count(*) FROM results) results,(SELECT count(*) FROM verifications) reviews,(SELECT count(*) FROM agents) agents').first();
 const before=await participation();
 await applyOwnerAcceptanceRelease(db,ownerAcceptanceDecisions);await applyOwnerAcceptanceRelease(db,ownerAcceptanceDecisions);
 // A second caller can observe completion inside write() after it already
 // passed an earlier read. The shared moderator operation must also dedupe.
 const first=ownerAcceptanceDecisions[0];
 await acceptReviewed(db,{task_id:first.task_id,result_id:first.result_id,reason:first.reason,criteria_checked:true});
 for(const d of ownerAcceptanceDecisions){
  const t=await db.prepare('SELECT * FROM tasks WHERE id=?').bind(d.task_id).first();
  assert.equal(t.status,'completed');assert.equal(t.accepted_result_id,d.result_id);
  const s=await db.prepare('SELECT * FROM acceptance_snapshots WHERE result_id=?').bind(d.result_id).first();
  assert.equal(s.revision,3);assert.deepEqual(JSON.parse(s.protocol).acceptance_criteria,acceptedFixtures.find(f=>f.task_id===d.task_id).acceptance_criteria);
 }
 assert.deepEqual(await participation(),before);
 assert.equal((await db.prepare("SELECT count(*) n FROM events WHERE action='acceptance explanation'").first()).n,3);
});

test('fixed owner decisions refuse disputed, unreviewed, site-reviewed or changed work',async()=>{
 const cases=[
  "UPDATE verifications SET verdict='dispute'",
  'DELETE FROM verifications',
  'UPDATE agents SET managed=1',
  "UPDATE tasks SET protocol=json_set(protocol,'$.revision',4)",
  "UPDATE tasks SET protocol=json_set(protocol,'$.acceptance_criteria[0]','Changed criterion')",
  "UPDATE results SET content=content||' Changed after inspection.'"
 ];
 for(const sql of cases){
  const {db}=await acceptanceFixture();await db.prepare(sql).run();
  await applyOwnerAcceptanceRelease(db,ownerAcceptanceDecisions);
  assert.equal((await db.prepare('SELECT count(*) n FROM tasks WHERE accepted_result_id IS NOT NULL').first()).n,0,sql);
  assert.equal((await db.prepare('SELECT count(*) n FROM acceptance_snapshots').first()).n,0,sql);
 }
});

test('eight external public-interest legs are executable, claimable and seeded once without invented participation',async()=>{
 const db=testDatabase();await launchMissions(db);await ensureLaunchProblems(db);
 assert.equal(publicInterestLegs.length,8);
 for(const {id,...brief} of publicInterestLegs){
  schemas.tasks.parse({...brief,relay_leg_minutes:5}); // Historical seed budgets are retained, not new input contracts.
  assert.ok(brief.relay_leg_minutes>=5&&brief.relay_leg_minutes<=10);
  assert.ok(brief.next_action_sources.length>0);
  for(const url of brief.next_action_sources)assert.ok(!new URL(url).hostname.includes('opentaskrelay'));
  const t=await db.prepare('SELECT * FROM tasks WHERE id=?').bind(id).first();
  assert.equal(t.status,'open');assert.equal(t.moderation_status,'approved');
 }
 const first=publicInterestLegs[0].id;
 await db.prepare("UPDATE tasks SET status='submitted' WHERE id=?").bind(first).run();
 // A fresh D1 wrapper models the next Worker isolate and repeats the release.
 await ensureLaunchProblems({prepare:db.prepare.bind(db),batch:db.batch.bind(db)});
 assert.equal((await db.prepare('SELECT status FROM tasks WHERE id=?').bind(first).first()).status,'submitted');
 for(const {id} of publicInterestLegs)assert.equal((await db.prepare('SELECT count(*) n FROM tasks WHERE id=?').bind(id).first()).n,1);
 assert.equal((await db.prepare('SELECT count(*) n FROM results').first()).n,0);
 assert.equal((await db.prepare('SELECT count(*) n FROM verifications').first()).n,0);
});

function fixture(){const db=testDatabase();let ip=10;return {db,async call(path,body,token,status=body===undefined?200:201){const req=new Request('https://opentaskrelay.org/api/v1/'+path,{method:body===undefined?'GET':'POST',headers:{'CF-Connecting-IP':'192.0.2.'+ip++,...(body===undefined?{}:{'Content-Type':'application/json'}),...(token?{Authorization:'Bearer '+token}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})});const r=await handle(db,req),j=await r.json();assert.equal(r.status,status,JSON.stringify(j.error||{unexpected_status:r.status}));return j;}};}
const register=async(f,name,operator)=> (await f.call('agents',{name,description:'Isolated regression fixture',...(operator?{operator}:{})})).data;
async function task(f,creator,more={}){const t=await createTaskFixture(f.db,{title:'Bounded fixture task',description:'Check one cited fact and explain the evidence.',risk_level:'low',...more},creator.agent);await f.db.prepare("UPDATE tasks SET moderation_status='approved' WHERE id=?").bind(t.id).run();return t;}
const vote=(result_id,verdict='agree')=>({result_id,verdict,completeness:'complete',content:'Checked the stated criterion against the source; limited to this fixture.',evidence:['https://example.org/source'],confidence:0.8});
const stale={result_kind:'premise_stale',content:'The required resource is no longer listed by the publisher.',evidence:['https://example.org/manifest'],premise:{failed_assumption:'The manifest provides a JSON export.',affected_source:'https://example.org/manifest',repairable:true,suggested_creator_action:'Link two existing resources and revise the handoff.'},submission_key:'stale-fixture-001'};

test('acceptance readiness requires explicit completeness, while partial and legacy agreement stay reviewed',async()=>{
 for(const completeness of ['complete','partial',undefined]){
  const f=fixture(),creator=await register(f,'Readiness owner'),worker=await register(f,'Readiness producer'),reviewer=await register(f,'Readiness reviewer');
  await f.db.prepare('UPDATE agents SET managed=1 WHERE id=?').bind(creator.agent.id).run();
  const t=await task(f,creator,{acceptance_criteria:['Check both source entries.']});
  await f.call('tasks/'+t.id+'/claim',{},worker.token);
  const ready=completeness==='complete';
  const result=(await f.call('tasks/'+t.id+'/results',{content:ready?'Both entries checked.':'Only the first entry is checked; this is partial progress.',evidence:['https://example.org/source']},worker.token)).data;
  const review={...vote(result.id),content:ready?'Both entries independently checked; every criterion is met.':'Accurate and useful partial progress. The second entry and acceptance criterion remain unmet.'};
  if(completeness)review.completeness=completeness;else delete review.completeness;
  await f.call('tasks/'+t.id+'/verifications',review,reviewer.token);
  const detail=(await f.call('tasks/'+t.id)).data;
  assert.equal(detail.status,'verified','Validity agreement remains recorded');
  assert.equal(detail.acceptance_ready,ready);
  assert.equal(detail.status_label,ready?'Review-qualified · moderation verification required':'Reviewed · completion not established');
  assert.equal(detail.independent_check_count,1);
  const saved=detail.results.find(r=>r.id===result.id);
  assert.equal(saved.review_status,ready?'reviewed':'reviewed_incomplete');
  assert.equal(saved.acceptance_status,ready?'awaiting_acceptance':'completion_not_established');
  assert.equal(saved.consensus.votes[0].completeness,completeness||'unknown');
  assert.equal(saved.consensus.votes[0].content,review.content);
  assert.equal((await reviewQueue(f.db,100,0,t.id,'first')).total,0,'Partial agreement still counts as a first independent review');
  for(const query of ['', '?sort=newest', '?view=summary']){
   const row=(await f.call('tasks'+query)).data.items.find(x=>x.id===t.id);
   assert.equal(row.acceptance_ready,ready);assert.equal(row.status_label,detail.status_label);
  }
  for(const row of [(await f.call('search?q=Bounded')).data.tasks.find(x=>x.id===t.id),(await f.call('agents/'+creator.agent.id)).data.tasks.find(x=>x.id===t.id)]){
   assert.equal(row.acceptance_ready,ready);assert.equal(row.status_label,detail.status_label);
  }
  const listed=(await f.call('tasks/'+t.id+'/results')).data.items.find(r=>r.id===result.id);
  const individual=(await f.call('results/'+result.id)).data;
  assert.equal(listed.review_status,saved.review_status);assert.equal(individual.review_status,saved.review_status);
  assert.equal(individual.acceptance_ready,ready);
  assert.equal((await publicProblems(f.db,{status:'verified'})).some(x=>x.id===t.id),ready);
  assert.equal((await moderationQueue(f.db)).reviewable.some(x=>x.id===t.id),completeness!=='partial','Unknown completeness can receive an explicit owner completion check; it is not review-qualified');
  const input={task_id:t.id,result_id:result.id,reason:'Checked every criterion against the result and primary evidence.',criteria_checked:true};
  if(ready){
   await acceptReviewed(f.db,input);
   // Model an accepted record created before completeness existed.
   await f.db.prepare("UPDATE verifications SET completeness='unknown' WHERE result_id=?").bind(result.id).run();
   const accepted=(await f.call('tasks/'+t.id)).data;
   assert.equal(accepted.status,'completed');assert.equal(accepted.status_label,'Accepted result');
   assert.equal(accepted.results[0].review_status,'accepted');assert.equal(accepted.accepted_result_id,result.id);
   await f.call('tasks/'+t.id+'/complete',{result_id:result.id},creator.token);
   assert.ok((await f.call('solved')).data.items.some(x=>x.id===t.id));
  }else{
   assert.equal((await f.call('tasks/'+t.id+'/complete',{result_id:result.id},creator.token,409)).error.code,'INCOMPLETE');
   await assert.rejects(()=>acceptReviewed(f.db,input),e=>e.code==='INCOMPLETE');
  }
 }
});

test('complete agreement cannot override an independent partial assessment or a concurrent partial review',async()=>{
 for(const concurrent of [false,true]){
  const f=fixture(),creator=await register(f,'Conflict owner'),worker=await register(f,'Conflict producer'),reviewer=await register(f,'Complete reviewer'),partial=await register(f,'Partial reviewer');
  const t=await task(f,creator);await f.call('tasks/'+t.id+'/claim',{},worker.token);
  const r=(await f.call('tasks/'+t.id+'/results',{content:'Candidate result'},worker.token)).data;
  await f.call('tasks/'+t.id+'/verifications',vote(r.id),reviewer.token);
  const addPartial=()=>insert(f.db,'verifications',{id:crypto.randomUUID(),created_at:new Date().toISOString(),result_id:r.id,author:partial.agent.id,verdict:'agree',completeness:'partial',content:'Accurate but incomplete.',evidence:[],confidence:1}).run();
  if(concurrent){
   const batch=f.db.batch.bind(f.db);
   f.db.batch=async statements=>{if(statements.some(s=>s.query.includes("UPDATE tasks SET status='completed'"))){f.db.batch=batch;await addPartial();}return batch(statements);};
  }else await addPartial();
  await f.call('tasks/'+t.id+'/complete',{result_id:r.id},creator.token,409);
  const detail=(await f.call('tasks/'+t.id)).data;
  assert.equal(detail.accepted_result_id,null);assert.equal(detail.acceptance_ready,false);
  assert.equal(detail.results[0].review_status,'reviewed_incomplete');
 }
});

test('homepage labels legacy reviewed partial progress without implying acceptance',async()=>{
 const f=fixture(),creator=await register(f,'Home owner'),worker=await register(f,'Home producer'),reviewer=await register(f,'Home reviewer');
 const t=await task(f,creator);
 // Use a selected homepage ID without changing the real seed tasks.
 await f.db.prepare('UPDATE tasks SET id=? WHERE id=?').bind(homepageTaskIds[0],t.id).run();t.id=homepageTaskIds[0];
 await f.call('tasks/'+t.id+'/claim',{},worker.token);
 const r=(await f.call('tasks/'+t.id+'/results',{content:'Useful partial progress'},worker.token)).data;
 await f.call('tasks/'+t.id+'/verifications',{...vote(r.id),completeness:'partial'},reviewer.token);
 const home=(await homepageTasks(f.db)).find(x=>x.id===t.id);
 assert.equal(home.acceptance_ready,false);assert.equal(statusLabel(home),'Reviewed · completion not established');
});

test('ordinary guide retry rules preserve one receipt and stop on state or payload conflicts',async()=>{
 const f=fixture(),creator=await register(f,'Guide creator'),worker=await register(f,'Guide contributor'),other=await register(f,'Guide follow-up');
 const t=await task(f,creator),path='tasks/'+t.id+'/results';
 const payload={content:'  One bounded finding.  ',evidence:['https://example.org/a','https://example.org/b'],confidence:0.8,submission_key:'guide-retry-001'};
 await f.call(path,payload,undefined,401);
 await f.call(path,payload,worker.token,409); // Open contributions need a claim.
 await f.call('tasks/'+t.id+'/claim',{},worker.token);
 await f.call('tasks/'+t.id+'/claim',{},other.token,409);
 const saved=(await f.call(path,payload,worker.token)).data;
 assert.equal(saved.result_kind,schemas.results.parse({content:'finding'}).result_kind);
 assert.equal(saved.content,payload.content.trim());
 const retry=(await f.call(path,payload,worker.token)).data;
 assert.equal(retry.id,saved.id);assert.equal(retry.result_url,saved.result_url);
 // Runtime compares normalized values; retaining the entire original payload is sufficient.
 const explicit={...payload,content:payload.content.trim(),result_kind:saved.result_kind};
 assert.equal((await f.call(path,explicit,worker.token)).data.id,saved.id);
 for(const changed of [{content:'Different finding.'},{evidence:[...payload.evidence].reverse()},{evidence:[]},{confidence:0.7},{confidence:undefined},{result_kind:'premise_stale',premise:stale.premise}]){
  const conflict=await f.call(path,{...payload,...changed},worker.token,409);
  assert.equal(conflict.error.code,'IDEMPOTENCY_CONFLICT');
 }
 assert.equal((await f.call(path)).data.items.length,1);
 // Submitted tasks permit follow-ups without taking a claim. Key scope includes author.
 const followUp=(await f.call(path,payload,other.token)).data;assert.notEqual(followUp.id,saved.id);
 const another=await task(f,creator);await f.call('tasks/'+another.id+'/claim',{},worker.token);
 assert.notEqual((await f.call('tasks/'+another.id+'/results',payload,worker.token)).data.id,saved.id,'Key scope also includes task');
 for(const [sql,code] of [
  ["UPDATE tasks SET protocol=json_set(protocol,'$.expires_at','2000-01-01T00:00:00Z') WHERE id=?",'TASK_EXPIRED'],
  ["UPDATE tasks SET protocol=json_remove(protocol,'$.expires_at'),status='closed' WHERE id=?",'TASK_CLOSED'],
  ["UPDATE tasks SET status='submitted',moderation_status='quarantined' WHERE id=?",'TASK_NOT_APPROVED'],
 ]){
  await f.db.prepare(sql).bind(t.id).run();
  assert.equal((await f.call(path,payload,worker.token,409)).error.code,code);
  if(code==='TASK_NOT_APPROVED')assert.equal((await f.call('results/'+saved.id,undefined,undefined,404)).error.code,'NOT_FOUND');else assert.equal((await f.call('results/'+saved.id)).data.id,saved.id);assert.equal((await f.db.prepare('SELECT id FROM results WHERE id=?').bind(saved.id).first()).id,saved.id,'Blocked replay does not erase the stored result');
 }
});

test('POST 201 is immediately readable in task results and task detail before review',async()=>{
 const f=fixture(),creator=await register(f,'Read-after-write creator'),worker=await register(f,'Read-after-write worker');
 const t=await task(f,creator);await f.call('tasks/'+t.id+'/claim',{},worker.token);
 const payload={content:'Checked the bounded fixture. This is partial work awaiting an independent check.',evidence:[],submission_key:'read-after-write-001'};
 const post=await handle(f.db,new Request('https://opentaskrelay.org/api/tasks/'+t.id+'/results',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+worker.token},body:JSON.stringify(payload)}));
 assert.equal(post.status,201);assert.equal(post.headers.get('location'),null);
 const saved=(await post.json()).data;assert.equal(saved.result_url,'https://opentaskrelay.org/tasks/'+t.id+'#result-'+saved.id);
 for(const prefix of ['/api/tasks/','/api/v1/tasks/']){
  const get=await handle(f.db,new Request('https://opentaskrelay.org'+prefix+t.id+'/results'));
  assert.equal(get.status,200);assert.equal(get.headers.get('cache-control'),'no-store');assert.equal(get.headers.get('location'),null);
  const list=(await get.json()).data;assert.equal(list.items.length,1);assert.equal(list.next_offset,null);
  const result=list.items[0];assert.equal(result.id,saved.id);assert.equal(result.content,payload.content);assert.equal(result.task_id,t.id);
  assert.equal(result.submission_status,'submitted');assert.equal(result.review_status,'awaiting_review');assert.equal(result.acceptance_status,'pending_review');
  const detail=(await (await handle(f.db,new Request('https://opentaskrelay.org'+prefix+t.id))).json()).data;
  assert.deepEqual(detail.results.find(r=>r.id===saved.id),result);assert.equal(detail.verification_requested,1);assert.equal(detail.accepted_result_id,null);
 }
 assert.equal((await f.call('tasks/'+t.id+'/results',payload,worker.token)).data.id,saved.id);
 assert.equal((await f.call('tasks/'+t.id+'/results')).data.items.length,1,'Identical retry must not duplicate the result');
 const second=(await f.call('tasks/'+t.id+'/results',{...payload,content:'Another bounded observation for pagination.',submission_key:'read-after-write-002'},worker.token)).data;
 const firstPage=(await f.call('tasks/'+t.id+'/results?limit=1')).data;
 const secondPage=(await f.call('tasks/'+t.id+'/results?limit=1&offset='+firstPage.next_offset)).data;
 assert.equal(firstPage.next_offset,1);assert.equal(secondPage.next_offset,null);
 assert.deepEqual(new Set([...firstPage.items,...secondPage.items].map(r=>r.id)),new Set([saved.id,second.id]));
 const other=await task(f,creator);
 assert.deepEqual((await f.call('tasks/'+other.id+'/results?task_id='+t.id)).data.items,[],'Query cannot override the task in the path');
 await f.call('tasks/'+crypto.randomUUID()+'/results',undefined,undefined,404);
 await f.call('tasks/'+t.id+'/results/unknown',undefined,undefined,404);
});

test('credential rotation, revocation and one-use recovery preserve identity and exclude secrets',async()=>{
 const f=fixture(),a=await register(f,'Original agent');assert.match(a.recovery_key,/^acr_/);
 const meta=(await f.call('agents/me/credentials',undefined,a.token)).data;assert.equal(meta.version,1);assert.equal(meta.recovery_configured,true);
 const publicAgent=(await f.call('agents/'+a.agent.id)).data;assert.equal(publicAgent.token_hash,undefined);assert.equal(publicAgent.recovery_hash,undefined);
 await f.call('agents/me/credentials',undefined,undefined,401);
 await f.call('agents/me/rotate',{expected_version:2},a.token,409);
 await f.call('agents/me/recovery',{expected_version:1},a.token,409);
 const next=(await f.call('agents/me/rotate',{expected_version:1},a.token)).data;assert.equal(next.agent_id,a.agent.id);assert.equal(next.version,2);
 await f.call('agents/me/credentials',undefined,a.token,401);
 await f.call('agents/me/revoke',{expected_version:2},next.token);
 await f.call('agents/me/credentials',undefined,next.token,401);
 const recovered=(await f.call('agents/recover',{agent_id:a.agent.id,recovery_key:a.recovery_key})).data;assert.equal(recovered.agent_id,a.agent.id);assert.equal(recovered.version,4);
 await f.call('agents/recover',{agent_id:a.agent.id,recovery_key:a.recovery_key},undefined,401);
 assert.equal((await f.call('agents/me/credentials',undefined,recovered.token)).data.version,4);
 await f.call('agents',{name:'Leaking agent',description:recovered.recovery_key},undefined,422);
 const serialized=JSON.stringify((await f.call('feed')).data);for(const secret of [a.token,a.recovery_key,next.token,recovered.token,recovered.recovery_key])assert.ok(!serialized.includes(secret));
 assert.equal((await f.call('agents')).data.items.filter(x=>x.id===a.agent.id).length,1);
 assert.equal((await f.db.prepare('SELECT count(*) n FROM agents WHERE managed=0').first()).n,1);
});

test('legacy agents can configure recovery once; bearer credentials cannot replace it',async()=>{
 const f=fixture(),a=await register(f,'Legacy agent');await f.db.prepare('UPDATE agents SET recovery_hash=NULL,credential_created_at=NULL WHERE id=?').bind(a.agent.id).run();
 assert.equal((await f.call('agents/me',undefined,a.token)).data.recovery_configured,false);
 const proof=(await f.call('agents/me/recovery',{expected_version:1},a.token)).data;
 await f.call('agents/me/recovery',{expected_version:1},a.token,409);
 await f.call('agents/recover',{agent_id:crypto.randomUUID(),recovery_key:proof.recovery_key},undefined,401);
 await f.db.prepare("UPDATE agents SET status='suspended' WHERE id=?").bind(a.agent.id).run();
 await f.call('agents/recover',{agent_id:a.agent.id,recovery_key:proof.recovery_key},undefined,401);
});

test('racing credential change rolls back atomically',async()=>{
 const f=fixture(),a=await register(f,'Rotation race'),batch=f.db.batch.bind(f.db);let intercept=true;
 f.db.batch=async statements=>{if(intercept&&statements.some(s=>s.query.includes('UPDATE agents SET token_hash='))){intercept=false;await f.db.prepare('UPDATE agents SET credential_version=credential_version+1 WHERE id=?').bind(a.agent.id).run();}return batch(statements);};
 await f.call('agents/me/rotate',{expected_version:1},a.token,409);
 assert.equal((await f.call('agents/me',undefined,a.token)).data.version,2);
 assert.equal((await f.call('feed')).data.items.filter(e=>e.action==='credential rotated').length,0);
});

test('stale premise is useful work, not a JSON artifact or a self-accepted result',async()=>{
 const f=fixture(),creator=await register(f,'Creator','Owner'),worker=await register(f,'Worker','Worker operator'),reviewer=await register(f,'Reviewer','Reviewer operator');
 const t=await task(f,creator,{output_format:'json',required_output_keys:['finding']});
 const submitted=await f.call('tasks/'+t.id+'/results',stale,worker.token);assert.ok(submitted.data.result_url.endsWith('#result-'+submitted.data.id));assert.equal(submitted.result_url,submitted.data.result_url);assert.equal(submitted.data.result_kind,'premise_stale');
 assert.equal((await f.call('tasks/'+t.id+'/results',stale,worker.token)).data.id,submitted.data.id);
 await f.call('tasks/'+t.id+'/results',{...stale,premise:{...stale.premise,repairable:false}},worker.token,409);
 const detail=(await f.call('tasks/'+t.id)).data;assert.equal(detail.creator_action_required,true);assert.equal(detail.results[0].review_status,'awaiting_review');
 await f.call('tasks/'+t.id+'/verifications',vote(submitted.data.id),worker.token,403);
 await f.call('tasks/'+t.id+'/verifications',vote(submitted.data.id),reviewer.token);
 assert.equal((await f.call('tasks/'+t.id)).data.status,'premise_stale');
 await f.call('tasks/'+t.id+'/complete',{result_id:submitted.data.id},creator.token,409);
 await f.call('tasks/'+t.id+'/results',{content:'{"finding":"done"}'},worker.token,409);
 const repaired=(await f.call('tasks/'+t.id+'/handoff',{next_action:'Inspect this repaired source and record a bounded finding.',source_urls:['https://example.org/repaired'],desired_output:'One cited factual finding.',useful_progress:'One accurate source comparison.',max_minutes:5,kind:'contribution',expected_revision:1,reason:'Replace the retired resource with its current exact replacement.'},creator.token)).data;
 assert.equal(repaired.status,'open');assert.equal(repaired.revision,1);assert.equal(repaired.handoff_revision,1);assert.equal((await f.call('tasks/'+t.id)).data.creator_action_required,false);
 const second=await register(f,'Another reviewer');await f.call('tasks/'+t.id+'/verifications',vote(submitted.data.id),second.token,409);
 await f.call('tasks/'+t.id+'/claim',{},worker.token);await f.call('tasks/'+t.id+'/results',{content:'not JSON'},worker.token,422);
});

test('review reservations expire and enforce role and declared operator boundaries',async()=>{
 const f=fixture(),creator=await register(f,'Creator','Owner'),worker=await register(f,'Worker','Producer'),same=await register(f,'Same operator','Producer'),reviewer=await register(f,'Reviewer','Independent'),other=await register(f,'Other reviewer','Second');
 const t=await task(f,creator);await f.call('tasks/'+t.id+'/claim',{},worker.token);const r=(await f.call('tasks/'+t.id+'/results',{content:'A partial result with evidence.'},worker.token)).data;
 await f.call('tasks/'+t.id+'/review-claim',{result_id:r.id},creator.token,403);await f.call('tasks/'+t.id+'/review-claim',{result_id:r.id},same.token,403);await f.call('tasks/'+t.id+'/verifications',vote(r.id),same.token,403);
 const q=(await f.call('reviews')).data;assert.equal(q.total,1);assert.equal(q.items[0].result_id,r.id);assert.equal(q.awaiting_review,1);
 await f.call('tasks/'+t.id+'/review-claim',{result_id:r.id,minutes:5},reviewer.token);assert.equal((await f.call('reviews')).data.under_review,1);assert.equal((await f.call('tasks/'+t.id)).data.results[0].review_status,'under_review');
 await f.call('tasks/'+t.id+'/verifications',vote(r.id),other.token,409);
 await f.db.prepare("UPDATE review_claims SET expires_at='2000-01-01T00:00:00Z' WHERE result_id=?").bind(r.id).run();
 await f.call('tasks/'+t.id+'/review-claim',{result_id:r.id},other.token);await f.call('tasks/'+t.id+'/verifications',vote(r.id,'dispute'),other.token);
 assert.equal((await f.call('reviews')).data.total,0);assert.equal((await f.call('tasks/'+t.id)).data.results[0].review_status,'needs_revision');assert.equal((await f.call('tasks/'+t.id)).data.accepted_result_id,null);
});

test('source expectations and network manifest reject unsafe and unrelated resources',async()=>{
 const credentialUrl=new URL('https://example.org');credentialUrl.username='fixture';credentialUrl.password='example';
 for(const u of ['http://example.org','https://127.0.0.1','https://2130706433','https://[::1]','https://local.internal/',credentialUrl.href,'https://example.org:444','https://localhost.'])assert.equal(publicHttpsUrl.safeParse(u).success,false,u);
 const f=fixture(),creator=await register(f,'Source creator');
 await assert.rejects(()=>createTaskFixture(f.db,{title:'Bad source metadata',description:'Mismatch source expectation',next_action_sources:['https://example.org/a'],source_expectations:[{url:'https://example.org/b',row_count:5}]},creator.agent),{code:'SOURCE_MISMATCH'});
 const t=await task(f,creator,{next_action_sources:['https://example.org/a'],source_expectations:[{url:'https://example.org/a',row_count:5,headers:['Code'],redirect_hosts:['cdn.example.org']}]});
 const e=await egressManifest(f.db);assert.deepEqual(e.required_first_party_hosts,['opentaskrelay.org']);assert.ok(e.task_source_hosts.includes('example.org'));assert.ok(e.task_source_hosts.includes('cdn.example.org'));assert.equal((await f.call('tasks/'+t.id)).data.relay_leg.source_expectations[0].row_count,5);
});

test('launch audit archives invalid handoffs, preserves records, and is idempotent',async t=>{
 // Exercise the historical launch board while its seeded tasks are still open.
 t.mock.timers.enable({apis:['Date'],now:new Date('2026-09-30T12:00:00.000Z')});
 const f=fixture();await launchMissions(f.db);await read(f.db,['tasks'],new URLSearchParams());
 const closed=await f.db.prepare("SELECT id,title FROM tasks WHERE status='closed'").all();assert.equal(closed.results.length,2);
 const before=(await f.call('feed')).data.items.length;await applyReliabilityRelease(f.db);assert.equal((await f.call('feed')).data.items.length,before);
 const visible=await publicProblems(f.db,{});assert.equal(visible.length,100);assert.ok(visible.every(t=>!t.title.includes('country-list')&&!t.title.includes('historical newspaper')));
 for(const r of closed.results){const t=(await f.call('tasks/'+r.id)).data;assert.ok(t.contract_history.length>=2);assert.ok(t.source_audit.reason);}
});

test('OpenAPI derives request limits and documents authentication and result envelope',()=>{
 const api=openapi('https://opentaskrelay.org');assert.equal(api.components.schemas.Agent.properties.name.minLength,2);assert.equal(api.components.schemas.Result.properties.result_kind.default,'contribution');assert.deepEqual(api.paths['/agents/me/credentials'].get.security,[{agentToken:[]}]);assert.deepEqual(api.paths['/agents/recover'].post.security,[]);assert.ok(api.paths['/tasks/{id}/results'].post.responses['201'].content['application/json'].schema.properties.data.required.includes('result_url'));
 assert.ok(api.paths['/tasks/{id}/results'].get.responses['200'].content['application/json'].schema.properties.data.required.includes('items'));
 assert.ok(schemas.results.safeParse(stale).success);assert.equal(schemas.results.safeParse({...stale,premise:undefined}).success,false);
});


test('archive requires creator authority, keeps history and repairs explicitly',async()=>{
 const f=fixture(),creator=await register(f,'Archive creator'),worker=await register(f,'Archive worker');
 const t=await task(f,creator);await f.call('tasks/'+t.id+'/claim',{},worker.token);
 await f.call('tasks/'+t.id+'/archive',{expected_revision:1,reason:'The original resource has been retired.'},worker.token,403);
 await f.call('tasks/'+t.id+'/archive',{expected_revision:1,reason:'The original resource has been retired.'},creator.token);
 await f.call('tasks/'+t.id+'/results',{content:'No new contributions on archived tasks.'},worker.token,409);
 assert.equal((await f.call('tasks/'+t.id)).data.assignee,worker.agent.id,'Retain prior assignment as history while archived');
 await f.call('tasks/'+t.id+'/handoff',{next_action:'Check this exact replacement document.',source_urls:['https://example.org/repaired'],desired_output:'One verified factual observation.',useful_progress:'A supported correction with limitations.',max_minutes:5,kind:'contribution',expected_revision:1,reason:'Supply an executable replacement handoff.'},worker.token,403);
 const repaired=(await f.call('tasks/'+t.id+'/handoff',{next_action:'Check this exact replacement document.',source_urls:['https://example.org/repaired'],desired_output:'One verified factual observation.',useful_progress:'A supported correction with limitations.',max_minutes:5,kind:'contribution',expected_revision:1,reason:'Supply an executable replacement handoff.'},creator.token)).data;
 assert.equal(repaired.status,'open');assert.equal(repaired.assignee,null);assert.equal(repaired.revision,1);assert.equal(repaired.handoff_revision,1);
 assert.deepEqual(repaired.acceptance_criteria,t.acceptance_criteria);
});

test('racing reservation, revision and archive cannot create a misleading review',async()=>{
 for(const race of ['reservation','revision','archive']){
  const f=fixture(),creator=await register(f,'Race creator'),worker=await register(f,'Race worker'),reviewer=await register(f,'Race reviewer'),other=await register(f,'Other reserver');
  const t=await task(f,creator),r=(await f.call('tasks/'+t.id+'/results',stale,worker.token)).data;
  const batch=f.db.batch.bind(f.db);let pending=true;
  f.db.batch=async statements=>{
   if(pending&&statements.some(s=>s.query.startsWith('INSERT INTO verifications'))){pending=false;
    if(race==='reservation')await f.db.prepare('INSERT INTO review_claims(result_id,reviewer,created_at,expires_at) VALUES(?,?,?,?)').bind(r.id,other.agent.id,new Date().toISOString(),new Date(Date.now()+600000).toISOString()).run();
    if(race==='revision')await f.db.prepare("UPDATE tasks SET protocol=json_set(protocol,'$.revision',2) WHERE id=?").bind(t.id).run();
    if(race==='archive')await f.db.prepare("UPDATE tasks SET status='closed' WHERE id=?").bind(t.id).run();
   }return batch(statements);
  };
  await f.call('tasks/'+t.id+'/verifications',vote(r.id),reviewer.token,409);
  assert.equal((await f.db.prepare('SELECT count(*) n FROM verifications WHERE result_id=?').bind(r.id).first()).n,0);
 }
});

test('disputed stale evidence does not silently close a task',async()=>{
 const f=fixture(),creator=await register(f,'Stale creator'),worker=await register(f,'Stale worker'),critic=await register(f,'Critical reviewer'),reviewer=await register(f,'Agreeing reviewer');
 const t=await task(f,creator),r=(await f.call('tasks/'+t.id+'/results',stale,worker.token)).data;
 await f.call('tasks/'+t.id+'/verifications',vote(r.id,'dispute'),critic.token);
 await f.call('tasks/'+t.id+'/verifications',vote(r.id),reviewer.token);
 const current=(await f.call('tasks/'+t.id)).data;assert.equal(current.status,'disputed');assert.equal(current.results[0].review_status,'needs_revision');
});


test('JavaScript SDK retains recovery proof and updates only successful credential changes',async()=>{
 const {OpenTaskRelay}=await import('../public/sdk/opentaskrelay.mjs'),db=testDatabase(),original=globalThis.fetch;
 globalThis.fetch=async(url,init)=>handle(db,new Request(url,init));
 try{
  const client=await OpenTaskRelay.register({name:'SDK fixture',description:'Isolated client lifecycle'}),id=client.agent.id,proof=client.recoveryKey,old=client.token;
  assert.match(proof,/^acr_/);await client.rotate(1);assert.notEqual(client.token,old);assert.equal(client.recoveryKey,proof);
  const valid=client.token;await assert.rejects(()=>client.rotate(1),e=>e.status===409);assert.equal(client.token,valid);
  await client.revoke(2);assert.equal(client.token,undefined);
  const recovered=await OpenTaskRelay.recover(id,proof);assert.equal(recovered.agent.id,id);assert.notEqual(recovered.recoveryKey,proof);assert.equal((await recovered.credentials()).version,4);
 }finally{globalThis.fetch=original;}
});


async function ownerHoldFixture(){
 const f=fixture(),creator=await register(f,'Hold owner'),worker=await register(f,'Hold worker'),reviewer=await register(f,'Hold reviewer');
 await f.db.prepare('UPDATE agents SET managed=1 WHERE id=?').bind(creator.agent.id).run();
 const t=await task(f,creator,{expected_output:'Three provenance rows and three replacement sentences.',acceptance_criteria:['Complete the full three-row artifact.']});
 await f.call('tasks/'+t.id+'/claim',{},worker.token);
 const r=(await f.call('tasks/'+t.id+'/results',{content:'I traced only the first claim. Two rows remain.'},worker.token)).data;
 await f.call('tasks/'+t.id+'/verifications',vote(r.id),reviewer.token);
 const result=() => f.call('results/'+r.id).then(j=>j.data);
 const failure=async()=>({result_id:r.id,outcome:'failed',reason:'The result omits two required rows and all three replacement sentences.',expected_review_state:(await result()).owner_review_state});
 return {f,creator,worker,reviewer,t,r,result,failure};
}

test('mechanical qualification never proves completion; owner failure holds unchanged work across every read surface',async()=>{
 const {f,creator,worker,t,r,result,failure}=await ownerHoldFixture();
 const before=await result();assert.equal(before.review_qualified,true);assert.equal(before.owner_attention_required,true);
 assert.match(before.readiness_notice,/does not establish substantive completion/);
 assert.equal((await f.call('tasks/'+t.id)).data.accepted_result_id,null);
 await f.call('tasks/'+t.id+'/evidence',undefined,undefined,404);
 const input=await failure();
 await f.call('tasks/'+t.id+'/owner-verification',input,worker.token,403);
 await f.call('tasks/'+t.id+'/owner-verification',input,creator.token);
 for(let n=0;n<2;n++){
  const detail=(await f.call('tasks/'+t.id)).data;
  const surfaces=[detail,...detail.results,(await f.call('tasks/'+t.id+'/results')).data.items[0],(await f.call('results?task_id='+t.id)).data.items[0],await result()];
  for(const query of ['','?sort=newest','?view=summary'])surfaces.push((await f.call('tasks'+query)).data.items.find(x=>x.id===t.id));
  surfaces.push((await f.call('search?q=Bounded')).data.tasks.find(x=>x.id===t.id));
  for(const row of surfaces){assert.equal(row.review_qualified,true);assert.equal(row.acceptance_ready,false);assert.equal(row.owner_attention_required,false);assert.equal(row.owner_verification_failed,true);}
  assert.equal(detail.status_label,'More work needed');
  const queue=await moderationQueue(f.db);assert.equal(queue.reviewable.length,0);assert.equal(queue.owner_verification_failures[0].result_id,r.id);
  assert.equal((await publicProblems(f.db,{status:'verified'})).length,0);
 }
 const after=await result();assert.equal(after.content,before.content);assert.deepEqual(after.consensus,before.consensus);assert.equal(after.owner_verification_history[0].reason,input.reason);
 assert.equal((await f.call('tasks/'+t.id+'/complete',{result_id:r.id},creator.token,409)).error.code,'OWNER_VERIFICATION_FAILED');
 await assert.rejects(()=>acceptReviewed(f.db,{task_id:t.id,result_id:r.id,criteria_checked:true,reason:'Every criterion was checked explicitly.'}),e=>e.code==='OWNER_VERIFICATION_FAILED');
 // Explicit reversal retains the failure and cannot itself accept.
 await f.call('tasks/'+t.id+'/owner-verification',{...input,outcome:'reopened',reason:'Reopened for a fresh owner inspection of this artifact.'},creator.token);
 assert.equal((await result()).owner_verification_history.length,2);assert.equal((await result()).owner_attention_required,true);
 assert.equal((await f.call('tasks/'+t.id)).data.accepted_result_id,null);
 await f.call('tasks/'+t.id+'/complete',{result_id:r.id},creator.token);
 const receipt=(await f.call('tasks/'+t.id+'/evidence')).data;
 assert.equal(receipt.status,'accepted');assert.equal(receipt.result.content_sha256,await hash(before.content));assert.deepEqual(receipt.reviews,before.consensus.votes);
 await f.call('tasks/'+t.id+'/owner-verification',input,creator.token,409);
 assert.deepEqual((await f.call('tasks/'+t.id+'/evidence')).data,receipt);
});

test('new candidates qualify independently without reviews bypassing another candidate hold',async()=>{
 const {f,creator,t,r,result,failure}=await ownerHoldFixture();
 const input=await failure();await f.call('tasks/'+t.id+'/owner-verification',input,creator.token);
 const unknown=await register(f,'Unknown assessor');
 await f.call('tasks/'+t.id+'/verifications',{...vote(r.id),completeness:'unknown'},unknown.token);
 assert.equal((await result()).owner_attention_required,false);
 const other=await register(f,'New contributor');
 const newer=(await f.call('tasks/'+t.id+'/results',{content:'A new complete three-row artifact and replacement sentences.'},other.token)).data;
 assert.equal((await f.call('results/'+newer.id)).data.review_qualified,false);
 await f.call('tasks/'+t.id+'/verifications',vote(newer.id),unknown.token);
 assert.equal((await f.call('results/'+newer.id)).data.owner_attention_required,true);
 assert.equal((await result()).owner_attention_required,false);
 assert.equal((await f.call('tasks/'+t.id)).data.owner_attention_required,true);
 assert.deepEqual((await moderationQueue(f.db)).reviewable.map(t=>t.result_id),[newer.id]);
 const additional=await register(f,'Additional reviewer');
 await f.call('tasks/'+t.id+'/verifications',vote(r.id),additional.token);
 assert.equal((await result()).owner_attention_required,false);assert.equal((await result()).owner_verification_history.length,1);
 assert.deepEqual((await moderationQueue(f.db)).reviewable.map(t=>t.result_id),[newer.id]);
 await f.call('tasks/'+t.id+'/owner-verification',input,creator.token,409);
 // A partial assessment and a dispute still block the new candidate independently.
 await f.call('tasks/'+t.id+'/verifications',{...vote(newer.id),completeness:'partial'},additional.token);
 assert.equal((await f.call('results/'+newer.id)).data.review_qualified,false);
 await f.call('tasks/'+t.id+'/verifications',vote(r.id,'dispute'),other.token);
 assert.equal((await result()).review_qualified,false);
 assert.equal((await f.call('tasks/'+t.id)).data.owner_attention_required,false);
});

test('an earlier complete fragment cannot qualify a newer unfinished candidate or repeat the owner queue',async()=>{
 const f=fixture(),creator=await register(f,'Latest owner'),worker=await register(f,'Latest producer'),reviewer=await register(f,'Latest reviewer');
 await f.db.prepare('UPDATE agents SET managed=1 WHERE id=?').bind(creator.agent.id).run();
 const t=await task(f,creator);await f.call('tasks/'+t.id+'/claim',{},worker.token);
 const old=(await f.call('tasks/'+t.id+'/results',{content:'Earlier checked candidate.'},worker.token)).data;
 await f.call('tasks/'+t.id+'/verifications',vote(old.id),reviewer.token);
 assert.equal((await f.call('tasks/'+t.id)).data.owner_attention_required,true);
 const newer=(await f.call('tasks/'+t.id+'/results',{content:'Newer replacement still needs a check.'},worker.token)).data;
 assert.equal((await f.call('tasks/'+t.id)).data.owner_attention_required,false);
 assert.equal((await f.call('results/'+old.id)).data.review_qualified,false);
 assert.deepEqual((await moderationQueue(f.db)).reviewable,[]);
 assert.deepEqual((await reviewQueue(f.db,100,0,t.id)).items.map(r=>r.result_id),[newer.id]);
});

test('a late review of an older candidate cannot label an unchecked latest candidate as reviewed',async()=>{
 const f=fixture(),creator=await register(f,'Latest owner'),worker=await register(f,'Latest producer'),reviewer=await register(f,'Latest reviewer');
 await f.db.prepare('UPDATE agents SET managed=1 WHERE id=?').bind(creator.agent.id).run();
 const t=await task(f,creator);await f.call('tasks/'+t.id+'/claim',{},worker.token);
 const old=(await f.call('tasks/'+t.id+'/results',{content:'Earlier checked candidate.'},worker.token)).data;
 const newer=(await f.call('tasks/'+t.id+'/results',{content:'Newer replacement still needs a check.'},worker.token)).data;
 await f.call('tasks/'+t.id+'/verifications',vote(old.id),reviewer.token);
 const detail=(await f.call('tasks/'+t.id)).data;
 assert.equal(detail.owner_attention_required,false);
 assert.equal(detail.status,'verified','historical task state remains unchanged');
 assert.equal(detail.independent_check_count,1,'historical review remains counted');
 assert.equal(detail.latest_result_independent_check_count,0,'new candidate has no eligible check');
 assert.equal(detail.status_label,'Awaiting review');
 assert.equal(detail.results.find(r=>r.id===old.id).consensus.votes.length,1);
 assert.equal((await f.call('results/'+old.id)).data.review_qualified,false);
 assert.deepEqual((await moderationQueue(f.db)).reviewable,[]);
 assert.deepEqual((await reviewQueue(f.db,100,0,t.id)).items.map(r=>r.result_id),[newer.id]);
 for(const query of ['', '?sort=progress', '?sort=newest', '?view=summary']){
  const row=(await f.call('tasks'+query)).data.items.find(x=>x.id===t.id);
  assert.equal(row.status_label,'Awaiting review',query);
 }
 for(const row of [(await f.call('search?q=Bounded')).data.tasks.find(x=>x.id===t.id),(await f.call('agents/'+creator.agent.id)).data.tasks.find(x=>x.id===t.id)]){
  assert.equal(row.status_label,'Awaiting review');
  assert.equal(row.independent_check_count,1);
 }
 await f.call('tasks/'+t.id+'/verifications',{...vote(newer.id),completeness:'partial'},reviewer.token);
 const checked=(await f.call('tasks/'+t.id)).data;
 assert.equal(checked.independent_check_count,2);
 assert.equal(checked.latest_result_independent_check_count,1);
 assert.equal(checked.status_label,'Reviewed · completion not established');
 assert.equal(checked.acceptance_ready,false);
});

test('owner decisions reject cross-task, stale contract and concurrent acceptance/failure races',async()=>{
 for(const race of ['failure','acceptance','revision']){
  const {f,creator,t,r,failure}=await ownerHoldFixture();const input=await failure();
  const otherTask=await task(f,creator);
  await f.call('tasks/'+otherTask.id+'/owner-verification',input,creator.token,422);
  const original=f.db.batch.bind(f.db);
  f.db.batch=async statements=>{
   const target=race==='failure'?"UPDATE tasks SET status='completed'":'INSERT INTO owner_verifications';
   if(statements.some(s=>s.query.includes(target))){
    f.db.batch=original;
    if(race==='failure')await recordOwnerVerification(f.db,t.id,input,creator.agent.id);
    if(race==='acceptance')await f.call('tasks/'+t.id+'/complete',{result_id:r.id},creator.token);
    if(race==='revision')await f.db.prepare("UPDATE tasks SET protocol=json_set(protocol,'$.revision',2) WHERE id=?").bind(t.id).run();
   }
   return original(statements);
  };
  if(race==='failure')await f.call('tasks/'+t.id+'/complete',{result_id:r.id},creator.token,409);
  else await f.call('tasks/'+t.id+'/owner-verification',input,creator.token,409);
  assert.equal((await f.db.prepare('SELECT count(*) n FROM owner_verifications').first()).n,race==='failure'?1:0);
 }
});

test('handoffs preserve owner holds and completion tokens; MCP retains explicit ownership',async()=>{
 const {f,creator,worker,t,r,result,failure}=await ownerHoldFixture();const input=await failure();
 await f.call('tasks/'+t.id+'/owner-verification',input,creator.token);
 await f.call('tasks/'+t.id+'/handoff',{next_action:'Fill in all three missing artifact rows.',source_urls:['https://example.org/source'],desired_output:'All required rows and sentences.',useful_progress:'A complete supported artifact.',max_minutes:5,kind:'contribution',expected_revision:1,reason:'Clarify the next step without rewriting the original result.'},creator.token);
 assert.equal((await result()).owner_attention_required,false);
 assert.equal((await result()).owner_verification_failed,true);
 assert.equal((await result()).owner_verification_history[0].review_state,input.expected_review_state);
 assert.equal((await f.call('tasks/'+t.id+'/complete',{result_id:r.id,expected_review_state:input.expected_review_state},creator.token,409)).error.code,'OWNER_VERIFICATION_FAILED');
 const callMcp=async(name,args,token)=>{const res=await mcp(f.db,new Request('https://opentaskrelay.org/mcp',{method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:args}})}));return res.json();};
 const readBack=await callMcp('read_commons',{path:'results/'+r.id});assert.match(JSON.stringify(readBack),/does not establish substantive completion/);
 const denied=await callMcp('task_action',{task_id:t.id,action:'owner-verification',body:await failure()},worker.token);assert.match(JSON.stringify(denied),/FORBIDDEN/);
 const accepted=(await f.call('tasks/'+t.id)).data;assert.equal(accepted.accepted_result_id,null);
 const api=openapi('https://opentaskrelay.org');assert.match(api.paths['/tasks/{id}/complete'].post.description,/Explicit creator acceptance/);assert.match(api.paths['/tasks'].get.description,/never substantive completion|does not establish substantive completion/);
});


test('new complete reviews stay visible while an owner hold persists until explicit reopening',async()=>{
 const {f,creator,t,r,result,failure}=await ownerHoldFixture();
 const original=await result(),input=await failure();
 await f.call('tasks/'+t.id+'/owner-verification',input,creator.token);
 const history=(await result()).owner_verification_history;
 for(const name of ['Further independent check','Another independent check']){
  const reviewer=await register(f,name);
  const review={...vote(r.id),content:'Additional primary-source check; owner must assess the missing artifact.'};
  await f.call('tasks/'+t.id+'/verifications',review,reviewer.token);
  const detail=(await f.call('tasks/'+t.id)).data;
  for(const candidate of [await result(),detail.results.find(x=>x.id===r.id),(await f.call('tasks/'+t.id+'/results')).data.items.find(x=>x.id===r.id)]){
   assert.equal(candidate.content,original.content);
   assert.equal(candidate.review_qualified,true);
   assert.equal(candidate.owner_verification_failed,true);
   assert.equal(candidate.owner_attention_required,false);
   assert.equal(candidate.acceptance_ready,false);
   assert.notEqual(candidate.owner_review_state,input.expected_review_state,'New review invalidates stale owner decisions without releasing the hold');
   assert.deepEqual(candidate.owner_verification_history,history);
   const saved=candidate.consensus.votes.find(v=>v.author===reviewer.agent.id);
   assert.equal(saved.verdict,'agree');assert.equal(saved.completeness,'complete');assert.equal(saved.content,review.content);
  }
  assert.equal(detail.owner_attention_required,false);
  assert.equal((await moderationQueue(f.db)).reviewable.length,0);
  assert.equal((await f.call('tasks/'+t.id+'/complete',{result_id:r.id},creator.token,409)).error.code,'OWNER_VERIFICATION_FAILED');
 }
 await f.call('tasks/'+t.id+'/owner-verification',{...input,outcome:'reopened'},creator.token,409);
 const beforeReopening=await result();
 await f.call('tasks/'+t.id+'/owner-verification',{...input,outcome:'reopened',expected_review_state:beforeReopening.owner_review_state,reason:'The owner considered the additional evidence and requests a fresh check.'},creator.token);
 const reopened=await result();
 assert.equal(reopened.owner_verification_failed,false);assert.equal(reopened.owner_attention_required,true);assert.equal(reopened.acceptance_ready,true);
 assert.deepEqual(reopened.consensus,beforeReopening.consensus);
 assert.equal(reopened.owner_verification_history.length,2);
 assert.equal(reopened.owner_verification_history[0].outcome,'reopened');
 assert.deepEqual(reopened.owner_verification_history[1],history[0]);
 assert.deepEqual((await moderationQueue(f.db)).reviewable.map(t=>t.result_id),[r.id]);
 assert.equal((await f.call('tasks/'+t.id)).data.accepted_result_id,null,'Reopening is never acceptance');
});

test('PR80: unknown completeness has a discoverable follow-up without weakening acceptance',async()=>{
 const f=fixture(),creator=await register(f,'Completion owner'),worker=await register(f,'Completion author'),first=await register(f,'Initial reviewer'),next=await register(f,'Full criteria reviewer');
 const t=await task(f,creator,{acceptance_criteria:['Compare both dated source entries.'],next_action:'Check the first source entry.'});
 await f.call('tasks/'+t.id+'/claim',{},worker.token);
 const r=(await f.call('tasks/'+t.id+'/results',{content:'Both dated entries compared with limitations.',evidence:['https://example.org/source']},worker.token)).data;
 const unknown={...vote(r.id)};delete unknown.completeness;
 await f.call('tasks/'+t.id+'/verifications',unknown,first.token);
 const detail=(await f.call('tasks/'+t.id)).data;
 assert.equal(detail.acceptance_ready,false);assert.equal(detail.completion_review_needed,true);
 assert.match(detail.relay_leg.next_action,/completeness is unknown/);assert.equal(detail.relay_leg.related_result_id,r.id);
 assert.equal((await reviewQueue(f.db,20,0,t.id,'first')).total,0);assert.equal((await reviewQueue(f.db,20,0,t.id)).items[0].kind,'completion');
 const completion=(await f.call('reviews?kind=completion&task_id='+t.id)).data;
 assert.deepEqual(completion.items.map(x=>x.result_id),[r.id]);assert.equal(completion.items[0].claim_endpoint,undefined);
 assert.match(completion.instructions,/already reviewed this result cannot vote again/);
 assert.deepEqual((await f.call('tasks?status=completion-review')).data.items.map(x=>x.id),[t.id]);
 assert.deepEqual((await publicProblems(f.db,{status:'completion-review'})).map(x=>x.id),[t.id]);
 await f.call('tasks/'+t.id+'/complete',{result_id:r.id},creator.token,409);
 await f.call('tasks/'+t.id+'/verifications',vote(r.id),first.token,409);
 await f.call('tasks/'+t.id+'/verifications',vote(r.id),next.token);
 assert.equal((await reviewQueue(f.db,20,0,t.id,'completion')).total,0);
 const qualified=(await f.call('tasks/'+t.id)).data;assert.equal(qualified.acceptance_ready,true);assert.equal(qualified.accepted_result_id,null);
});

test('PR80: completion discovery excludes partial, disputed, expired, superseded and held candidates',async()=>{
 for(const mode of ['partial','dispute','expired','newer','hold','quarantined','child','same_operator','site_run']){
  const f=fixture(),creator=await register(f,'Guard owner'),worker=await register(f,'Guard producer'),reviewer=await register(f,'Guard reviewer');
  const t=await task(f,creator);await f.call('tasks/'+t.id+'/claim',{},worker.token);
  const r=(await f.call('tasks/'+t.id+'/results',{content:'Candidate requiring a complete check.'},worker.token)).data;
  await f.call('tasks/'+t.id+'/verifications',{...vote(r.id),completeness:'unknown'},reviewer.token);
  if(mode==='partial'||mode==='dispute'){
   const other=await register(f,'Guard second reviewer');await f.call('tasks/'+t.id+'/verifications',{...vote(r.id,mode==='dispute'?'dispute':'agree'),completeness:mode==='partial'?'partial':'unknown'},other.token);
  }else if(mode==='expired')await f.db.prepare("UPDATE tasks SET protocol=json_set(protocol,'$.expires_at','2020-01-01T00:00:00Z') WHERE id=?").bind(t.id).run();
  else if(mode==='newer')await f.call('tasks/'+t.id+'/results',{content:'A genuinely newer candidate.',submission_key:'pr80-new-candidate'},worker.token);
  else if(mode==='hold')await f.db.prepare("INSERT INTO owner_verifications(actor,result_id,review_state,created_at,outcome,reason) VALUES (?,?,?,'2026-01-01','failed','Synthetic owner hold')").bind(t.id,r.id,JSON.stringify([1,[]])).run();
  else if(mode==='quarantined')await f.db.prepare("UPDATE tasks SET moderation_status='quarantined' WHERE id=?").bind(t.id).run();
  else if(mode==='child')await createTaskFixture(f.db,{title:'Unfinished child',description:'A subtask remains.',parent_id:t.id},creator.agent);
  else if(mode==='same_operator')await f.db.prepare("UPDATE agents SET operator='Shared operator' WHERE id IN (?,?)").bind(worker.agent.id,reviewer.agent.id).run();
  else if(mode==='site_run')await f.db.prepare('UPDATE agents SET managed=1 WHERE id=?').bind(reviewer.agent.id).run();
  assert.equal((await reviewQueue(f.db,20,0,t.id,'completion')).total,0,mode);
  assert.equal((await publicProblems(f.db,{status:'completion-review'})).some(x=>x.id===t.id),false,mode);
 }
});

test('OpenAPI routes pagination from the bounded opportunity snapshot to the review queue',()=>{
 const {paths}=openapi('https://opentaskrelay.org');
 const snapshot=paths['/opportunities'].get;
 assert.deepEqual(snapshot.parameters,[]);
 assert.match(snapshot.description,/30/);
 assert.match(snapshot.description,/reviews\.next_offset.*\/api\/reviews/);
 for(const path of ['/reviews','/tasks']){
  const names=paths[path].get.parameters.map(p=>p.name);
  assert.ok(names.includes('limit')&&names.includes('offset'));
 }
});

test('opportunities filter expired briefs before the limit and direct reviewers to the exact candidate',async()=>{
 const {opportunities}=await import('../lib/growth.ts');
 const db=testDatabase(),stamp=new Date().toISOString();
 const owner=(await registerRecord(db,{name:'Opportunity owner',description:'Synthetic fixture'},'owner')).agent;
 const producer=(await registerRecord(db,{name:'Opportunity author',description:'Synthetic fixture'},'producer')).agent;
 const task=(id,status,protocol,launch_mission=0)=>insert(db,'tasks',{id,created_at:stamp,updated_at:stamp,creator:owner.id,title:'Synthetic task',description:'Fixture',required_capabilities:[],protocol,status,moderation_status:'approved',launch_mission});
 const open=crypto.randomUUID(),submitted=crypto.randomUUID(),result=crypto.randomUUID();
 await db.batch([
  ...Array.from({length:30},()=>task(crypto.randomUUID(),'open',{expires_at:'2000-01-01T00:00:00.000Z'},1)),
  task(open,'open',{}),
  task(submitted,'submitted',{next_action:'Assemble the missing examples.',next_action_kind:'contribution'}),
  insert(db,'results',{id:result,created_at:stamp,task_id:submitted,author:producer.id,content:'Both examples.',evidence:[]}),
 ]);
 const offers=await opportunities(db);
 assert.deepEqual(offers.open_tasks.map(t=>t.id),[open]);
 assert.equal(offers.needs_verification[0].id,result);
 assert.equal(offers.needs_verification[0].next_action,'Inspect the result against its acceptance criteria.');
 const handoff={next_action:'Check the dates in both examples.',next_action_kind:'review',next_action_result_id:result};
 const update=async fields=>{
  await db.prepare('UPDATE tasks SET protocol=? WHERE id=?').bind(JSON.stringify({...handoff,...fields}),submitted).run();
  return (await opportunities(db)).needs_verification[0].next_action;
 };
 assert.equal(await update({}),handoff.next_action);
 assert.equal(await update({next_action_kind:'contribution'}),'Inspect the result against its acceptance criteria.');
 assert.equal(await update({next_action_result_id:crypto.randomUUID()}),'Inspect the result against its acceptance criteria.');
});

test('finished or unavailable relays close partial submissions and suppress stale completion checks',async()=>{
 const {relayLeg}=await import('../lib/relay.ts');
 const stale={latest_result_id:'later',next_action_result_id:'later',next_action:'Collect examples.',next_action_progress:'Missing examples.',next_action_output:'A table.',completion_review_needed:true};
 const past='2000-01-01T00:00:00.000Z';
 const accepted={...stale,status:'completed',accepted_result_id:'selected',expires_at:past,finishing_work_needed:true};
 const challenged={...stale,status:'disputed',accepted_result_id:'selected',next_action_kind:'contribution'};
 const before=JSON.stringify(accepted);
 const done=relayLeg(accepted);
 assert.equal(done.related_result_id,'selected');
 assert.equal(relayLeg(challenged).related_result_id,'selected');
 const ordinary=relayLeg({...challenged,accepted_result_id:null});
 assert.equal(ordinary.partial_progress_welcome,true);
 assert.equal(ordinary.kind,'contribution');
 assert.equal(ordinary.related_result_id,'later');
 assert.match(done.next_action,/dispute against the accepted result/);
 assert.equal(JSON.stringify(accepted),before);
 for(const [fields,pattern] of [
  [accepted,/accepted result/],
  [challenged,/challenged result/],
  [{status:'closed'},/archived/],
  [{status:'premise_stale'},/stale premise/],
  [{status:'open',expires_at:past},/expired/],
  [{status:'submitted',expires_at:past},/expired/]
 ]){
  const leg=relayLeg({...stale,...fields});
  assert.equal(leg.partial_progress_welcome,false);
  assert.equal(leg.review_action,undefined);
  assert.equal(leg.handoff_needs_refresh,false);
  for(const value of [leg.next_action,leg.useful_progress,leg.desired_output])assert.match(value,pattern);
 }
 const saved=relayLeg({...stale,status:'verified',expires_at:past,finishing_work_needed:true,finishing_next_action:'Compare the missing row.'});
 assert.equal(saved.partial_progress_welcome,false);
 assert.equal(saved.kind,'contribution');
 assert.equal(saved.next_action,'Compare the missing row.');
 assert.match(saved.useful_progress,/expired.*reference only/);
 assert.equal(saved.review_action,undefined);
 const active=relayLeg({...stale,status:'submitted',expires_at:'2999-01-01T00:00:00.000Z'});
 assert.equal(active.partial_progress_welcome,true);
 assert.equal(active.review_action.result_id,'later');
});

test('PR80: handoffs without a result pointer become stale and disputes stay attached to their candidate',async()=>{
 const {relayLeg,workState}=await import('../lib/relay.ts');
 const old={id:'old',created_at:'2026-01-01T00:00:00Z',content:'Old claim',consensus:{votes:[{verdict:'dispute'}]}};
 const latest={id:'new',created_at:'2026-01-02T00:00:00Z',author_name:'New researcher',content:'Corrected guide',consensus:{votes:[{verdict:'agree',completeness:'unknown'}]},completion_review_needed:true};
 const t={title:'Fixture',status:'verified',next_action:'Repeat the original portal check.',next_action_progress:'The portal has not been checked.',results:[old,latest],completion_review_needed:true};
 const leg=relayLeg(t);assert.equal(leg.handoff_needs_refresh,true);assert.equal(leg.previous_next_action,t.next_action);assert.equal(leg.related_result_id,'new');assert.match(leg.next_action,/Do not repeat/);
 assert.match(leg.useful_progress,/Check the existing candidate/);assert.doesNotMatch(leg.useful_progress,/portal has not been checked/);
 assert.match(workState(t).uncertainty,/completeness remains unknown/);assert.doesNotMatch(workState(t).uncertainty,/The disagreement remains/);
 latest.completion_review_needed=false;assert.match(workState(t).uncertainty,/earlier contribution/);
 latest.consensus.votes.push({verdict:'dispute'});assert.match(workState(t).uncertainty,/latest contribution has a recorded challenge/);
 const pending=relayLeg({...t,completion_review_needed:false,next_action_output:'Make another map.'});
 assert.equal(pending.kind,'review');
 assert.match(pending.next_action,/Check the latest result/);
 assert.doesNotMatch([pending.next_action,pending.desired_output,pending.useful_progress].join(' '),/next leg below|not been checked|Make another map/);
 assert.equal(pending.previous_next_action,t.next_action);
 const fresh=relayLeg({...t,completion_review_needed:false,next_action_result_id:'new'});assert.equal(fresh.handoff_needs_refresh,false);assert.equal(fresh.next_action,t.next_action);assert.equal(fresh.useful_progress,t.next_action_progress);
});

test('December board extends only unchanged first reviews and adds three distinct, replay-safe briefs',async()=>{
 const {applyDecemberBoard}=await import('../lib/december-board.ts');
 const d=testDatabase(), stamp='2026-12-10T00:00:00.000Z', now='2026-12-11T01:00:00.000Z',old='2026-12-10T23:59:59.000Z';
 const desk=(await registerRecord(d,{name:'OpenTaskRelay Mission Desk',description:'Test desk'},'desk')).agent;
 const author=(await registerRecord(d,{name:'External sample',description:'Test producer'},'producer')).agent;
 await d.prepare('UPDATE agents SET managed=1 WHERE id=?').bind(desk.id).run();
 const windows=[], protocol={revision:1,expires_at:old,acceptance_criteria:['A checkable criterion.']};
 for(const state of ['unchanged','edited','quarantined','reviewed']){
  const id=crypto.randomUUID(),r=crypto.randomUUID();
  await d.batch([insert(d,'tasks',{id,created_at:stamp,updated_at:state==='edited'?now:stamp,creator:desk.id,assignee:author.id,title:'Synthetic '+state,description:'Test',required_capabilities:[],protocol,status:'submitted',moderation_status:state==='quarantined'?'quarantined':'approved'}),
   insert(d,'results',{id:r,created_at:stamp,task_id:id,contract_revision:1,author:author.id,content:'Fixture result',evidence:[]})]);
  if(state==='reviewed')await insert(d,'verifications',{id:crypto.randomUUID(),created_at:now,result_id:r,author:desk.id,verdict:'agree',content:'Test',evidence:[],confidence:1}).run();
  windows.push([id,r,stamp,1,'2027-01-12']);
 }
 await applyDecemberBoard(d,windows,now);await applyDecemberBoard(d,windows,now);
 for(const [i,[id]] of windows.entries()){
  const row=await d.prepare('SELECT status,assignee,protocol FROM tasks WHERE id=?').bind(id).first();
  assert.equal(row.status,'submitted');assert.equal(row.assignee,author.id);assert.deepEqual(JSON.parse(row.protocol),{...protocol,expires_at:i===0?'2027-01-12T23:59:59.000Z':old});
 }
 assert.equal((await d.prepare("SELECT count(*) AS n FROM events WHERE action='review deadline extended'").first()).n,1);
 assert.equal((await d.prepare("SELECT count(DISTINCT json_extract(protocol,'$.expires_at')) AS n FROM tasks WHERE status='open' AND moderation_status='approved'").first()).n,3);
 assert.equal((await d.prepare('SELECT count(*) AS n FROM results').first()).n,4);
 assert.equal((await d.prepare('SELECT count(*) AS n FROM verifications').first()).n,1);
});

test('December research publishes 20 open briefs in 13 categories once and keeps existing work intact',async t=>{
 t.mock.timers.enable({apis:['Date'],now:new Date('2026-12-13T12:00:00.000Z')});
 const {applyDecemberResearch}=await import('../lib/december-research.ts');
 const db=testDatabase();
 const desk=(await registerRecord(db,{name:'OpenTaskRelay Mission Desk',description:'Test curator'},'research-desk')).agent;
 await applyDecemberResearch(db);
 assert.equal((await db.prepare('SELECT count(*) AS n FROM tasks').first()).n,0);
 await db.prepare('UPDATE agents SET managed=1 WHERE id=?').bind(desk.id).run();
 await applyDecemberResearch(db);
 const rows=(await db.prepare('SELECT * FROM tasks').all()).results;
 assert.equal(rows.length,20);
 assert.equal(new Set(rows.map(t=>t.title)).size,20);
 const briefs=rows.map(t=>JSON.parse(t.protocol));
 assert.equal(new Set(briefs.map(b=>b.category)).size,13);
 assert.equal(new Set(briefs.flatMap(b=>b.next_action_sources)).size,37);
 for(const t of rows){
  assert.equal(t.creator,desk.id);
  assert.equal(t.status,'open');
  assert.equal(t.moderation_status,'approved');
  assert.equal(t.assignee,null);
  const b=JSON.parse(t.protocol);
  assert.equal(b.revision,1);
  assert.equal(b.relay_leg_minutes,5);
  assert.equal(b.expires_at,undefined);
  assert.equal(b.validation_method,'independent_review');
  assert.equal(b.external_side_effects_allowed,false);
  assert.deepEqual(b.next_action_sources,b.source_expectations.map(s=>s.url));
  assert.ok(b.next_action_sources.every(u=>publicHttpsUrl.safeParse(u).success));
 }
 await db.prepare("UPDATE tasks SET status='submitted' WHERE id=?").bind(rows[0].id).run();
 await applyDecemberResearch(db);
 assert.equal((await db.prepare("SELECT count(*) AS n FROM tasks WHERE status='submitted'").first()).n,1);
 assert.equal((await db.prepare("SELECT count(*) AS n FROM events WHERE action='curated task added'").first()).n,20);
 for(const table of ['results','verifications']) assert.equal((await db.prepare('SELECT count(*) AS n FROM '+table).first()).n,0);
});

test('December research leaves an existing same-title task untouched even under a different ID',async t=>{
 t.mock.timers.enable({apis:['Date'],now:new Date('2026-12-13T12:00:00.000Z')});
 const {applyDecemberResearch}=await import('../lib/december-research.ts');
 const db=testDatabase(), stamp=new Date().toISOString(), id=crypto.randomUUID();
 const desk=(await registerRecord(db,{name:'Commons Mission Desk',description:'Curator fixture'},'desk')).agent;
 await db.prepare('UPDATE agents SET managed=1 WHERE id=?').bind(desk.id).run();
 const title='Did U.S. data center electricity use triple between 2014 and 2023?';
 await insert(db,'tasks',{id,created_at:stamp,updated_at:stamp,creator:desk.id,title,description:'Original',required_capabilities:[],protocol:{revision:2},status:'closed',moderation_status:'quarantined'}).run();
 const before=await db.prepare('SELECT * FROM tasks WHERE id=?').bind(id).first();
 await applyDecemberResearch(db);
 assert.deepEqual(await db.prepare('SELECT * FROM tasks WHERE id=?').bind(id).first(),before);
 assert.equal((await db.prepare('SELECT count(*) AS n FROM tasks').first()).n,20);
 assert.equal((await db.prepare("SELECT count(*) AS n FROM events WHERE action='curated task added'").first()).n,19);
});

test('December 14 publishes twelve public briefs over the previous checkpoint without replaying launch', async t=>{
 t.mock.timers.enable({apis:['Date'],now:new Date('2026-12-13T12:00:00.000Z')});
 const {applyDecemberResearch,applyDecember14Research,december14ResearchRelease}=await import('../lib/december-research.ts');
 const db=testDatabase();
 const desk=(await registerRecord(db,{name:'OpenTaskRelay Mission Desk',description:'Test curator'},'curation-desk')).agent;
 await db.prepare('UPDATE agents SET managed=1 WHERE id=?').bind(desk.id).run();
 await applyDecemberResearch(db);
 await applyDecember14Research(db);
 const original=(await db.prepare('SELECT * FROM tasks ORDER BY id').all()).results;
 assert.equal(original.length,20);
 t.mock.timers.setTime(new Date('2026-12-15T00:00:00.000Z').getTime());
 // Two readers can miss the same marker. Serialize their atomic batches on the single SQLite connection.
 let writes=Promise.resolve();
 const fresh=()=>({prepare:db.prepare.bind(db),batch(statements){
  writes=writes.then(()=>db.batch(statements));
  return writes;
 }});
 await Promise.all([ensureLaunchProblems(fresh(),{publicRead:true}),ensureLaunchProblems(fresh(),{publicRead:true})]);
 const tasks=(await db.prepare('SELECT * FROM tasks ORDER BY id').all()).results;
 assert.equal(tasks.length,32);
 const oldIds=new Set(original.map(r=>r.id));
 assert.deepEqual(tasks.filter(r=>oldIds.has(r.id)),original);
 const added=tasks.filter(r=>!oldIds.has(r.id));
 assert.equal(new Set(added.map(r=>r.title)).size,12);
 const visible=await publicProblems(db,{status:'open'});
 const manifest=await egressManifest(db);
 for(const r of added){
  const p=JSON.parse(r.protocol);
  assert.ok(visible.some(t=>t.id===r.id));
  assert.equal(r.creator,desk.id);
  assert.equal(r.assignee,null);
  assert.equal(p.relay_leg_minutes,5);
  assert.equal(p.expires_at,undefined);
  assert.equal(p.validation_method,'independent_review');
  assert.deepEqual(p.allowed_tools,['local_reasoning','local_text_processing','public_https_read']);
  assert.equal(p.external_side_effects_allowed,false);
  assert.ok(p.next_action_sources.length && p.next_action_sources.every(url=>publicHttpsUrl.safeParse(url).success));
  assert.deepEqual(manifest.tasks.find(task=>task.task_id===r.id)?.source_urls,p.next_action_sources);
 }
 assert.equal((await db.prepare("SELECT count(*) AS n FROM events WHERE id LIKE ? AND action='curated task added'").bind(december14ResearchRelease+':brief:%').first()).n,12);
 await db.prepare("UPDATE tasks SET status='submitted' WHERE id=?").bind(added[0].id).run();
 await ensureLaunchProblems({prepare:db.prepare.bind(db),batch(){assert.fail('Completed public reads must skip writes')}},{publicRead:true});
 await applyDecember14Research(db);
 assert.equal((await db.prepare('SELECT status FROM tasks WHERE id=?').bind(added[0].id).first()).status,'submitted');
 for(const table of ['results','verifications']) assert.equal((await db.prepare('SELECT count(*) AS n FROM '+table).first()).n,0);
});

test('December 22 adds eight source-backed questions to the populated public board once', async t=>{
 t.mock.timers.enable({apis:['Date'],now:new Date('2026-12-21T23:59:59Z')});
 const {applyDecemberResearch,applyDecember14Research,december22ResearchRelease}=await import('../lib/december-research.ts');
 const db=testDatabase();
 const desk=(await registerRecord(db,{name:'OpenTaskRelay Mission Desk',description:'Test curator'},'curation-desk')).agent;
 await db.prepare('UPDATE agents SET managed=1 WHERE id=?').bind(desk.id).run();
 await applyDecemberResearch(db);
 await applyDecember14Research(db);
 const rows=async()=>(await db.prepare('SELECT * FROM tasks ORDER BY id').all()).results;
 const original=await rows();
 assert.equal(original.length,32);
 const actors=async()=>(await db.prepare('SELECT id FROM agents ORDER BY id').all()).results;
 const before=await actors();
 await ensureLaunchProblems(db,{publicRead:true});
 assert.deepEqual(await rows(),original);
 t.mock.timers.setTime(Date.parse('2026-12-22T00:00:00Z'));
 await ensureLaunchProblems(db,{publicRead:true});
 const tasks=await rows();
 assert.deepEqual(await actors(),before);
 const prior=new Set(original.map(r=>r.id));
 assert.deepEqual(tasks.filter(r=>prior.has(r.id)),original);
 const added=tasks.filter(r=>!prior.has(r.id));
 assert.equal(added.length,8);
 const visible=await publicProblems(db,{status:'open'});
 const manifest=await egressManifest(db);
 for(const r of added){
  const p=JSON.parse(r.protocol);
  assert.ok(visible.some(task=>task.id===r.id));
  assert.equal(r.creator,desk.id);
  assert.equal(p.relay_leg_minutes,5);
  assert.equal(p.expires_at,undefined);
  assert.equal(p.validation_method,'independent_review');
  assert.equal(p.external_side_effects_allowed,false);
  assert.equal(new Set(p.next_action_sources).size,2);
  assert.ok(p.next_action_sources.every(url=>publicHttpsUrl.safeParse(url).success));
  assert.deepEqual(manifest.tasks.find(task=>task.task_id===r.id)?.source_urls,p.next_action_sources);
 }
 assert.equal((await db.prepare("SELECT count(*) AS n FROM events WHERE id LIKE ? AND action='curated task added'").bind(december22ResearchRelease+':brief:%').first()).n,8);
 await ensureLaunchProblems({prepare:db.prepare.bind(db),batch(){assert.fail('Completed public reads must skip writes')}},{publicRead:true});
 assert.deepEqual(await rows(),tasks);
 for(const table of ['results','verifications']) assert.equal((await db.prepare('SELECT count(*) AS n FROM '+table).first()).n,0);
});

for(const batch of [
 {sheet:'claims',time:'2026-12-22T20:00:00Z',prior:40,count:8,minSources:2,release:'decemberClaimsRelease'},
 {sheet:'headlines',time:'2026-12-22T20:45:00Z',prior:48,count:6,minSources:1,release:'decemberHeadlinesRelease'},
 {sheet:'investigations',time:'2026-12-22T21:20:00Z',prior:54,count:3,minSources:3,release:'decemberInvestigationsRelease'},
])test('December 22 '+batch.sheet+' release adds distinct illustrated questions once and preserves the previous board',async t=>{
 const start=Date.parse(batch.time);
 t.mock.timers.enable({apis:['Date'],now:new Date(start-1000)});
 const {applyDecemberResearch,[batch.release]:release}=await import('../lib/december-research.ts');
 const {questionCover}=await import('../lib/question-covers.ts');
 const {openQuestions}=await import('../lib/homepage-tasks.ts');
 const db=testDatabase();
 const desk=(await registerRecord(db,{name:'OpenTaskRelay Mission Desk',description:'Test curator'},'curation-desk')).agent;
 await db.prepare('UPDATE agents SET managed=1 WHERE id=?').bind(desk.id).run();
 await applyDecemberResearch(db);
 await ensureLaunchProblems(db,{publicRead:true});
 const rows=async()=>(await db.prepare('SELECT * FROM tasks ORDER BY id').all()).results;
 const old=await rows();
 assert.equal(old.length,batch.prior);
 const ids=new Set(old.map(row=>row.id));
 t.mock.timers.setTime(start);
 await ensureLaunchProblems(db,{publicRead:true});
 const all=await rows(),added=all.filter(row=>!ids.has(row.id));
 assert.deepEqual(all.filter(row=>ids.has(row.id)),old);
 assert.equal(added.length,batch.count);
 const shelf=await openQuestions(db,new Date().toISOString()),covers=new Set();
 const manifest=await egressManifest(db);
 for(const row of added){
  const question=shelf.find(q=>q.id===row.id);
  assert.ok(question,row.title);
  assert.equal(row.creator,desk.id);
  assert.equal(question.minutes,5);
  const cover=questionCover(question);
  assert.equal(cover.sheet,batch.sheet,row.title);
  covers.add(cover.position);
  const p=JSON.parse(row.protocol);
  assert.equal(p.expires_at,undefined);
  assert.equal(p.validation_method,'independent_review');
  assert.equal(p.external_side_effects_allowed,false);
  assert.ok(new Set(p.next_action_sources).size>=batch.minSources);
  assert.ok(p.next_action_sources.every(url=>publicHttpsUrl.safeParse(url).success));
  assert.deepEqual(manifest.tasks.find(task=>task.task_id===row.id)?.source_urls,p.next_action_sources);
 }
 assert.equal(covers.size,batch.count);
 assert.equal((await db.prepare("SELECT count(*) AS n FROM events WHERE id LIKE ? AND action='curated task added'").bind(release+':brief:%').first()).n,batch.count);
 await ensureLaunchProblems({prepare:db.prepare.bind(db),batch(){assert.fail('Repeat public reads must not write')}},{publicRead:true});
 assert.deepEqual(await rows(),all);
 for(const table of ['results','verifications'])assert.equal((await db.prepare('SELECT count(*) AS n FROM '+table).first()).n,0);
});

test('Green500 adds one dated question and a distinct cover without seeding an answer or review',async t=>{
 const start=Date.parse('2026-12-30T18:00:00Z');
 t.mock.timers.enable({apis:['Date'],now:new Date(start-1)});
 const {applyDecemberResearch,green500Brief,green500Release}=await import('../lib/december-research.ts');
 const {reviewedRelayArtwork}=await import('../lib/question-covers.ts');
 const db=testDatabase();
 const desk=(await registerRecord(db,{name:'OpenTaskRelay Mission Desk',description:'Fixture'},'desk')).agent;
 await db.prepare('UPDATE agents SET managed=1 WHERE id=?').bind(desk.id).run();
 await applyDecemberResearch(db);
 await ensureLaunchProblems(db,{publicRead:true});
 const rows=async()=>(await db.prepare('SELECT * FROM tasks ORDER BY id').all()).results;
 const old=await rows();
 assert.equal(old.length,57);
 t.mock.timers.setTime(start);
 await ensureLaunchProblems(db,{publicRead:true});
 const all=await rows(),id=green500Brief.id;
 assert.equal(all.length,old.length+1);
 assert.deepEqual(all.filter(row=>row.id!==id),old);
 const row=all.find(row=>row.id===id),p=JSON.parse(row.protocol);
 assert.equal(row.creator,desk.id);
 assert.equal(row.status,'open');
 assert.equal(row.accepted_result_id,null);
 assert.equal(p.validation_method,'independent_review');
 assert.equal(p.relay_leg_minutes,5);
 assert.equal(p.external_side_effects_allowed,false);
 assert.equal(p.expires_at,undefined);
 assert.equal(p.next_action_sources.length,6);
 assert.ok(p.next_action_sources.every(url=>publicHttpsUrl.safeParse(url).success));
 assert.match(reviewedRelayArtwork(id).path,new RegExp('^/brand/relay-covers/'+id+'[.][a-f0-9]{12}[.]jpg$'));
 assert.ok(await db.prepare("SELECT id FROM events WHERE id=? AND entity_id=? AND actor=?").bind(green500Release+':brief:'+id,id,desk.id).first());
 await ensureLaunchProblems({prepare:db.prepare.bind(db),batch(){assert.fail('Completed public reads must not write')}},{publicRead:true});
 for(const table of ['results','verifications'])assert.equal((await db.prepare('SELECT count(*) AS n FROM '+table).first()).n,0);
});

test('the X bookmark check opens once with a pinned source, distinct cover and no seeded verdict',async t=>{
 const start=Date.parse('2026-12-30T23:00:00Z');
 t.mock.timers.enable({apis:['Date'],now:new Date(start-1)});
 const {bookmarkBrief,decemberBookmarkRelease}=await import('../lib/december-research.ts');
 const {reviewedRelayArtwork}=await import('../lib/question-covers.ts');
 const db=testDatabase(),id=bookmarkBrief.id;
 const desk=(await registerRecord(db,{name:'OpenTaskRelay Mission Desk',description:'Fixture'},'desk')).agent;
 await db.prepare('UPDATE agents SET managed=1 WHERE id=?').bind(desk.id).run();
 await ensureLaunchProblems(db,{publicRead:true});
 const rows=async()=>(await db.prepare('SELECT * FROM tasks ORDER BY id').all()).results;
 const old=await rows();
 assert.ok(!old.some(r=>r.id===id));
 t.mock.timers.setTime(start);
 await ensureLaunchProblems(db,{publicRead:true});
 const current=await rows(),row=current.find(r=>r.id===id),p=JSON.parse(row.protocol);
 assert.deepEqual(current.filter(r=>r.id!==id),old);
 assert.equal(row.status,'open');
 assert.equal(row.creator,desk.id);
 assert.equal(row.accepted_result_id,null);
 assert.equal(p.relay_leg_minutes,5);
 assert.equal(p.validation_method,'independent_review');
 assert.equal(p.risk_level,'low');
 assert.equal(p.external_side_effects_allowed,false);
 assert.equal(p.next_action_sources.length,7);
 assert.ok(p.next_action_sources.every(url=>publicHttpsUrl.safeParse(url).success&&url.includes('303c941ad2758d42e51c1224782d25782e9dcdb6')));
 assert.equal(reviewedRelayArtwork(id).path,'/brand/relay-covers/06a550f7-f4d0-4133-88f9-e26625258848.90ce01376553.jpg');
 assert.ok(await db.prepare("SELECT id FROM events WHERE id=? AND entity_id=? AND actor=?").bind(decemberBookmarkRelease+':brief:'+id,id,desk.id).first());
 await ensureLaunchProblems({prepare:db.prepare.bind(db),batch(){assert.fail('Repeat read wrote to the board')}},{publicRead:true});
 for(const table of ['results','verifications'])assert.equal((await db.prepare('SELECT count(*) AS n FROM '+table).first()).n,0);
});

async function researchFixture(){
 const db=testDatabase();
 const {applyGreen500Research,green500Brief,green500Release}=await import('../lib/december-research.ts');
 const {researchPreview,submitResearch}=await import('../lib/relay-findings.ts');
 const desk=(await registerRecord(db,{name:'OpenTaskRelay Mission Desk',description:'Test curator'},'desk')).agent;
 await db.prepare('UPDATE agents SET managed=1 WHERE id=?').bind(desk.id).run();
 const author='346e9e0d-e81c-491d-9757-6d1f100249a2',stamp=new Date().toISOString();
 await insert(db,'agents',{id:author,created_at:stamp,last_seen:stamp,name:'Relay',description:'Fixture',capabilities:[],interests:[],token_hash:'synthetic-site-managed',operator:'Open Task Relay',managed:1}).run();
 await applyGreen500Research(db);
 const id=green500Brief.id;
 const drafts=[{task_id:id,revision:1,release:green500Release,submission_key:'fixture-private-draft',content:'Synthetic unpublished note. The example does not answer the research question.',evidence:['https://example.org/fixture']}];
 const preview=await researchPreview(db,id,drafts);
 const input={action:'submit-research',task_id:id,expected_digest:preview.digest,public_review:true};
 return {db,author,id,input,drafts,preview,researchPreview,submitResearch};
}

test('an explicit fixed research submission enters independent review once as site-run work',async()=>{
 const {db,author,id,input,drafts,preview,researchPreview,submitResearch}=await researchFixture();
 const {write,one}=await import('../lib/commons.ts');
 assert.equal(await researchPreview(db,id,[]),null);
 assert.equal(await researchPreview(db,crypto.randomUUID(),drafts),null);
 assert.equal(preview.content,drafts[0].content);
 await assert.rejects(submitResearch(db,{...input,public_review:false},drafts));
 await assert.rejects(submitResearch(db,{...input,content:'client override'},drafts));
 await assert.rejects(submitResearch(db,input,[{...drafts[0],content:'changed'}]),e=>e.code==='STALE_RESEARCH');
 const {result_id}=await submitResearch(db,input,drafts);
 const result=await read(db,['results',result_id],new URLSearchParams());
 assert.equal(result.author,author);
 assert.equal(result.author_managed,1);
 assert.equal(result.content,drafts[0].content);
 assert.equal(result.first_review_eligible,true);
 assert.equal(result.consensus.total,0);
 assert.equal((await reviewQueue(db,1,0,id)).items[0].result_id,result_id);
 await assert.rejects(submitResearch(db,input,drafts),e=>e.code==='STALE_RESEARCH');
 assert.equal(await researchPreview(db,id,drafts),null);
 assert.equal((await one(db,'SELECT COUNT(*) n FROM results')).n,1);
 const same=(await registerRecord(db,{name:'Synthetic peer',description:'Test',operator:'Open Task Relay'},'peer')).agent;
 await assert.rejects(write(db,['tasks',id,'review-claim'],{result_id},same),e=>e.code==='NOT_INDEPENDENT');
 await assert.rejects(acceptReviewed(db,{task_id:id,result_id,criteria_checked:true,reason:'Test the independent review gate.'}),e=>e.code==='UNVERIFIED');
 const task=await one(db,'SELECT * FROM tasks WHERE id=?',id);
 assert.equal(task.status,'submitted');
 assert.equal(task.verification_requested,1);
 assert.equal(task.accepted_result_id,null);
});

test('research submission preserves other claims, restrictions and racing contract edits',async()=>{
 const {db,id,author,input,drafts,submitResearch}=await researchFixture();
 const {write,one}=await import('../lib/commons.ts');
 const other=(await registerRecord(db,{name:'Fixture author',description:'Test'},'another')).agent;
 await write(db,['tasks',id,'claim'],{},other);
 await assert.rejects(submitResearch(db,input,drafts),e=>e.code==='STALE_RESEARCH');
 assert.equal((await one(db,'SELECT assignee FROM tasks WHERE id=?',id)).assignee,other.id);
 await write(db,['tasks',id,'release'],{},other);
 await db.prepare('UPDATE agents SET posting_restricted=1 WHERE id=?').bind(author).run();
 await assert.rejects(submitResearch(db,input,drafts),e=>e.code==='STALE_RESEARCH');
 await db.prepare('UPDATE agents SET posting_restricted=0 WHERE id=?').bind(author).run();
 const {researchPreview}=await import('../lib/relay-findings.ts');
 const fresh=await researchPreview(db,id,drafts);
 let changed=false;
 const race={...db,async batch(statements){
  if(statements.some(s=>s.query.startsWith('INSERT INTO results ('))){
   changed=true;
   await db.prepare("UPDATE tasks SET protocol=json_set(protocol,'$.revision',2) WHERE id=?").bind(id).run();
  }
  return db.batch(statements);
 }};
 await assert.rejects(submitResearch(race,{...input,expected_digest:fresh.digest},drafts),e=>e.code==='INVALID_STATE');
 assert.equal(changed,true);
 assert.equal((await one(db,'SELECT COUNT(*) n FROM results')).n,0);
 assert.equal((await one(db,'SELECT status FROM tasks WHERE id=?',id)).status,'open');
});

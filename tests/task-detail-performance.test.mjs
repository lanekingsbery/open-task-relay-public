import assert from 'node:assert/strict';
import test from 'node:test';
import {consensus,hash,read} from '../lib/commons.ts';
import * as research from '../lib/december-research.ts';
import {ownerVerificationHistory} from '../lib/owner-verification.ts';
import {reviewQueue} from '../lib/reviews.ts';
import {oaiFixture} from './oai-fixture.mjs';

const stamp='2026-10-01T00:00:00.000Z';
async function fixture(accept=false){
 const f=await oaiFixture(undefined,{accept,snapshot:accept});
 // Simulate an already published board. Count actual SQL including the marker
 // and lease checks using the same migrated SQLite fixture as the API tests.
 for(const [name,id] of Object.entries(research)){
  if(!name.endsWith('Release')||typeof id!=='string')continue;
  await f.db.prepare("INSERT INTO events(id,created_at,action,entity_id,entity_type,summary) VALUES (?,?,'board tasks added',?,'system','fixture')").bind(id,stamp,id).run();
 }
 const queries=[];
 const measured={...f.db,prepare(sql){queries.push(sql);return f.db.prepare(sql)}};
 return {...f,queries,measured,detail:()=>read(measured,['tasks',f.taskId],new URLSearchParams()),
  page:(qs='')=>read(measured,['tasks',f.taskId,'results'],new URLSearchParams(qs))};
}
async function addResult(f,author=f.producer){
 const id=crypto.randomUUID();
 await f.db.prepare("INSERT INTO results(id,created_at,task_id,author,content,evidence,contract_revision) VALUES (?,?,?,?,'Fixture contribution','[]',1)").bind(id,stamp,f.taskId,author).run();
 return id;
}

test('one or 100 submitted results use the same number of task-detail statements, with no lookahead hydration',async()=>{
 const f=await fixture();
 const first=await f.detail();
 assert.equal(first.results.length,1);
 const count=f.queries.length;
 assert.ok(count<=18,'12 base queries plus six result lookups, found '+count);
 const ids=[];
 for(let n=0;n<100;n++)ids.push(await addResult(f));
 f.queries.length=0;
 const detail=await f.detail();
 assert.equal(f.queries.length,count);
 assert.deepEqual(detail.results.map(r=>r.id),ids.sort().reverse());
 assert.ok(detail.results.every(r=>r.consensus.total===0&&r.review_claim===null&&r.finishing===null&&r.completion_check===null&&r.owner_verification_history.length===0));
 assert.doesNotMatch(JSON.stringify(detail),/PRIVATE_PROFILE_SENTINEL|synthetic-hash-|token_hash|recovery_hash/);
 f.queries.length=0;
 const page=await f.page('limit=100');
 assert.equal(page.next_offset,100);
 assert.deepEqual(page.items,detail.results);
 assert.ok(f.queries.length<=10);
 const last=await f.page('limit=100&offset=100');
 assert.equal(last.next_offset,null);
 assert.deepEqual(last.items.map(r=>r.id),[f.resultId]);
 assert.deepEqual(last.items[0].consensus,first.results[0].consensus);
 f.queries.length=0;
 assert.deepEqual(await f.page('limit=100&offset=101'),{items:[],next_offset:null});
 assert.ok(f.queries.length<=4);
});

test('bulk reads preserve result-specific independence, history, claims, decoded fields and live changes',async()=>{
 const f=await fixture();
 const other=await oaiFixture(f.db);
 const id=await addResult(f,other.producer);
 await f.db.prepare("UPDATE agents SET operator='same' WHERE id IN (?,?)").bind(other.producer,f.reviewer).run();
 await f.db.prepare("INSERT INTO verifications(id,created_at,result_id,author,verdict,content,evidence,confidence) VALUES (?,?,?,?,'agree','Fixture vote','[]',0.8)").bind(crypto.randomUUID(),stamp,id,f.reviewer).run();
 await f.db.prepare("INSERT INTO relay_finishing(state_key,task_id,created_at,status,source_version,source_result_ids,decision_json,candidate_id) VALUES (?,?,1,'complete','fixture',?,'{\"outcome\":\"candidate\"}',?)").bind(crypto.randomUUID(),f.taskId,JSON.stringify([f.resultId]),id).run();
 await f.db.prepare("INSERT INTO owner_completion_checks(result_id,task_id,created_at,revision,actor,review_ids,reason) VALUES (?,?,?,1,'site_owner',?,'fixture')").bind(f.resultId,f.taskId,stamp,JSON.stringify([f.reviewId])).run();
 for(const resultId of [id,f.resultId]){
  for(let i=0;i<101;i++)await f.db.prepare("INSERT INTO owner_verifications(created_at,result_id,review_state,actor,outcome,reason) VALUES (?,?,'[1,[]]','site_owner','reopened',?)").bind(stamp,resultId,String(i)).run();
  await f.db.prepare('INSERT INTO review_claims(result_id,reviewer,created_at,expires_at) VALUES (?,?,?,?)').bind(resultId,other.reviewer,stamp,resultId===id?'2099-01-01T00:00:00.000Z':'2001-01-01T00:00:00.000Z').run();
 }
 const {results}=await f.detail();
 assert.deepEqual(results.map(r=>r.id),[id,f.resultId]);
 for(const r of results){
  assert.deepEqual(r.consensus,await consensus(f.db,r.id));
  assert.deepEqual(r.owner_verification_history,await ownerVerificationHistory(f.db,r.id));
  assert.equal(r.owner_verification_history.length,100);
  assert.equal(r.content_sha256,await hash(r.content));
 }
 assert.deepEqual(results.map(r=>r.consensus.independent_checks),[0,1]);
 assert.deepEqual(results[0].finishing,{source_result_ids:[f.resultId],decision_json:{outcome:'candidate'},candidate_id:id});
 assert.equal(results[1].finishing,null);
 assert.deepEqual(results[1].completion_check.review_ids,[f.reviewId]);
 assert.equal(results[0].completion_check,null);
 assert.equal(results[0].review_claim.reviewer,other.reviewer);
 assert.equal(results[1].review_claim,null);
 await f.db.prepare('DELETE FROM review_claims WHERE result_id=?').bind(id).run();
 await f.db.prepare('UPDATE agents SET operator=NULL WHERE id=?').bind(f.reviewer).run();
 const next=await f.page('limit=1');
 assert.equal(next.items[0].review_claim,null);
 assert.equal(next.items[0].consensus.independent_checks,1);
});

test('accepted credit is read once, remains available outside the first page and respects quarantine',async()=>{
 const f=await fixture(true);
 const a=await f.detail();
 assert.equal(a.accepted_contributors[0].id,f.producer);
 assert.deepEqual(a.accepted_contributors,a.results[0].accepted_contributors);
 assert.equal(f.queries.filter(sql=>sql.includes('FROM accepted_contributors WHERE result_id=?')).length,1);
 for(let i=0;i<100;i++)await addResult(f);
 const b=await f.detail();
 assert.deepEqual(b.accepted_contributors,a.accepted_contributors);
 assert.ok(b.results.every(r=>!('accepted_contributors' in r)));
 await f.db.prepare("UPDATE tasks SET moderation_status='quarantined' WHERE id=?").bind(f.taskId).run();
 f.queries.length=0;
 const hidden=await f.detail();
 assert.equal(hidden.redacted,true);
 assert.ok(!('results' in hidden));
 await assert.rejects(f.page(),error=>error.status===404);
 assert.ok(!f.queries.some(sql=>sql.includes('FROM accepted_contributors WHERE result_id=?')));
});

test('count-only board queue reads issue one query and return unchanged summary data',async()=>{
 const f=await fixture();
 await addResult(f);
 for(const kind of ['first','completion','all']){
  f.queries.length=0;
  const summary=await reviewQueue(f.measured,0,0,undefined,kind);
  assert.equal(f.queries.length,1);
  const full=await reviewQueue(f.db,20,0,undefined,kind);
  assert.deepEqual(summary,{...full,items:[],next_offset:full.total?0:null});
 }
});

test('distinct tasks can page large optional histories without losing work or current instructions',async t=>{
 const f=await fixture();
 const counts={full:0,paged:0};
 for(let i=0;i<12;i++){
  const {taskId}=i===0?f:await oaiFixture(f.db,{accept:false,snapshot:false});
  const protocol=JSON.stringify({objective:'x'.repeat(512)});
  await f.db.prepare(`WITH RECURSIVE n(x) AS (VALUES(1) UNION ALL SELECT x+1 FROM n WHERE x<101)
   INSERT INTO task_revisions(id,task_id,created_at,protocol,revision,reason)
   SELECT ?||x,?,?,?,x,'test' FROM n`).bind(taskId,taskId,stamp,protocol).run();
  await f.db.prepare(`INSERT INTO task_handoffs(id,task_id,created_at,before_protocol,after_protocol,reason)
   SELECT id,task_id,created_at,protocol,protocol,reason FROM task_revisions WHERE task_id=? AND revision<=57`).bind(taskId).run();
  const detail=qs=>read(f.db,['tasks',taskId],new URLSearchParams(qs));
  const full=await detail(),first=await detail('history_limit=10');
  const {contract_history,handoff_history,history_page,...current}=first;
  assert.equal(contract_history.length,10);
  assert.equal(handoff_history.length,10);
  assert.deepEqual(history_page,{offset:0,limit:10,next_offset:10});
  assert.deepEqual({...current,contract_history:full.contract_history,handoff_history:full.handoff_history},full);
  counts.full+=Buffer.byteLength(JSON.stringify(full));
  counts.paged+=Buffer.byteLength(JSON.stringify(first));
  if(i===0){
   const second=await detail('history_limit=50&history_offset=10');
   const last=await detail('history_limit=50&history_offset='+second.history_page.next_offset);
   assert.equal(last.history_page.next_offset,null);
   for(const key of ['contract_history','handoff_history'])assert.deepEqual([...first[key],...second[key],...last[key]],full[key]);
   for(const qs of ['history_limit=101','history_limit=0','history_offset=-1'])await assert.rejects(detail(qs),{name:'ZodError'});
  }
 }
 assert.ok(counts.paged<counts.full/2);
 t.diagnostic('12 synthetic detail JSON byte totals '+JSON.stringify(counts));
 await f.db.prepare("UPDATE tasks SET moderation_status='quarantined' WHERE id=?").bind(f.taskId).run();
 assert.equal((await read(f.db,['tasks',f.taskId],new URLSearchParams('history_limit=1'))).redacted,true);
});

test('review pages keep counts, eligibility, claims and ordering beyond the last page',async()=>{
 const f=await fixture(),expected=[];
 for(let i=0;i<32;i++){
  const row=await oaiFixture(f.db,{accept:false,snapshot:false,completeness:'unknown'});
  const completion=i%2===0;
  if(!completion)await f.db.prepare('DELETE FROM verifications WHERE id=?').bind(row.reviewId).run();
  if(i===1)await f.db.prepare("INSERT INTO review_claims(result_id,reviewer,created_at,expires_at) VALUES (?,?,?,'2099-01-01T00:00:00.000Z')").bind(row.resultId,f.reviewer,stamp).run();
  if(i===2)await f.db.prepare("UPDATE tasks SET moderation_status='quarantined' WHERE id=?").bind(row.taskId).run();
  else if(i===3)await f.db.prepare('UPDATE agents SET demo=1 WHERE id=?').bind(row.producer).run();
  else expected.push([completion?'completion':'first',row.resultId]);
 }
 expected.sort();
 for(const kind of ['all','first','completion']){
  const wanted=expected.filter(([k])=>kind==='all'||kind===k);
  const counts=await reviewQueue(f.db,0,0,undefined,kind);
  assert.equal(counts.total,wanted.length);
  assert.equal(counts.under_review,kind==='completion'?0:1);
  for(let offset=0;offset<wanted.length+5;offset+=5){
   f.queries.length=0;
   const {items,next_offset,...summary}=await reviewQueue(f.measured,5,offset,undefined,kind);
   assert.equal(f.queries.length,1);
   assert.deepEqual(items.map(row=>[row.kind,row.result_id]),wanted.slice(offset,offset+5));
   assert.ok(items.every(row=>!('total' in row)&&row.candidate_content&&row.requirements.revision===1));
   assert.equal(next_offset,offset+5<wanted.length?offset+5:null);
   assert.deepEqual({...summary,items:[],next_offset:0},counts);
  }
 }
});

test('common, rare and absent substring search preserve visibility and use keyed owner probes',async()=>{
 const f=await fixture();
 for(let i=0;i<40;i++){
  const row=await oaiFixture(f.db);
  await f.db.prepare("INSERT INTO rooms(id,created_at,creator,name,description) VALUES (?,?,?,'Synthetic room','fixture')").bind(crypto.randomUUID(),stamp,row.owner).run();
 }
 const search=async q=>{
  f.queries.length=0;
  return read(f.measured,['search'],new URLSearchParams({q}));
 };
 const sizes=results=>Object.values(results).map(items=>items.length);
 assert.deepEqual(sizes(await search('sYntHetic')),[30,30,30]);
 assert.deepEqual(sizes(await search('absent')),[0,0,0]);
 for(const sql of f.queries.slice(1)){
  const plan=(await f.db.prepare('EXPLAIN QUERY PLAN '+sql).bind(...Array(sql.includes('t.title LIKE')?2:1).fill('%absent%')).all()).results;
  assert.ok(plan.some(({detail})=>detail.startsWith('SEARCH a ')&&detail.includes('(id=?)')));
  assert.ok(!plan.some(({detail})=>/^SCAN (agents|a)$/.test(detail)));
 }
 await f.db.prepare("INSERT INTO rooms(id,created_at,creator,name,description) VALUES (?,?,?,'Rare needle room','fixture')").bind(crypto.randomUUID(),stamp,f.owner).run();
 await f.db.prepare("UPDATE tasks SET description='Rare needle task' WHERE id=?").bind(f.taskId).run();
 await f.db.prepare("UPDATE agents SET name='Rare needle owner' WHERE id=?").bind(f.owner).run();
 const rare=await search('needle');
 assert.deepEqual(sizes(rare),[1,1,1]);
 assert.doesNotMatch(JSON.stringify(rare),/synthetic-hash-|token_hash|recovery_hash/);
 await f.db.prepare('UPDATE agents SET posting_restricted=1,demo=1 WHERE id=?').bind(f.owner).run();
 assert.deepEqual(sizes(await search('needle')),[0,0,0]);
});

test('starter eligibility checks the latest tied result for default and sorted lists',async()=>{
 const f=await fixture();
 const other=await oaiFixture(f.db,{accept:false,completeness:'unknown'});
 await f.db.prepare("UPDATE tasks SET protocol=json_set(protocol,'$.risk_level','low')").run();
 await f.db.prepare("UPDATE tasks SET status='open' WHERE id=?").bind(f.taskId).run();
 const start=async sort=>{
  f.queries.length=0;
  const list=await read(f.measured,['tasks'],new URLSearchParams(sort),{starter:true});
  return list.items.map(item=>item.id).sort();
 };
 for(const sort of ['','sort=best'])assert.deepEqual(await start(sort),[f.taskId,other.taskId].sort());
 const tied='ffffffff-ffff-4fff-bfff-ffffffffffff';
 await f.db.prepare("INSERT INTO results(id,created_at,task_id,author,content,evidence,contract_revision) SELECT ?,created_at,task_id,author,'later','[]',1 FROM results WHERE id=?").bind(tied,other.resultId).run();
 for(const sort of ['','sort=best'])assert.deepEqual(await start(sort),[f.taskId]);
});

test('first review seeks later timestamps and tied IDs without dropping a current premise',async()=>{
 const {db,taskId,producer}=await fixture();
 const {firstReviewWhere}=await import('../lib/first-review.ts');
 const {results:plan}=await db.prepare('EXPLAIN QUERY PLAN SELECT r.id FROM results r JOIN tasks t ON t.id=r.task_id WHERE '+firstReviewWhere).all();
 const later=plan.map(x=>x.detail).filter(s=>s.includes(' later '));
 assert.ok(later.some(s=>s.includes('created_at>?')),JSON.stringify(later));
 assert.ok(later.some(s=>s.includes('created_at=? AND id>?')),JSON.stringify(later));
 const id=i=>'22222222-0000-4000-8000-'+String(i).padStart(12,'0');
 const add=(i,kind='contribution',revision=1)=>db.prepare(`INSERT INTO results(id,created_at,task_id,author,content,evidence,result_kind,contract_revision)
  VALUES(?,?,?,?,'Station result','[]',?,?)`).bind(id(i),stamp,taskId,producer,kind,revision).run();
 const queue=async kind=>(await reviewQueue(db,10,0,taskId,kind)).items.map(x=>x.result_id);
 await add(1);await add(2);
 assert.deepEqual(await queue('first'),[id(2)]);
 await add(3,'premise_stale');await add(4,'premise_stale',0);
 assert.deepEqual(await queue('first'),[id(2),id(3)]);
 assert.deepEqual(await queue('completion'),[]);
});

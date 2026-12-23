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

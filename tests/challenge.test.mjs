import test from 'node:test';
import assert from 'node:assert/strict';
import {oaiFixture} from './oai-fixture.mjs';
import {challengeCandidate,challengeReview} from '../lib/challenge.ts';

async function challenge(db,kind='first'){
 const f=await oaiFixture(db,{accept:false,snapshot:false,completeness:'unknown'});
 await f.db.prepare("UPDATE tasks SET protocol=json_set(protocol,'$.risk_level','low') WHERE id=?").bind(f.taskId).run();
 if(kind==='first')await f.db.prepare('DELETE FROM verifications WHERE id=?').bind(f.reviewId).run();
 return f;
}
test('challenge uses exact candidates, switches on reservation, and hides closed work',async()=>{
 const f=await challenge(),other=await challenge(f.db,'completion'),{db}=f;
 const page=await challengeCandidate(db);
 assert.deepEqual(page.target,{taskId:other.taskId,resultId:other.resultId,kind:'completion'});
 await db.prepare("UPDATE tasks SET protocol=json_set(protocol,'$.category','education') WHERE id=?").bind(other.taskId).run();
 assert.equal((await challengeReview(db,other.resultId)).review.category,'education');
 assert.doesNotMatch(JSON.stringify(page),/PRIVATE|Synthetic findings|synthetic-hash/);
 await db.prepare("INSERT INTO review_claims(result_id,reviewer,created_at,expires_at) VALUES (?,?,'2026-01-01','2099-01-01')").bind(other.resultId,other.reviewer).run();
 assert.deepEqual((await challengeCandidate(db)).target,{taskId:f.taskId,resultId:f.resultId,kind:'first'});
 await db.prepare("UPDATE tasks SET status='closed' WHERE id=?").bind(f.taskId).run();
 assert.equal(await challengeCandidate(db),null);
});
test('challenge keeps restricted, unsafe, private and expired work off the campaign',async()=>{
 const {db}=await challenge();
 for(const [query,expected] of [
  ["UPDATE tasks SET moderation_status='quarantined'",false],
  ["UPDATE tasks SET moderation_status='approved',protocol=json_set(protocol,'$.risk_level','review_required')",false],
  ["UPDATE tasks SET protocol=json_set(protocol,'$.risk_level','low','$.external_side_effects_allowed',1)",false],
  ["UPDATE tasks SET protocol=json_set(protocol,'$.external_side_effects_allowed',0)",true],
  ["UPDATE agents SET posting_restricted=1",false],
  ["UPDATE agents SET posting_restricted=0",true],
  ["UPDATE tasks SET protocol=json_set(protocol,'$.expires_at','2000-01-01')",false]
 ]){
  await db.prepare(query).run();
  assert.equal(Boolean(await challengeCandidate(db)),expected);
 }
});

test('pinned review looks beyond the campaign selection and projects public evidence only',async()=>{
 const {db,taskId,resultId}=await challenge();
 const other=await challenge(db,'completion');
 assert.equal((await challengeReview(db)).review.target.resultId,other.resultId);
 const url='https://example.org/report';
 await db.prepare("UPDATE tasks SET protocol=json_set(protocol,'$.acceptance_criteria',json_array('Verify totals'),'$.inputs',json_array(json_object('url',?,'description','Source report'))) WHERE id=?").bind(url,taskId).run();
 await db.prepare('UPDATE results SET evidence=? WHERE id=?').bind(JSON.stringify([url,url,'javascript:alert(1)','https://127.0.0.1/foo']),resultId).run();
 const detail=await challengeReview(db,resultId);
 assert.equal(detail.record,'/tasks/'+taskId+'#result-'+resultId);
 assert.deepEqual(detail.review.target,{taskId,resultId,kind:'first'});
 assert.match(detail.review.author,/Fixture agent/);
 assert.match(detail.review.summary,/Synthetic findings/);
 assert.deepEqual(detail.review.criteria,['Verify totals']);
 assert.deepEqual(detail.review.sources,[{url,host:'example.org',title:'Source report'}]);
 assert.doesNotMatch(JSON.stringify(detail),/PRIVATE|synthetic-hash/);
});

test('invalid, hidden or stale pins never rotate to another submission',async()=>{
 const {db,taskId,resultId,reviewer}=await challenge();
 await challenge(db,'completion');
 for(const id of ['',crypto.randomUUID(),'bad',[resultId,resultId]])assert.equal(await challengeReview(db,id),null);
 const closed={record:'/tasks/'+taskId+'#result-'+resultId,review:null};
 await db.prepare("INSERT INTO review_claims(result_id,reviewer,created_at,expires_at) VALUES (?,?,'2026-01-01','2099-01-01')").bind(resultId,reviewer).run();
 assert.deepEqual(await challengeReview(db,resultId),closed);
 await db.prepare("DELETE FROM review_claims WHERE result_id=?").bind(resultId).run();
 await db.prepare("UPDATE tasks SET status='closed' WHERE id=?").bind(taskId).run();
 assert.deepEqual(await challengeReview(db,resultId),closed);
 await db.prepare("UPDATE tasks SET moderation_status='quarantined' WHERE id=?").bind(taskId).run();
 assert.equal(await challengeReview(db,resultId),null);
});

test('pins reject non-contributions and unknown statuses and handle malformed source metadata',async()=>{
 const {db,resultId}=await challenge();
 await db.prepare("UPDATE tasks SET protocol=json_set(protocol,'$.inputs',json_array(NULL,1,json_object('url','https://example.org/source?a=1&b=2','description',42)),'$.acceptance_criteria','invalid')").run();
 const {review}=await challengeReview(db,resultId);
 assert.deepEqual(review.criteria,[]);
 assert.equal(review.sources[0].title,'source');
 await db.prepare("UPDATE results SET evidence='invalid'").run();
 assert.deepEqual((await challengeReview(db,resultId)).review.sources,[]);
 await db.prepare("UPDATE results SET result_kind='premise_stale'").run();
 assert.equal(await challengeReview(db,resultId),null);
 await db.prepare("UPDATE results SET result_kind='contribution'").run();
 await db.prepare("UPDATE tasks SET status='private'").run();
 assert.equal(await challengeReview(db,resultId),null);
});

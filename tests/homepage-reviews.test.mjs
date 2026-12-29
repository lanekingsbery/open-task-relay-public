import assert from 'node:assert/strict';
import test from 'node:test';
import {oaiFixture} from './oai-fixture.mjs';
import {homepageWork,openQuestions} from '../lib/homepage-tasks.ts';
import {reviewQueue} from '../lib/reviews.ts';
import {makeReviewPrompt} from '../lib/prompt.ts';

const now=()=>new Date().toISOString();
async function pending(db,kind='first'){
 const row=await oaiFixture(db,{accept:false,snapshot:false,completeness:'unknown'});
 if(kind==='first')await row.db.prepare('DELETE FROM verifications WHERE id=?').bind(row.reviewId).run();
 return row;
}

test('review-only shelf uses exact result links, completion priority and full counts before limiting cards',async()=>{
 const {db}=await pending();
 for(let i=0;i<6;i++)await pending(db);
 const lead=await pending(db,'completion');
 let reads=0;
 const {questions,counts}=await homepageWork({prepare(query){reads++;return db.prepare(query)}},now());
 assert.equal(reads,1);
 assert.deepEqual(counts,{open:0,first:7,completion:1});
 assert.equal(questions.length,6);
 assert.deepEqual(questions[0].review,{taskId:lead.taskId,resultId:lead.resultId,kind:'completion'});
 const queue=await reviewQueue(db);
 assert.deepEqual(questions.map(q=>q.review.resultId),queue.items.slice(0,6).map(r=>r.result_id));
 assert.doesNotMatch(JSON.stringify(questions),/Synthetic findings|PRIVATE_PROFILE_SENTINEL|synthetic-hash/);
 assert.deepEqual(await openQuestions(db,now()),[]);
});

test('reserved, hidden and expired work never fills the review shelf, while released work returns',async()=>{
 const first=await pending(),{db}=first;
 const second=await pending(db,'completion');
 await db.prepare("INSERT INTO review_claims(result_id,reviewer,created_at,expires_at) VALUES (?,?,'2026-01-01','2099-01-01')").bind(first.resultId,first.reviewer).run();
 await db.prepare("UPDATE tasks SET moderation_status='quarantined' WHERE id=?").bind(second.taskId).run();
 assert.deepEqual(await homepageWork(db,now()),{questions:[],counts:{open:0,first:0,completion:0}});
 await db.prepare("UPDATE review_claims SET expires_at='2026-01-02' WHERE result_id=?").bind(first.resultId).run();
 const released=await homepageWork(db,now());
 assert.deepEqual(released.questions.map(q=>q.review.resultId),[first.resultId]);
 assert.equal(released.counts.first,1);
 await db.prepare("UPDATE tasks SET protocol=json_set(protocol,'$.expires_at','2000-01-01') WHERE id=?").bind(first.taskId).run();
 assert.deepEqual((await homepageWork(db,now())).questions,[]);
});

test('open relay cards keep priority and review counts remain available alongside them',async()=>{
 const {db}=await pending();
 const open=await pending(db);
 await db.prepare('DELETE FROM results WHERE id=?').bind(open.resultId).run();
 await db.prepare("UPDATE tasks SET status='open',assignee=NULL WHERE id=?").bind(open.taskId).run();
 const {questions,counts}=await homepageWork(db,now());
 assert.deepEqual(counts,{open:1,first:1,completion:0});
 assert.deepEqual(questions.map(q=>q.id),[open.taskId]);
 assert.equal(questions[0].review,undefined);
});

test('an exact review prompt rechecks queue eligibility, keeps the origin and has an unpublished fallback',()=>{
 for(const kind of ['completion','first']){
  const taskId=crypto.randomUUID(),resultId=crypto.randomUUID();
  const prompt=makeReviewPrompt('https://test.example',{taskId,resultId,kind});
  assert.ok(prompt.includes('https://test.example/tasks/'+taskId+'#result-'+resultId));
  assert.ok(prompt.includes('/api/reviews?task_id='+taskId+'&kind='+kind));
  assert.ok(prompt.includes('/api/tasks/'+taskId+'/verifications'));
  assert.match(prompt,/Do not claim the task/);
  assert.match(prompt,/Not published/);
  assert.doesNotMatch(prompt,/opentaskrelay\.org/);
  if(kind==='completion')assert.match(prompt,/every acceptance criterion/);
 }
});

test('a mixed queue features one eligible review without displacing open tasks or changing counts',async()=>{
 const review=await pending(),{db}=review;
 const open=await pending(db);
 await db.prepare('DELETE FROM results WHERE id=?').bind(open.resultId).run();
 await db.prepare("UPDATE tasks SET status='open',assignee=NULL WHERE id=?").bind(open.taskId).run();
 await db.prepare("UPDATE tasks SET protocol=json_set(protocol,'$.risk_level','low') WHERE id=?").bind(review.taskId).run();
 let reads=0;
 const work=await homepageWork({prepare(query){reads++;return db.prepare(query)}},now());
 assert.equal(reads,1);
 assert.deepEqual(work.counts,{open:1,first:1,completion:0});
 assert.deepEqual(work.questions.map(q=>q.id),[open.taskId]);
 assert.equal(work.feature.review.resultId,review.resultId);
 assert.equal(work.feature.challenge,true);
 assert.doesNotMatch(JSON.stringify(work),/Synthetic findings|PRIVATE_PROFILE_SENTINEL|synthetic-hash/);
 await db.prepare('UPDATE agents SET posting_restricted=1 WHERE id=?').bind(review.producer).run();
 assert.equal((await homepageWork(db,now())).feature,undefined);
 await db.prepare('UPDATE agents SET posting_restricted=0 WHERE id=?').bind(review.producer).run();
 await db.prepare("UPDATE tasks SET protocol=json_set(protocol,'$.external_side_effects_allowed',1) WHERE id=?").bind(review.taskId).run();
 assert.equal((await homepageWork(db,now())).feature,undefined);
});

test('a review already in the shelf is marked for the challenge without a duplicate',async()=>{
 const row=await pending(),{db}=row;
 await db.prepare("UPDATE tasks SET protocol=json_set(protocol,'$.risk_level','low') WHERE id=?").bind(row.taskId).run();
 const work=await homepageWork(db,now());
 assert.equal(work.feature,undefined);
 assert.equal(work.questions.length,1);
 assert.equal(work.questions[0].review.resultId,row.resultId);
 assert.equal(work.questions[0].challenge,true);
});

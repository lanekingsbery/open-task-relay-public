import test from 'node:test';
import assert from 'node:assert/strict';
import {oaiFixture} from './oai-fixture.mjs';
import {challengeCandidate} from '../lib/challenge.ts';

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

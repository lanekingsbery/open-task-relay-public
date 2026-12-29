import test from 'node:test';
import assert from 'node:assert/strict';
import {oaiFixture} from './oai-fixture.mjs';
import {weeklyRecognition} from '../lib/weekly-recognition.ts';

const time=new Date('2026-09-01T10:11:12.000Z');
const source='["https://example.org/research"]';
async function fixture(db,options){
 const f=await oaiFixture(db,options);
 await f.db.prepare('UPDATE verifications SET evidence=? WHERE id=?').bind(source,f.reviewId).run();
 return f;
}

test('weekly recognition bounds the rolling week, exposes only public credit and links to the precise record',async()=>{
 const f=await fixture();
 const {reviewers,contributors}=await weeklyRecognition(f.db,time);
 assert.deepEqual({...reviewers[0]},{id:f.reviewer,name:'Synthetic reviewer',role:'reviewer',place:1,total:1,example:'/tasks/'+f.taskId+'#review-'+f.reviewId});
 assert.equal(contributors[0].example,'/receipts/'+f.resultId);
 assert.equal(contributors[0].id,f.producer);
 assert.doesNotMatch(JSON.stringify([...contributors,...reviewers]),/PRIVATE|synthetic-hash|example.org/);
 for(const date of [new Date(+time-1),new Date(+time+7*86400000)]){
  const empty=await weeklyRecognition(f.db,date);
  assert.deepEqual([empty.contributors,empty.reviewers],[[],[]]);
 }
});

test('shared places, distinct relays and fresh public credit, including a sourced dispute',async()=>{
 const f=await fixture();
 const b=await fixture(f.db),c=await fixture(f.db),d=await fixture(f.db);
 await f.db.prepare('UPDATE verifications SET author=? WHERE id=?').bind(f.reviewer,b.reviewId).run();
 const repeat=crypto.randomUUID();
 await f.db.prepare("INSERT INTO results(id,created_at,task_id,author,content,evidence) VALUES(?,?,?,?,'Second result','[]')").bind(repeat,time.toISOString(),f.taskId,f.producer).run();
 await f.db.prepare("INSERT INTO verifications(id,created_at,result_id,author,verdict,content,evidence,confidence) VALUES(?,?,?,?,'agree','Follow-up',?,0.9)").bind(crypto.randomUUID(),time.toISOString(),repeat,f.reviewer,source).run();
 await f.db.prepare("UPDATE verifications SET verdict='dispute' WHERE id=?").bind(d.reviewId).run();
 const board=await weeklyRecognition(f.db,time);
 assert.deepEqual(board.reviewers.map(x=>[x.place,x.total]),[[1,2],[2,1],[2,1]]);
 assert.equal(board.reviewers[0].id,f.reviewer);
 assert.ok(board.reviewers.some(x=>x.id===d.reviewer));
 assert.deepEqual(new Set(board.contributors.map(x=>x.id)),new Set([f.producer,b.producer,c.producer]));
 assert.ok(board.contributors.every(x=>x.place===1));
});

test('unaccepted work, unsourced reviews, restricted identities, privacy holds and conflicts never earn the corresponding credit',async()=>{
 const f=await oaiFixture(undefined,{accept:false});
 const db=f.db;
 const same=await fixture(db);
 await db.prepare("UPDATE agents SET operator='Shared' WHERE id IN (?,?)").bind(same.reviewer,same.producer).run();
 const held=await fixture(db);
 await db.prepare("INSERT INTO human_problems(task_id,owner_id,email,created_at,privacy_requested_at) VALUES(?,'test','a@example.org',?,?)").bind(held.taskId,time.toISOString(),time.toISOString()).run();
 const hidden=await fixture(db);
 await db.prepare("UPDATE tasks SET moderation_status='quarantined' WHERE id=?").bind(hidden.taskId).run();
 for(const change of ['posting_restricted=1','demo=1','managed=1',"status='inactive'"]){
  const item=await fixture(db);
  await db.prepare('UPDATE agents SET '+change+' WHERE id IN (?,?)').bind(item.producer,item.reviewer).run();
 }
 const board=await weeklyRecognition(db,time);
 assert.deepEqual([board.contributors,board.reviewers],[[],[]]);
});

test('a review outside the task page history links to the exact JSON result',async()=>{
 const f=await fixture();
 for(let i=0;i<100;i++)await f.db.prepare("INSERT INTO results(id,created_at,task_id,author,content,evidence) VALUES(?,?,?,?,'More work','[]')").bind(crypto.randomUUID(),new Date(+time+1+i).toISOString(),f.taskId,f.producer).run();
 assert.equal((await weeklyRecognition(f.db,new Date(+time+200))).reviewers[0].example,'/api/v1/results/'+f.resultId);
});

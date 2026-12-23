import assert from 'node:assert/strict';
import test from 'node:test';
import {withPublicReadSession,projectionDB} from '../lib/read-replication.ts';
import {publicRevision} from '../lib/public-cache.ts';
import {publicProblemPage,publicTask} from '../lib/public-work.ts';
import {relatedResearch} from '../lib/related-research.ts';
import {homepageData} from '../lib/homepage.ts';
import {boardCounts} from '../lib/scoreboard.ts';
import {oaiFixture} from './oai-fixture.mjs';

const origin='https://opentaskrelay.org';
const request=(path='/',headers={},method='GET')=>new Request(origin+path,{headers,method});
const latest='SELECT rowid AS seq FROM events ORDER BY rowid DESC LIMIT 1';

// An opaque test session gets a bookmark only after the first query succeeds.
// Record the exact SQL boundary without requiring network calls or real data.
async function fixture(){
 const {db:sql,taskId}=await oaiFixture();
 const sessions=[],direct=[];
 const db={...sql,prepare(query){direct.push(query);return sql.prepare(query)},withSession(constraint){
  const queries=[];
  let bookmark=null;
  const session={getBookmark:()=>bookmark,prepare(query){
   if(!bookmark){
    assert.equal(query,latest);
    return {async first(){const row=await sql.prepare(query).first();bookmark='server-'+row.seq;return row}};
   }
   queries.push(query);
   assert.match(query.trim(),/^(?:WITH|SELECT)\b/i);
   return sql.prepare(query);
  }};
  sessions.push({constraint,session,queries});
  return session;
 }};
 const page=(path,read)=>withPublicReadSession(request(path,{'X-D1-Bookmark':'untrusted'}),db,true,async primary=>{
  const revision=await primary.prepare(latest).first();
  return publicRevision.run(String(revision.seq),read);
 });
 return {db,taskId,sessions,direct,page};
}

test('fresh primary revision precedes display reads, preserves cache keys and respects quarantine',async()=>{
 const {db,taskId,sessions,direct,page}=await fixture();
 const home=()=>page('/',()=>homepageData(db));
 const board=()=>page('/tasks?status=solved',()=>Promise.all([
  publicProblemPage(db,{status:'solved'},{prepared:true,matchingCount:true}),boardCounts(db)
 ]));
 const snapshot=await home();
 assert.equal(snapshot.accepted[0].id,taskId);
 assert.equal(sessions[0].queries.length,3);
 assert.equal(await home(),snapshot);
 assert.equal(sessions[1].queries.length,0,'cache remains bound to the original database');
 assert.equal((await board())[0].items[0].id,taskId);
 assert.equal(sessions[2].queries.length,2);
 await page('/tasks/'+taskId,async()=>{
  assert.equal((await publicTask(db,taskId)).id,taskId);
  await relatedResearch(db,'open-data',taskId);
 });
 assert.equal(sessions[3].queries.length,1);
 assert.equal(direct.length,1,'task visibility reads stay on the primary');
 await db.prepare("UPDATE tasks SET moderation_status='quarantined' WHERE id=?").bind(taskId).run();
 await db.prepare("INSERT INTO events(id,created_at,action,entity_type,entity_id,summary) VALUES (?,?,'moderated','tasks',?,'test')").bind(crypto.randomUUID(),new Date().toISOString(),taskId).run();
 assert.deepEqual((await home()).accepted,[]);
 assert.deepEqual((await board())[0].items,[]);
 assert.ok(sessions.every(x=>x.constraint==='first-primary'));
 assert.equal(projectionDB(db),db);
});

test('credentialed requests, non-display routes, reloads and disabled flags stay primary',async()=>{
 const {db,sessions}=await fixture();
 const excluded=[
  request('/api/tasks'),request('/moderation'),request('/tasks.rsc'),request('/tasks/invalid'),
  request('/tasks',{},'POST'),request('/tasks',{},'HEAD'),new Request('https://example.org/tasks'),
  ...['Cookie','Authorization','CF-Access-JWT-Assertion','oai-authenticated-user-email','Next-Router-Prefetch','x-vinext-test','RSC','Range'].map(name=>request('/tasks',{[name]:'1'})),
  request('/tasks',{'Cache-Control':'no-cache'})
 ];
 for(const req of [...excluded,request()]){
  const enabled=excluded.includes(req);
  const value=await withPublicReadSession(req,db,enabled,async primary=>{
   assert.equal(primary,db);
   return publicRevision.run('test',()=>projectionDB(db));
  });
  assert.equal(value,db);
 }
 assert.equal(sessions.length,0);
});

test('a failed revision, unsupported session or absent bookmark cannot enable a replica read or replay the render',async()=>{
 const {db}=await fixture();
 for(const candidate of [{},{withSession(){throw Error('unsupported')}},{withSession(){return {}}}]){
  await withPublicReadSession(request(),candidate,true,async primary=>assert.equal(primary,candidate));
 }
 await withPublicReadSession(request(),db,true,async primary=>{
  assert.equal(publicRevision.run('ok',()=>projectionDB(db)),db,'before first query');
  await primary.prepare(latest).first();
  assert.equal(publicRevision.run(null,()=>projectionDB(db)),db);
  primary.getBookmark=()=>{throw Error('unsupported')};
  assert.equal(publicRevision.run('ok',()=>projectionDB(db)),db);
 });
 let calls=0;
 await assert.rejects(withPublicReadSession(request(),db,true,async()=>{
  calls++;throw Error('render failed');
 }),/render failed/);
 assert.equal(calls,1);
});

test('concurrent display requests have independent bookmarks and never cross database bindings',async()=>{
 const {db,sessions}=await fixture();
 const other={...db};
 const readers=Array.from({length:6},()=>withPublicReadSession(request('/tasks'),db,true,async primary=>{
  await primary.prepare(latest).first();
  await publicRevision.run('current',async()=>{
   await new Promise(resolve=>setImmediate(resolve));
   assert.equal(projectionDB(db),primary);
   assert.equal(projectionDB(other),other);
  });
 }));
 await Promise.all(readers);
 assert.equal(new Set(sessions.map(x=>x.session)).size,readers.length);
});

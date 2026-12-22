import test from 'node:test';
import assert from 'node:assert/strict';
import {homepageEdge as guardedHome,invalidateHomepageHTML} from '../worker/homepage-edge.ts';
const stableDB={prepare:()=>({first:async()=>({seq:1,tag:'AA'})})};
const homepageEdge=(request,render,ctx)=>guardedHome(request,render,ctx,stableDB);
test('homepage edge cache: fresh, stale background refresh, invalidation, variants and failures',async()=>{
 globalThis.__PUBLIC_BUILD_KEY__='edge-test';const original=globalThis.caches,realNow=Date.now;
 let now=realNow(),stored=null,renders=0,release;Date.now=()=>now;
 globalThis.caches={open:async()=>({match:async()=>stored?.clone(),put:async(k,r)=>{stored=r},delete:async()=>{stored=null;return true}})};
 const pending=[],ctx={waitUntil:p=>pending.push(p)},request=(headers={},path='/')=>new Request('https://opentaskrelay.org'+path,{headers});
 const render=async()=>{renders++;if(release)await new Promise(r=>release=r);return new Response('<html>'+renders+'</html>',{headers:{'Content-Type':'text/html','Cache-Control':'no-store'}})};
 try{
  const miss=await homepageEdge(request(),render,ctx);assert.equal(miss.headers.get('X-Relay-Page-Cache'),'MISS');assert.match(miss.headers.get('Server-Timing'),/d1;dur=0.0/);
  assert.equal((await homepageEdge(request(),render,ctx)).headers.get('X-Relay-Page-Cache'),'HIT');assert.equal(renders,1);
  now+=46_000;release=true;const stale=await homepageEdge(request(),render,ctx);assert.equal(stale.headers.get('X-Relay-Page-Cache'),'STALE');assert.equal(await stale.text(),'<html>1</html>');assert.doesNotMatch(stale.headers.get('Server-Timing'),/d1;/);assert.equal(renders,2);
  await homepageEdge(request(),render,ctx);assert.equal(renders,2,'Only one background refresh per isolate');
  release();release=null;await Promise.all(pending);assert.equal((await homepageEdge(request(),render,ctx)).headers.get('X-Relay-Page-Cache'),'HIT');
  await invalidateHomepageHTML('https://opentaskrelay.org');assert.equal((await homepageEdge(request(),render,ctx)).headers.get('X-Relay-Page-Cache'),'MISS');
  for(const headers of [{'CF-Access-Jwt-Assertion':'private-owner-token'},{Authorization:'Bearer secret'},{Cookie:'session=secret'},{RSC:'1'},{'Next-Router-Prefetch':'1'},{Range:'bytes=0-9'}])assert.equal((await homepageEdge(request(headers),render,ctx)).headers.get('X-Relay-Page-Cache'),null);
  for(const path of ['/?x=1','/moderation','/api/tasks','/index.rsc'])assert.equal((await homepageEdge(request({},path),render,ctx)).headers.get('X-Relay-Page-Cache'),null);
  const before=renders;await homepageEdge(request({'Cache-Control':'no-cache'}),render,ctx);assert.equal(renders,before+1);
  for(const extra of [{'Set-Cookie':'session=x'},{'Cache-Control':'private, no-store'},{Vary:'*'}]){await invalidateHomepageHTML('https://opentaskrelay.org');await homepageEdge(request(),async()=>new Response('private',{headers:{'Content-Type':'text/html',...extra}}),ctx);assert.equal(stored,null);}
  globalThis.caches={open:async()=>{throw Error('offline')}};assert.equal((await homepageEdge(request(),render,ctx)).headers.get('X-Relay-Page-Cache'),'BYPASS');
 }finally{globalThis.caches=original;Date.now=realNow;delete globalThis.__PUBLIC_BUILD_KEY__;}
});

test('cold HTML is delivered before storage and incomplete snapshots never replace it',async t=>{
 const {requestTiming}=await import('../lib/request-timing.ts');
 const original=globalThis.caches;
 globalThis.__PUBLIC_BUILD_KEY__='pending-home';
 const request=new Request('https://opentaskrelay.org/');
 const tasks=[],ctx={waitUntil:p=>tasks.push(p)};
 let release,stored=null;
 const writing=new Promise(resolve=>{release=resolve});
 t.after(()=>{release();globalThis.caches=original;delete globalThis.__PUBLIC_BUILD_KEY__});
 globalThis.caches={open:async()=>({
  match:async()=>stored?.clone(),
  put:async(k,value)=>{await writing;stored=value},
  delete:async()=>{stored=null;return true}
 })};
 const html=()=>new Response('page',{headers:{'Content-Type':'text/html'}});
 const miss=await homepageEdge(request,async()=>html(),ctx);
 assert.equal(miss.headers.get('X-Relay-Page-Cache'),'MISS');
 assert.equal(await miss.text(),'page');
 assert.equal(tasks.length,1);
 assert.equal(stored,null);
 // A write during the background put must not reintroduce stale HTML.
 await invalidateHomepageHTML('https://opentaskrelay.org');
 release();await Promise.all(tasks);assert.equal(stored,null);
 const partial=await homepageEdge(request,async()=>{
  requestTiming.getStore().incomplete=true;
  return html();
 },ctx);
 assert.equal(await partial.text(),'page');
 assert.equal(partial.headers.get('Cache-Control'),'no-store');
 assert.equal(partial.headers.get('X-Relay-Rendered-At'),null);
 assert.equal(tasks.length,1);
});

test('moderation revision guards edge HTML and public projections across locations and on lookup failure',async t=>{
 const {publicData}=await import('../lib/public-cache.ts');
 const original=globalThis.caches;globalThis.__PUBLIC_BUILD_KEY__='privacy-home';
 t.after(()=>{globalThis.caches=original;delete globalThis.__PUBLIC_BUILD_KEY__});
 let version=1,body='old',stored,reads=0;
 const db={prepare:()=>({first:async()=>{
  if(version===null)throw Error('Database temporarily unavailable');
  return {seq:version,tag:'AA'};
 }})};
 const ctx={waitUntil:()=>{}};
 globalThis.caches={open:async()=>({
  match:async()=>stored?.clone(),
  put:async(_key,response)=>{stored=response}
 })};
 const get=async(path='/')=>{
  const request=new Request('https://opentaskrelay.org'+path);
  const response=await guardedHome(request,async()=>{
   const text=await publicData(db,'test',async()=>{reads++;return body});
   return new Response(text,{headers:{'Content-Type':'text/html','Cache-Control':'no-store'}});
  },ctx,db);
  assert.equal(response.headers.get('X-Relay-Internal-Revision'),null);
  assert.equal(response.headers.get('Cache-Control'),'no-store');
  return response.text();
 };
 assert.equal(await get(),'old');assert.equal(await get(),'old');assert.equal(reads,1);
 version=2;body='removed';
 assert.equal(await get(),'removed');assert.equal(await get('/tasks'),'removed');assert.equal(reads,2);
 version=null;body='fresh only';
 assert.equal(await get(),'fresh only');assert.equal(await get('/tasks.rsc'),'fresh only');assert.equal(reads,4);
 version=3;body='restored';
 assert.equal(await get(),'restored');assert.equal(reads,5);
});

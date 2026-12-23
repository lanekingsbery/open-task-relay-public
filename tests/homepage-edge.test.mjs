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

function homeFixture(t,build){
 const original=globalThis.caches;
 globalThis.__PUBLIC_BUILD_KEY__=build;
 t.after(()=>{globalThis.caches=original;delete globalThis.__PUBLIC_BUILD_KEY__});
 let stored=null,revision=1,checks=0;
 const tasks=[];
 const db={prepare:()=>({first:async()=>{
  checks++;
  if(revision===null)throw Error('Revision unavailable');
  return {seq:revision,tag:'AA'};
 }})};
 const ctx={waitUntil:p=>tasks.push(p)};
 globalThis.caches={open:async()=>({
  match:async()=>stored?.clone(),
  put:async(_key,value)=>{stored=value},
  delete:async()=>{stored=null;return true},
 })};
 return {
  get(render,reduced=false,headers={}){
   const request=new Request('https://opentaskrelay.org/',{headers});
   return guardedHome(request,render,ctx,db,{reduced,replicas:false});
  },
  revision(value){revision=value},
  checks:()=>checks,
  tasks,
 };
}
const documentResponse=(text,headers={},status=200)=>new Response(text,{status,headers:{'Content-Type':'text/html',...headers}});
const nextTurn=()=>new Promise(done=>setImmediate(done));

test('one cold home render serves independent copies to concurrent readers, including cache-only readers',async t=>{
 const home=homeFixture(t,'home-join');
 const hold=Promise.withResolvers();
 let renders=0;
 const render=async()=>{renders++;await hold.promise;return documentResponse('shared homepage')};
 const first=home.get(render);
 await nextTurn();
 const followers=Array.from({length:8},(_,i)=>home.get(render,i%2===0));
 await nextTurn();
 hold.resolve();
 const [leader,...copies]=await Promise.all([first,...followers]);
 assert.equal(home.checks(),9,'Each request must validate the current revision');
 assert.equal(renders,1);
 assert.equal(home.tasks.length,1,'Only the leader may populate the cache');
 assert.equal(leader.headers.get('X-Relay-Page-Cache'),'MISS');
 for(const copy of copies){
  assert.equal(copy.headers.get('X-Relay-Page-Cache'),'COALESCED');
  assert.equal(copy.headers.get('X-Relay-Internal-Revision'),null);
  assert.equal(copy.headers.get('Cache-Control'),'no-store');
 }
 leader.headers.set('X-Private-Test','isolated');
 assert.equal(copies[0].headers.get('X-Private-Test'),null);
 for(const response of [leader,...copies])assert.equal(await response.text(),'shared homepage');
 await Promise.all(home.tasks);
});

test('reduced mode reuses validated HIT and STALE home pages without refresh or cold rendering',async t=>{
 const home=homeFixture(t,'home-reduced');
 let now=1_000_000,renders=0;
 t.mock.method(Date,'now',()=>now);
 const render=async()=>{renders++;return documentResponse('public home')};
 const denied=async(headers={})=>{
  const response=await home.get(render,true,headers);
  assert.equal(response.status,503);
  assert.equal(response.headers.get('Retry-After'),'5');
  assert.equal(response.headers.get('Cache-Control'),'no-store');
  assert.equal(response.headers.get('X-Relay-Page-Cache'),null);
  assert.doesNotMatch(await response.text(),/public home/);
 };
 await denied();
 assert.equal(renders,0);assert.equal(home.tasks.length,0);
 assert.equal((await home.get(render)).headers.get('X-Relay-Page-Cache'),'MISS');
 await Promise.all(home.tasks);
 for(const [age,state] of [[1,'HIT'],[45_000,'STALE'],[164_999,'STALE']]){
  now=1_000_000+age;
  const response=await home.get(render,true);
  assert.equal(response.status,200);
  assert.equal(response.headers.get('X-Relay-Page-Cache'),state);
  assert.equal(response.headers.get('X-Relay-Internal-Revision'),null);
  assert.equal(await response.text(),'public home');
 }
 await denied({'Cache-Control':'no-cache'});
 home.revision(2);await denied();
 home.revision(null);await denied();
 home.revision(1);now++;await denied();
 assert.equal(renders,1);
 assert.equal(home.tasks.length,1,'No background work while pressure is high');
 assert.equal((await home.get(render)).headers.get('X-Relay-Page-Cache'),'MISS');
 assert.equal(renders,2);
 await Promise.all(home.tasks);
});

test('private, failed, incomplete and non-HTML home responses are never shared with waiters',async t=>{
 const {requestTiming}=await import('../lib/request-timing.ts');
 const home=homeFixture(t,'home-uncacheable');
 for(const [name,headers,status] of [
  ['cookie',{'Set-Cookie':'private=only'}],
  ['private',{'Cache-Control':'private, no-store'}],
  ['vary',{Vary:'*'}],
  ['json',{'Content-Type':'application/json'}],
  ['error',{},503],
  ['partial',{}],
 ]){
  let renders=0;
  const hold=Promise.withResolvers();
  const render=async()=>{
   const id=++renders;
   if(id===1)await hold.promise;
   if(name==='partial')requestTiming.getStore().incomplete=true;
   return documentResponse(name+'-'+id,headers,status);
  };
  const first=home.get(render);
  await nextTurn();
  const normal=home.get(render),reduced=home.get(render,true);
  await nextTurn();
  hold.resolve();
  const [a,b,c]=await Promise.all([first,normal,reduced]);
  assert.equal(await a.text(),name+'-1');
  assert.equal(await b.text(),name+'-2');
  assert.equal(c.status,503);
  assert.equal(c.headers.get('Set-Cookie'),null);
  assert.doesNotMatch(await c.text(),new RegExp(name+'-1'));
  assert.equal(renders,2,name);
  for(const response of [a,b,c])assert.equal(response.headers.get('X-Relay-Page-Cache'),null);
 }
 assert.equal(home.tasks.length,0);
 assert.equal((await home.get(async()=>documentResponse('healthy'))).headers.get('X-Relay-Page-Cache'),'MISS');
 await Promise.all(home.tasks);
});

test('an eligible cold task can stay readable under pressure with one checked query and no cache writes',async t=>{
 const original=globalThis.caches;
 globalThis.__PUBLIC_BUILD_KEY__='checked-brief';
 let writes=0,checks=0;
 t.after(()=>{globalThis.caches=original;delete globalThis.__PUBLIC_BUILD_KEY__});
 globalThis.caches={open:async()=>({match:async()=>undefined,put:async()=>{writes++}})};
 const id='19c370e7-45a0-5909-8e58-56f3421d5e64',url='https://opentaskrelay.org/tasks/'+id;
 let visible=true;
 const db={prepare:sql=>({bind:bound=>({first:async()=>{
  assert.equal(bound,id);
  assert.match(sql,/moderation_status='approved'/);
  assert.match(sql,/substr\(t.description,1,1201\)/);
  checks++;
  return visible?{seq:2,tag:'A',title:'Is </title><script>bad()</script> safe?',description:'<img onerror=bad> & data '+ 'z'.repeat(1250)+'hidden tail'}:null;
 }})})};
 const fetchBrief=(headers={})=>guardedHome(new Request(url,{headers}),async()=>assert.fail('expensive render'),
  {waitUntil:()=>{writes++}},db,{reduced:true,replicas:false});
 const response=await fetchBrief();
 assert.equal(response.status,200);
 assert.equal(checks,1);
 assert.equal(response.headers.get('Cache-Control'),'no-store');
 assert.equal(response.headers.get('X-Relay-Mode'),'reduced');
 assert.equal(response.headers.get('X-Relay-Page-Cache'),null);
 const html=await response.text();
 assert.match(html,/&lt;script&gt;bad/);
 assert.match(html,/&lt;img onerror=bad&gt; &amp; data/);
 assert.doesNotMatch(html,/<script|<img|hidden tail|data-relay-task/);
 assert.ok(html.includes('data-relay-brief="'+id+'"')&&html.includes('href="/tasks/'+id+'"'));
 assert.ok(response.headers.get('Content-Security-Policy').includes("'nonce-"+html.match(/style nonce="([a-f0-9]+)"/)[1]+"'"));
 for(const headers of [{Cookie:'session=x'},{Authorization:'protected'},{RSC:'1'},{'Cache-Control':'no-cache'}]){
  assert.equal((await fetchBrief(headers)).status,503);
 }
 visible=false;
 const hidden=await fetchBrief();
 assert.equal(hidden.status,503);
 assert.doesNotMatch(await hidden.text(),/data-relay-brief|onerror/);
 assert.equal(writes,0);
});

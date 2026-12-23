import test from 'node:test';
import assert from 'node:assert/strict';
import {publicRevision} from '../lib/public-cache.ts';
import {taskEdge} from '../worker/task-edge.ts';

const origin='https://opentaskrelay.org';
const id='11223344-5566-7788-9900-112233445566',path='/tasks/'+id;
const page=(text,task=id)=>'<html><body><main data-relay-task="'+task+'">'+text+'</main></body></html>';
const headers={'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store',
 'Content-Security-Policy':"default-src 'self'; script-src 'self' 'nonce-"+'a'.repeat(32)+"';",
 'Vary':'RSC, Next-Router-State-Tree, Next-Url, X-Vinext-Interception-Context'};
const documentResponse=(text,extra={})=>new Response(page(text),{headers:{...headers,...extra}});
const state=response=>response.headers.get('X-Relay-Page-Cache');
function setup(t){
 const old=globalThis.caches,build=globalThis.__PUBLIC_BUILD_KEY__,saved=new Map(),writes=[];
 globalThis.__PUBLIC_BUILD_KEY__=crypto.randomUUID();
 globalThis.caches={open:async()=>({
  match:async key=>saved.get(key.url)?.clone(),
  put:async(key,value)=>saved.set(key.url,value),
 })};
 t.after(()=>{globalThis.caches=old;globalThis.__PUBLIC_BUILD_KEY__=build});
 const ctx={waitUntil:p=>writes.push(p)};
 const get=(render,{version='v1',url=origin+path,headers={},method='GET',reduced=false}={})=>
  publicRevision.run(version,()=>taskEdge(new Request(url,{headers,method}),render,ctx,{reduced}));
 return {get,saved,writes};
}

test('a cold task shares completed bytes, preserves revision isolation and expires without stale fallback',async t=>{
 const {get,writes,saved}=setup(t);
 let now=Date.now(),renders=0;
 t.mock.method(Date,'now',()=>now);
 const gate=Promise.withResolvers();
 const slow=async()=>{renders++;await gate.promise;return documentResponse('first')};
 const load=get(slow),joins=Array.from({length:20},(_,i)=>get(slow,{reduced:i%2===0}));
 const updated=await get(async()=>documentResponse('second'),{version:'v2'});
 assert.equal(await updated.text(),page('second'));
 gate.resolve();
 const all=await Promise.all([load,...joins]);
 assert.equal(renders,1);
 assert.equal(state(all[0]),'MISS');
 for(const [i,r] of all.entries()){
  if(i)assert.equal(state(r),'COALESCED');
  assert.equal(r.headers.get('Cache-Control'),'no-store');
  assert.ok(!r.headers.has('X-Relay-Internal-Revision'));
  assert.equal(await r.text(),page('first'));
 }
 await Promise.all(writes);
 assert.equal(saved.size,1);
 const noRender=async()=>assert.fail('should not render');
 // A late writer for v1 cannot serve v1 to a reader holding v2.
 assert.equal(await (await get(noRender,{version:'v2',reduced:true})).text(),page('second'));
 now+=29_999;
 assert.equal(state(await get(noRender,{reduced:true})),'HIT');
 now++;
 const busy=await get(noRender,{reduced:true});
 assert.equal(busy.status,503);assert.equal(busy.headers.get('Retry-After'),'5');
 assert.equal(state(busy),null);
 assert.equal(state(await get(slow)),'MISS');
 assert.equal(renders,2);
});

test('a separate isolate checks edge revision, clock and eligibility and strips internal headers',async t=>{
 const {get,writes,saved}=setup(t);
 let now=Date.now();
 t.mock.method(Date,'now',()=>now);
 await get(async()=>documentResponse('published'));
 await Promise.all(writes);
 const [address,entry]=[...saved.entries()][0];
 assert.equal(entry.headers.get('X-Relay-Internal-Revision'),'v1');
 assert.equal(entry.headers.get('Cache-Control'),'public, max-age=30');
 const request=new Request(origin+path);
 const cold=async version=>{
  const {taskEdge:other}=await import(new URL('../worker/task-edge.ts',import.meta.url).href+'?isolate='+crypto.randomUUID());
  return publicRevision.run(version,()=>other(request,async()=>assert.fail('no cold render in reduced mode'),{waitUntil(){}},{reduced:true}));
 };
 const hit=await cold('v1');
 assert.equal(state(hit),'HIT');assert.equal(await hit.text(),page('published'));
 assert.ok(!hit.headers.has('X-Relay-Internal-Revision'));
 assert.ok(!hit.headers.has('X-Relay-Rendered-At'));
 assert.equal((await cold('v2')).status,503);
 assert.equal((await cold(null)).status,503);
 saved.set(address,new Response(page('wrong task',crypto.randomUUID()),entry));
 assert.equal((await cold('v1')).status,503);
 saved.set(address,entry);
 now+=30_001;
 assert.equal((await cold('v1')).status,503);
});

test('private, framework, refresh and noncanonical requests always bypass the shared task document',async t=>{
 const {get}=setup(t);
 await get(async()=>documentResponse('public'));
 const direct=async()=>documentResponse('uncached');
 for(const options of [
  {version:null},{method:'HEAD'},{method:'POST'},{url:origin+path+'.rsc'},{url:origin+path+'?q=a'},
  {url:origin+path+'/'},{url:'https://www.opentaskrelay.org'+path},{url:origin+'/api'+path},
  {url:origin+'/tasks/not-an-id'},{url:origin+path+'/evidence'},
  ...['Authorization','Cookie','CF-Access-Jwt-Assertion','OAI-Authenticated-User-ID','Range','If-None-Match',
   'RSC','Next-Router-State-Tree','Next-Router-Prefetch','Next-Url','X-Vinext-Mounted-Slots','X-Relay-Render-Nonce'].map(k=>({headers:{[k]:'1'}})),
  {headers:{Accept:'text/x-component, */*'}},{headers:{Accept:'application/json'}},
  ...['no-cache','no-store','max-age=0'].map(v=>({headers:{'Cache-Control':v}})),
 ]){
  const res=await get(direct,options);assert.equal(state(res),null);
  if(options.method!=='HEAD')assert.equal(await res.text(),page('uncached'));
 }
 assert.equal(await (await get(direct)).text(),page('public'));
 assert.equal((await get(direct,{reduced:true,version:null})).status,503);
});

test('private, failed, partial and oversized renders cannot become shared HTML',async t=>{
 const {get,saved}=setup(t);
 const large=page('large response '.repeat(20000));
 for(const render of [
  ...[{'Set-Cookie':'session=private'},{'Cache-Control':'private, no-store'},{'Content-Type':'text/x-component'},
   {Vary:'*'},{Vary:'Cookie'},{'Content-Security-Policy':"default-src 'none'"},{'X-Relay-Mode':'reduced'}]
   .map(extra=>async()=>documentResponse('private',extra)),
  async()=>new Response(page('failed'),{status:500,headers}),
  async()=>new Response('<html><main>Quarantined task</main></html>',{headers}),
  async()=>new Response(page('partial').slice(0,-15),{headers}),
  async()=>new Response(page('<!--$!-->'),{headers}),
  async()=>new Response(page('someone else','another-task'),{headers}),
  async()=>new Response(new ReadableStream({start(c){
   for(let i=0;i<large.length;i+=10000)c.enqueue(new TextEncoder().encode(large.slice(i,i+10000)));
   c.close();
  }}),{headers}),
 ]){
  const expected=await render(),actual=await get(render);
  assert.equal(state(actual),null);assert.equal(actual.status,expected.status);
  assert.equal(await actual.text(),await expected.text());
  assert.equal((await get(render,{reduced:true})).status,503);
 }
 let renders=0;
 const personal=async()=>documentResponse('private '+ ++renders,{'Set-Cookie':'session=one'});
 const pair=await Promise.all([get(personal),get(personal)]);
 assert.notEqual(await pair[0].text(),await pair[1].text());
 assert.equal(saved.size,0);
 await assert.rejects(get(async()=>{throw Error('render failed')}),/render failed/);
 globalThis.caches={open:async()=>{throw Error('no cache')}};
 assert.equal(state(await get(async()=>documentResponse('safe'))),'MISS');
});

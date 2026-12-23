import test from 'node:test';
import assert from 'node:assert/strict';
import {busyResponse,createReadPressure} from '../worker/read-pressure.ts';

const task='/tasks/01234567-89ab-cdef-0123-456789abcdef';
const req=(path='/activity',headers={},method='GET')=>new Request('https://opentaskrelay.org'+path,{headers,method});
const ok=async reduced=>{assert.equal(reduced,false);return new Response('OK')};
const fail=async()=>new Response('unavailable',{status:503});
const unexpected=async()=>assert.fail('shed requests must not touch the database');
const cached=state=>new Response('cached',{headers:{'X-Relay-Page-Cache':state}});
async function trip(gate){for(let n=0;n<3;n++)await gate.run(req(),fail)}

test('overload replies are transient and accessible without executing JavaScript or echoing inputs',async()=>{
 const html=busyResponse(req('/tasks?search=private-word'));
 assert.equal(html.status,503);
 assert.equal(html.headers.get('retry-after'),'5');
 assert.equal(html.headers.get('x-relay-mode'),'reduced');
 assert.equal(html.headers.get('cache-control'),'no-store');
 assert.match(html.headers.get('content-type'),/^text\/html/);
 assert.match(html.headers.get('content-security-policy'),/frame-ancestors 'none'/);
 const body=await html.text();
 assert.match(body,/<html lang="en">.*<main><h1>Open Task Relay is busy<\/h1>.*5 seconds/);
 assert.match(body,/href="\/agent-guide"/);
 assert.doesNotMatch(body,/private-word|script|http-equiv|img src/i);
 const api=busyResponse(req('/api/v1/tasks?search=private-word'));
 assert.match(api.headers.get('content-type'),/^application\/json/);
 assert.match(api.headers.get('access-control-expose-headers'),/Retry-After/);
 const {error}=await api.json();
 assert.equal(error.code,'SERVICE_UNAVAILABLE');
 assert.match(error.message,/5 seconds/);
 assert.doesNotMatch(error.message,/private-word/);
 for(const path of ['/api/tasks','/tasks']){
  const head=busyResponse(req(path,{},'HEAD'));
  assert.equal(head.body,null);
  assert.equal(head.headers.get('retry-after'),'5');
 }
});

test('concurrent reads reserve bounded room for cached documents and drain immediately',async t=>{
 const warnings=[];
 t.mock.method(console,'warn',line=>warnings.push(line));
 const gate=createReadPressure(()=>123);
 const first=Promise.withResolvers(),second=Promise.withResolvers();
 const running=Array.from({length:48},(_,i)=>gate.run(req('/tasks?search=private-word',{'CF-Connecting-IP':'192.0.2.'+i}),async reduced=>{
  assert.equal(reduced,false);
  await first.promise;
  return new Response('OK');
 }));
 try{
  for(const path of ['/activity','/tasks','/tasks?status=active','/api/tasks','/api/v1/feed','/api/reviews','/trophy-case','/archive','/%74asks/','/tasks/not-a-uuid',task+'?x=1',task+'.rsc',task.replace('abcd','ABCD'),'/?x=1']){
   assert.equal((await gate.run(req(path),unexpected)).status,503,path);
  }
  for(const headers of [{Range:'bytes=0-1'},{RSC:'1'},{'Cache-Control':'no-cache'},{'Next-Router-Prefetch':'1'}]){
   assert.equal((await gate.run(req(task,headers),unexpected)).status,503);
  }
  const extra=Array.from({length:48},(_,i)=>gate.run(req(i%2?task:'/'),async reduced=>{
   assert.equal(reduced,true);
   await second.promise;
   return cached('HIT');
  }));
  assert.equal((await gate.run(req('/'),unexpected)).status,503);
  assert.equal((await gate.run(req(task),unexpected)).status,503);
  assert.equal((await gate.run(req('/api/health'),ok)).status,200);
  assert.equal((await gate.run(req('/api/tasks/t/claim',{},'POST'),ok)).status,200);
  second.resolve();
  assert.ok((await Promise.all(extra)).every(r=>r.status===200));
  first.resolve();
  assert.ok((await Promise.all(running)).every(r=>r.status===200));
  assert.equal((await gate.run(req(),ok)).status,200);
  assert.equal(warnings.length,1);
  assert.doesNotMatch(warnings.join(''),/private-word|192\.0\.2|tasks/);
 }finally{first.resolve();second.resolve()}
});

test('repeated origin failures pause expensive reads until one fresh healthy probe succeeds',async t=>{
 t.mock.method(console,'warn',()=>{});
 let now=1;
 const gate=createReadPressure(()=>now);
 const late=Promise.withResolvers();
 const old=gate.run(req(),async()=>late.promise);
 await trip(gate);
 late.resolve(new Response('old'));
 await old;
 now+=4999;
 assert.equal((await gate.run(req('/api/tasks'),unexpected)).status,503);
 assert.equal((await gate.run(req(task),async reduced=>{
  assert.equal(reduced,true);return cached('HIT');
 })).status,200);
 now++;
 const blocker=Promise.withResolvers();
 const probe=gate.run(req(),async reduced=>{assert.equal(reduced,false);return blocker.promise});
 assert.equal((await gate.run(req(),unexpected)).status,503);
 blocker.resolve(await fail());await probe;
 now+=4999;
 assert.equal((await gate.run(req(),unexpected)).status,503);
 now++;
 for(const state of ['HIT','COALESCED','STALE']){
  await gate.run(req(task),async()=>cached(state));
  const pending=Promise.withResolvers();
  const attempt=gate.run(req(),async()=>pending.promise);
  assert.equal((await gate.run(req(),unexpected)).status,503);
  pending.resolve(new Response(null,{status:404}));await attempt;
 }
 await gate.run(req('/api/tasks'),ok);
 assert.ok((await Promise.all([gate.run(req(),ok),gate.run(req(),ok)])).every(r=>r.status===200));
});

test('reduced mode leaves authenticated flows, submissions, health and discovery alone',async t=>{
 t.mock.method(console,'warn',()=>{});
 const gate=createReadPressure(()=>1);
 await trip(gate);
 for(const path of ['/api/health','/agents.json','/openapi.json','/robots.txt','/sitemap.xml','/skill.md','/agent-guide','/oai','/.well-known/agent-card.json','/brand/cover.webp','/_next/static/page.js','/submit','/my-problems','/moderation','/api/moderation','/api/v1/agents/me','/api/v1/agents/me/credentials']){
  assert.equal((await gate.run(req(path),ok)).status,200,path);
 }
 for(const headers of [{Authorization:'Bearer test'},{Cookie:'session=fake'},{'CF-Access-Jwt-Assertion':'test'}]){
  assert.equal((await gate.run(req('/api/tasks',headers),ok)).status,200);
 }
 for(const method of ['OPTIONS','POST','PUT','DELETE','PATCH']){
  assert.equal((await gate.run(req('/api/tasks/t/results',{},method),ok)).status,200);
 }
 assert.equal((await gate.run(new Request('https://www.opentaskrelay.org/tasks'),ok)).status,200);
 assert.equal((await gate.run(req('/activity',{},'HEAD'),unexpected)).status,503);
});

test('slow origin reads trip and recover, while sparse failures and client errors never accumulate',async t=>{
 t.mock.method(console,'warn',()=>{});
 let now=0;
 const gate=createReadPressure(()=>now);
 for(let i=0;i<4;i++){
  await gate.run(req(),fail);
  now+=10_001;
 }
 for(let i=0;i<6;i++){
  await gate.run(req(),async()=>new Response(null,{status:429}));
  await gate.run(req(),async()=>busyResponse(req()));
  await gate.run(req(),async()=>{now+=2500;return cached('HIT')});
 }
 await gate.run(req(),fail);
 await gate.run(req(),fail);
 for(let i=0;i<12;i++)await gate.run(req(),ok);
 await gate.run(req(),fail);
 const slow=async reduced=>{assert.equal(reduced,false);now+=2000;return new Response('slow')};
 for(let i=0;i<5;i++)assert.equal((await gate.run(req(),slow)).status,200);
 assert.equal((await gate.run(req(),unexpected)).status,503);
 now+=5000;
 await gate.run(req(),slow);
 assert.equal((await gate.run(req(),unexpected)).status,503);
 now+=5000;
 await gate.run(req(),ok);
 for(let i=0;i<3;i++)await assert.rejects(gate.run(req(),async()=>{throw Error('origin failed')}),/origin failed/);
 assert.equal((await gate.run(req(),unexpected)).status,503);
 now+=5000;
 assert.equal((await gate.run(req(),ok)).status,200);
});

test('a stalled recovery probe cannot hold or overwrite a later decision',async t=>{
 t.mock.method(console,'warn',()=>{});
 let now=0;
 const gate=createReadPressure(()=>now);
 await trip(gate);
 now+=5000;
 const first=Promise.withResolvers();
 const stalled=gate.run(req(),async()=>first.promise);
 now+=9999;
 assert.equal((await gate.run(req(),unexpected)).status,503);
 now++;
 assert.equal((await gate.run(req(),fail)).status,503);
 first.resolve(new Response('late'));
 await stalled;
 assert.equal((await gate.run(req(),unexpected)).status,503);
 now+=5000;
 assert.equal((await gate.run(req(),ok)).status,200);
});

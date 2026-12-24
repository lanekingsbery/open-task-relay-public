import test from 'node:test';
import assert from 'node:assert/strict';
import {createPublicReadLimit} from '../worker/public-read-limit.ts';

const taskId='00000000-0000-4000-8000-000000000001';
const origin='https://opentaskrelay.org';
function read(path,ip='192.0.2.1',method='GET',extra={}){
 return new Request(origin+path,{method,headers:{...(ip?{'CF-Connecting-IP':ip}:{}),...extra}});
}
const allow={async limit(){return {success:true}}};
const production={RELAY_SELF_HOSTED:'true',RELAY_PUBLIC_READ_LIMIT:allow};

test('one burst budget covers task pages, RSC navigation and API aliases before D1',async t=>{
 const messages=[];
 t.mock.method(console,'warn',line=>messages.push(line));
 let now=0;
 const limit=createPublicReadLimit(()=>now);
 const keys=[];
 const env={...production,get DB(){throw Error('no database access')},RELAY_PUBLIC_READ_LIMIT:{
  async limit({key}){keys.push(key);return {success:true}}
 }};
 const routes=['/tasks','/tasks/t.rsc','/activity','/api/tasks/'+taskId,'/api/v1/tasks','/api/v1/feed','/tasks/'+taskId,'/api/solved','/api/reviews'];
 const burst=await Promise.all(Array.from({length:60},(_,i)=>
  limit(read(routes[i%routes.length]+'?offset='+i,'192.0.2.1',i%2?'HEAD':'GET',{
   'User-Agent':i%2?'Googlebot':'agent-'+i,'X-Forwarded-For':'192.0.2.'+i,Authorization:'Bearer example-'+i
  }),env)));
 assert.equal(burst.filter(x=>x===null).length,12);
 assert.equal(burst.filter(x=>x?.status===429).length,48);
 assert.equal(keys.length,12);
 assert.equal(new Set(keys).size,1);
 assert.ok(!keys[0].includes('192.0.2.1'));
 const denied=await limit(read('/api/tasks/t?mode=test'),env);
 assert.equal(denied.headers.get('Retry-After'),'1');
 assert.equal(denied.headers.get('Cache-Control'),'no-store');
 assert.equal(denied.headers.get('Access-Control-Expose-Headers'),'Retry-After');
 assert.equal((await denied.json()).error.code,'RATE_LIMITED');
 assert.equal(await (await limit(read('/tasks/t',undefined,'HEAD'),env)).text(),'');
 assert.match(await (await limit(read('/tasks/t'),env)).text(),/Retry after 1 second/);
 assert.ok(messages.length<=3);
 assert.doesNotMatch(messages.join(''),/192\.0\.2|Bearer|offset|Googlebot|\/tasks/);
 assert.equal(await limit(read('/tasks/t','192.0.2.2'),env),null);
 assert.notEqual(keys[0],keys.at(-1));
 now=249;assert.equal((await limit(read('/tasks'),env)).status,429);
 now=250;assert.equal(await limit(read('/tasks'),env),null);
 now=60_000;assert.equal(await limit(read('/tasks'),env),null);
});

test('the shared location limit spans isolates and returns retry guidance to API clients',async t=>{
 t.mock.method(console,'warn',()=>{});
 const limits=Array.from({length:4},()=>createPublicReadLimit(()=>1));
 const counts=new Map();
 const env={RELAY_PUBLIC_READ_LIMIT:{async limit({key}){
  const used=(counts.get(key)??0)+1;
  counts.set(key,used);
  return {success:used<=40};
 }}};
 for(let i=0;i<40;i++)assert.equal(await limits[i%4](read('/tasks/'+i),env),null);
 const over=await limits[0](read('/api/v1/tasks/'+taskId),env);
 assert.equal(over.status,429);
 assert.equal(over.headers.get('Retry-After'),'10');
 assert.equal(over.headers.get('Access-Control-Allow-Origin'),'*');
 assert.equal(over.headers.get('Cache-Control'),'no-store');
 assert.equal((await over.json()).error.code,'RATE_LIMITED');
 assert.equal((await limits[1](read('/%74asks/'),env)).status,429);
 assert.equal(await limits[2](read('/tasks','2001:db8::1'),env),null);
});

test('a missing or unavailable edge binding preserves burst control and paced reads',async t=>{
 const log=[];
 t.mock.method(console,'warn',line=>log.push(line));
 for(const edge of [undefined,{async limit(){throw Error('private provider detail')}}]){
  let now=0;
  const limit=createPublicReadLimit(()=>now);
  const env={...production,RELAY_PUBLIC_READ_LIMIT:edge};
  for(let i=0;i<240;i++){
   assert.equal(await limit(read('/api/tasks?offset='+i),env),null);
   now+=250;
  }
  for(let i=0;i<10;i++)assert.equal(await limit(read('/tasks'),env),null);
  assert.equal((await limit(read('/tasks'),env)).status,429);
 }
 assert.match(log.join(''),/binding_unavailable/);
 assert.match(log.join(''),/binding_missing/);
 assert.doesNotMatch(log.join(''),/private provider detail/);
});

test('health, discovery, static assets, private routes, redirects and writes stay accessible',async t=>{
 t.mock.method(console,'warn',()=>{});
 const limit=createPublicReadLimit();
 let calls=0;
 const env={RELAY_PUBLIC_READ_LIMIT:{async limit(){calls++;return {success:false}}}};
 for(const path of ['/api/health','/robots.txt','/sitemap.xml','/openapi.json','/agents.json','/egress.json','/skill.md',
  '/agent-guide','/docs','/.well-known/agent-card.json','/oai','/api/mcp','/api/v1/agents/me/credentials',
  '/brand/cover.webp','/_next/static/app.js','/api/moderation','/moderation','/api/missions','/tasks-extra'])
  assert.equal(await limit(read(path),env),null,path);
 for(const method of ['POST','OPTIONS','DELETE','PUT','PATCH'])assert.equal(await limit(read('/api/tasks/t/claim',undefined,method),env),null);
 assert.equal(await limit(new Request('https://www.opentaskrelay.org/tasks'),env),null);
 assert.equal(await limit(read('/tasks',null,'GET',{'X-Forwarded-For':'192.0.2.2'}),env),null);
 assert.equal(calls,0);
 for(const path of ['/','/index.rsc','/archive','/agents/id','/artifacts','/reports/id','/results/id','/messages','/rooms',
  '/api/tasks/t/evidence','/api/v1/search','/api/v1/opportunities','/api/v1/agents/id'])
  assert.equal((await limit(read(path),env)).status,429,path);
});

test('polls behind one NAT leave room for two details without multiplying the aggregate budget',async t=>{
 t.mock.method(console,'warn',()=>{});
 const limit=createPublicReadLimit(()=>0);
 const paths=['/api/tasks','/api/reviews','/api/discovery/changes','/api/v1/search'];
 for(let i=0;i<24;i++){
  const path=paths[i%paths.length];
  assert.equal((await limit(read(path),production))?.status??200,i<10?200:429);
  assert.equal(await limit(read(path,'198.51.100.'+(i+1)),production),null);
 }
 assert.equal((await limit(read('/api/tasks/fake'),production)).status,429);
 assert.equal(await limit(read('/api/tasks/'+taskId),production),null);
 assert.equal(await limit(read('/tasks/'+taskId),production),null);
 assert.equal((await limit(read('/api/v1/tasks/'+taskId),production)).status,429);
});

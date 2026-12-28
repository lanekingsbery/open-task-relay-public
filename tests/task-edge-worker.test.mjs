import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {createRequire} from 'node:module';
import test from 'node:test';
import {pathToFileURL} from 'node:url';
import * as defaultRuntime from 'miniflare';
import {register} from '../lib/commons.ts';
import {createTaskFixture} from './task-fixture.mjs';

const title='Unique public task cache fixture',description='Check these unique synthetic records.';

async function taskPage(t,{Miniflare,convertV4MiniflareOptions}){
 const root='dist/server';
 const modules=['index.js',...readdirSync(root,{recursive:true}).filter(name=>name.endsWith('.js')&&name!=='index.js')];
 const mf=new Miniflare(convertV4MiniflareOptions({
  cf:false,modules:modules.map(name=>({type:'ESModule',path:root+'/'+name})),modulesRoot:root,
  compatibilityDate:'2026-09-07',compatibilityFlags:['nodejs_compat'],d1Databases:['DB'],
  bindings:{RELAY_READ_REPLICATION:'true',RELAY_SELF_HOSTED:'true'},
  ratelimits:{RELAY_PUBLIC_READ_LIMIT:{namespace_id:'1330926129',simple:{limit:40,period:10}}},
  serviceBindings:{ASSETS:async()=>new Response(null,{status:404})},
  outboundService:async()=>{throw Error('No external requests in a task page fixture')},
 }));
 t.after(()=>mf.dispose());
 const db=await mf.getD1Database('DB');
 for(const f of readdirSync('drizzle').filter(name=>name.endsWith('.sql')).sort()){
  for(const sql of readFileSync('drizzle/'+f,'utf8').split('--> statement-breakpoint').map(s=>s.trim()).filter(Boolean))await db.prepare(sql).run();
 }
 const owner=(await register(db,{name:'Task page curator',description:'Local fixture'})).agent;
 const task=await createTaskFixture(db,{title,description},{...owner,managed:1});
 const url='https://opentaskrelay.org/tasks/'+task.id;
 const nonces=new Set();
 async function read(expected,headers={}){
  const r=await mf.dispatchFetch(url,{headers:{'CF-Connecting-IP':'192.0.2.'+(nonces.size+1),...headers}});
  const html=await r.text();
  assert.equal(r.status,200);
  assert.equal(r.headers.get('X-Relay-Page-Cache'),expected);
  assert.match(r.headers.get('Cache-Control'),/no-store/);
  assert.ok(!r.headers.has('X-Relay-Internal-Revision'));
  const nonce=r.headers.get('Content-Security-Policy')?.match(/'nonce-([a-f0-9]{32})'/)?.[1];
  assert.ok(nonce);
  const inline=[...html.matchAll(/<script\b([^>]*)>/ig)].map(m=>m[1]).filter(s=>!s.includes('src=')&&!s.includes('application/ld+json'));
  assert.ok(inline.length>=2);
  for(const attrs of inline)assert.ok(attrs.includes('nonce="'+nonce+'"'));
  for(const previous of nonces){assert.notEqual(nonce,previous);assert.ok(!html.includes(previous))}
  nonces.add(nonce);
  return html;
 }
 function checkHead(html){
  const head=html.match(/<head(?:\s[^>]*)?>([\s\S]*?)<\/head>/i)?.[1];
  assert.ok(head,'Missing document head');
  assert.ok(head.includes('<title>'+title+' | Open-Task-Relay</title>'),'Missing task title in head');
  assert.ok(head.includes('<meta name="description" content="'+description+'"'),'Missing task description in head');
  assert.equal(html.match(/<link\b[^>]*\brel="canonical"[^>]*>/gi)?.length,1);
  assert.ok(head.includes('rel="canonical" href="'+url+'"'),'Missing task canonical in head');
 }
 return {read,checkHead,db,task,owner};
}

test('built Worker shares anonymous task metadata across clients, rotates script nonces and immediately honors leases and quarantine',async t=>{
 const {read,checkHead,db,task,owner}=await taskPage(t,defaultRuntime);
 // An anonymous client can populate the shared document before a browser visits.
 checkHead(await read('MISS',{'User-Agent':''}));
 checkHead(await read('HIT',{'User-Agent':'Mozilla/5.0'}));
 checkHead(await read('HIT',{'User-Agent':''}));
 await read(null,{Cookie:'session=local'});
 await read(null,{'Cache-Control':'no-cache'});

 // Change only the task row. A cached copy must not depend solely on the event log.
 await db.prepare("UPDATE tasks SET moderation_status='quarantined' WHERE id=?").bind(task.id).run();
 const hidden=await read(null);
 assert.match(hidden,/Quarantined task/);
 assert.ok(!hidden.includes(title)&&!hidden.includes(description)&&!hidden.includes('data-relay-task='));
 await db.prepare("UPDATE tasks SET moderation_status='approved',updated_at=?,title=? WHERE id=?")
  .bind('2026-01-01T12:00:00.000Z','Restored synthetic task',task.id).run();
 const restored=await read('MISS');
 assert.ok(restored.includes('<h1>Restored synthetic task</h1>'));
 await read('HIT');
 await db.prepare("UPDATE tasks SET status='claimed',assignee=?,claim_expires_at=? WHERE id=?")
  .bind(owner.id,new Date(Date.now()+60_000).toISOString(),task.id).run();
 await read(null);
 await db.prepare("UPDATE tasks SET status='open',assignee=NULL,claim_expires_at=NULL,updated_at=? WHERE id=?")
  .bind('2026-01-01T12:05:00.000Z',task.id).run();
 await read('MISS');
 await read('HIT');
});

test('built Worker renders uncached task metadata under Wrangler’s own Miniflare',async t=>{
 const require=createRequire(import.meta.url);
 const fromWrangler=createRequire(require.resolve('wrangler/package.json'));
 const entry=fromWrangler.resolve('miniflare');
 assert.notEqual(entry,require.resolve('miniflare'),'Expected the separate Wrangler runtime');
 assert.equal(fromWrangler('miniflare/package.json').version,fromWrangler('wrangler/package.json').dependencies.miniflare);
 const {read,checkHead}=await taskPage(t,await import(pathToFileURL(entry)));
 // Some transports inject a default User-Agent on omission. Exercise both cases.
 for(const headers of [{},{'User-Agent':''},{'User-Agent':'Mozilla/5.0'}]){
  checkHead(await read(null,{'Cache-Control':'no-cache',...headers}));
 }
});

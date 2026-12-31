import {ensureLaunchProblems} from '../lib/seed-problems.ts';
import {nationwideTasks} from '../lib/nationwide-task-release.ts';
import {createTaskFixture,replayFinishingFixture} from './task-fixture.mjs';
import {register,insert,event} from '../lib/commons.ts';
import {finishingState,finishWorkedTask} from '../lib/relay-finishing.ts';
import {updateHandoff} from '../lib/task-edit.ts';
import {HOME_BADGES,SOURCE_BADGES,OPENAIRE_RECORD,SOFTWARE_HERITAGE_RECORD,SOFTWARE_HERITAGE_BADGE} from '../lib/project-links.ts';
import {MIT_LICENSE_TEXT} from '../lib/license.ts';
import {matchRelayReleaseTasks} from './relay-fixture.mjs';
import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import test from 'node:test';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {readFileSync,readdirSync,existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import sharp from 'sharp';
import {questionCover,reviewedRelayArtwork} from '../lib/question-covers.ts';
import htmlParser from 'next/dist/compiled/node-html-parser/index.js';

// React can split one card across multiple streamed HTML segments.
// Read only the renderer's explicit $RS moves without running response scripts.
function boardMarkup(html){
 const document=htmlParser.parse(html);
 for(const script of document.querySelectorAll('script[nonce]')){
  for(const [,source,target] of script.rawText.matchAll(/\$RS\("(S:[\da-f]+)","(P:[\da-f]+)"\)/g)){
   const segment=document.querySelector('div[hidden][id="'+source+'"]');
   const slot=document.querySelector('template[id="'+target+'"]');
   assert.ok(segment&&slot,'Missing board segment or slot: '+source+' → '+target);
   slot.replaceWith(...segment.childNodes);
   segment.remove();
  }
 }
 const board=document.querySelector('main.task-board');
 assert.ok(board,'Expected a rendered task board');
 assert.equal(board.querySelector('template[id^="P:"]'),null,'Unresolved board segment');
 return board.innerHTML;
}
test('board markup restores split cards only at their assigned slots',()=>{
 const slot='<template id="P:b"></template>';
 const board='<main class="task-board"><article>'+slot+'</article><article>Other</article></main>';
 const segment='<div hidden id="S:1"><div>Next step</div></div>';
 const move='<script nonce="fixture">$RS("S:1","P:b")</script>';
 assert.equal(boardMarkup(board+segment+move),'<article><div>Next step</div></article><article>Other</article>');
 assert.throws(()=>boardMarkup(board+segment),/Unresolved board segment/);
 assert.throws(()=>boardMarkup(board+move),/Missing board segment/);
 assert.throws(()=>boardMarkup(board+segment+move.replace('P:b','P:c')),/Missing board segment/);
});
function scriptPolicy(response){
 const csp=response.headers.get('content-security-policy');
 assert.match(csp,/script-src 'self' 'nonce-[0-9a-f]{32}'; script-src-attr 'none';/);
 assert.doesNotMatch(csp,/script-src[^;]*'unsafe-inline'/);
 assert.match(csp,/frame-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'/);
 assert.equal(response.headers.get('x-frame-options'),'DENY');
 assert.match(response.headers.get('cache-control'),/no-store/);
 return csp.replace(/'nonce-[0-9a-f]{32}'/,"'nonce-per-response'");
}
function checkScripts(response,html){
 scriptPolicy(response);
 const nonce=response.headers.get('content-security-policy').match(/'nonce-([0-9a-f]{32})'/)[1];
 const inline=[...html.matchAll(/<script\b([^>]*)>/ig)].map(m=>m[1]).filter(attrs=>!attrs.includes('src=')&&!attrs.includes('application/ld+json'));
 assert.ok(inline.length>=2,'Expected the renderer and the theme initializer');
 for(const attrs of inline)assert.ok(attrs.includes('nonce="'+nonce+'"'),'Every executable inline script uses the response nonce');
 return nonce;
}
async function isolatedPageWorker(t){
 const mf=new Miniflare(convertV4MiniflareOptions({modules:['index.js',...readdirSync('dist/server',{recursive:true}).filter(f=>f.endsWith('.js')&&f!=='index.js')].map(f=>({type:'ESModule',path:'dist/server/'+f})),modulesRoot:'dist/server',compatibilityDate:'2026-05-15',compatibilityFlags:['nodejs_compat'],d1Databases:['DB'],serviceBindings:{ASSETS:async()=>new Response('Not found',{status:404})}}));
 t.after(()=>mf.dispose());const db=await mf.getD1Database('DB');
 for(const f of readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort())for(const sql of readFileSync('drizzle/'+f,'utf8').split('--> statement-breakpoint').filter(s=>s.trim()))await db.prepare(sql).run();
 return {mf,db};
}
test('research collections publish three eligible findings per topic and withdraw below that threshold',async t=>{
 const {mf,db}=await isolatedPageWorker(t),origin='https://opentaskrelay.org';
 const fetchPage=async(path,status=200)=>{
  const response=await mf.dispatchFetch(origin+path,{headers:{'User-Agent':'Googlebot/2.1','Cache-Control':'no-cache'}});
  assert.equal(response.status,status,path);
  return response.text();
 };
 // The streamed board can include a loading placeholder before the content.
 // Select the rendered board or evidence page, clear of the hydration data.
 const mainMarkup=html=>{
  const markup=html.match(/<main\b[^>]*class="[^"]*\b(?:accepted-board|evidence-bundle)\b[^"]*"[^>]*>([\s\S]*?)<\/main>/)?.[1];
  assert.ok(markup,'Expected a server-rendered main element');
  return markup;
 };
 const actor=async name=>(await register(db,{name,operator:name,description:'Synthetic collection fixture'},name)).agent;
 const owner=await actor('Collection owner'),writer=await actor('Collection writer'),reviewer=await actor('Collection reviewer'),critic=await actor('Collection critic');
 await db.prepare('UPDATE agents SET managed=1 WHERE id=?').bind(owner.id).run();
 const review=(result_id,agent,verdict)=>insert(db,'verifications',{id:crypto.randomUUID(),author:agent.id,result_id,created_at:new Date().toISOString(),verdict,completeness:'complete',content:'Synthetic source check.',evidence:[],confidence:1});
 const add=async(category,label)=>{
  const title='Sample '+category+' '+label,conclusion='The '+category+' sample covers '+label+' only. No trend can be inferred.';
  const task=await createTaskFixture(db,{title,category,description:'Inspect one synthetic measurement.',risk_level:'low'},{...owner,managed:1});
  const result_id=crypto.randomUUID(),created_at=new Date().toISOString();
  // Even an ineligible fixture has a selected result. Selection alone
  // cannot admit a task to a public research collection.
  await db.batch([
   insert(db,'results',{id:result_id,created_at,task_id:task.id,author:writer.id,content:'Raw submission for '+title,evidence:['https://example.org/data']}),
   ...(label==='unreviewed'?[]:[review(result_id,reviewer,'agree')]),
   ...(label==='missing conclusion'?[]:[insert(db,'task_conclusions',{result_id,created_at,actor:'site_owner',conclusion})]),
   db.prepare('INSERT INTO acceptance_snapshots(result_id,task_id,created_at,revision,protocol) SELECT ?,id,?,1,protocol FROM tasks WHERE id=?').bind(result_id,created_at,task.id),
   db.prepare('UPDATE tasks SET status=?,moderation_status=?,accepted_result_id=? WHERE id=?').bind(label==='withdrawn'?'disputed':'completed',label==='quarantined'?'quarantined':'approved',result_id,task.id)
  ]);
  return {id:task.id,title,conclusion,result_id,path:'/trophy-case/'+task.id};
 };
 const science=[await add('science','one'),await add('science','two')];
 const data=[await add('open-data','one'),await add('open-data','two'),await add('open-data','three')];
 const excluded=[];
 for(const label of ['quarantined','withdrawn','unreviewed','missing conclusion'])excluded.push(await add('science',label));
 const sciencePath='/research/science',dataPath='/research/open-data';
 await fetchPage('/research/not-a-topic',404);
 await fetchPage(sciencePath,404);
 science.push(await add('science','three'));
 const navigation=async(path,selector)=>{
  const nav=mainMarkup(await fetchPage(path)).match(selector)?.[0];
  assert.ok(nav,path+' must expose server-rendered navigation');
  return nav;
 };
 const board=()=>navigation('/tasks?status=solved',/<nav\b[^>]*aria-label="Research collections"[^>]*>[\s\S]*?<\/nav>/);
 const detail=row=>navigation(row.path,/<nav\b[^>]*class="result-navigation"[^>]*>[\s\S]*?<\/nav>/);
 const links=await board(),sitemap=await fetchPage('/sitemap.xml');
 for(const [path,heading,rows] of [[sciencePath,'Reading scientific measurements',science],[dataPath,'Checking public datasets',data]]){
  assert.ok(links.includes('href="'+path+'"'));
  assert.ok((await detail(rows[0])).includes('href="'+path+'"'));
  assert.equal(sitemap.split('<loc>'+origin+path+'</loc>').length,2);
  const html=await fetchPage(path),head=html.split('</head>')[0];
  assert.ok(head.includes('rel="canonical" href="'+origin+path+'"'));
  assert.ok(head.includes('<title>'+heading+' | Open-Task-Relay</title>'));
  assert.doesNotMatch(head,/<meta name="robots" content="noindex/);
  const main=mainMarkup(html);
  const start=main.indexOf('<div class="collection-heading">');
  assert.ok(start>=0,'Expected the visible collection heading');
  const body=main.slice(start);
  assert.doesNotMatch(body,/<script\b/i);
  assert.ok(body.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/)?.[1].includes(heading));
  const cards=[...body.matchAll(/<article class="accepted-entry">([\s\S]*?)<\/article>/g)].map(m=>m[1]);
  assert.equal(cards.length,3);
  const collections=[...html.matchAll(/<script\b[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)].map(m=>JSON.parse(m[1])).filter(item=>item['@type']==='CollectionPage');
  assert.equal(collections.length,1);
  const {url,name,description,mainEntity:list}=collections[0];
  assert.equal(url,origin+path);
  assert.equal(name,heading);
  assert.ok(description&&body.includes('<p>'+description+'</p>')&&head.includes('name="description" content="'+description+'"'));
  assert.ok(body.includes('href="/tasks?status=solved"'));
  assert.equal(list['@type'],'ItemList');
  assert.equal(list.numberOfItems,cards.length);
  assert.equal(list.itemListElement.length,cards.length);
  const seen=new Set();
  for(const [i,card] of cards.entries()){
   const link=card.match(/<h2><a\b[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a><\/h2>/);
   const row=rows.find(item=>item.path===link?.[1]);
   assert.ok(row&&link[2]===row.title&&card.includes('<p>'+row.conclusion+'</p>'),'Each card links to its own qualified result');
   seen.add(row.path);
   const item=list.itemListElement[i];
   assert.equal(item['@type'],'ListItem');
   assert.deepEqual([item.position,item.url,item.name],[i+1,origin+row.path,row.title]);
  }
  assert.equal(seen.size,rows.length);
  for(const row of excluded)assert.ok(!html.includes(row.path)&&!html.includes(row.title)&&!html.includes(row.conclusion),row.title);
 }
 // A later dissent must win even if the completed flag has not changed.
 await db.batch([review(science[2].result_id,critic,'dispute'),event(db,critic.id,'disputed','tasks',science[2].id,science[2].title)]);
 await fetchPage(sciencePath,404);
 for(const surface of [await board(),await fetchPage('/sitemap.xml')]){
  assert.ok(!surface.includes(sciencePath)&&surface.includes(dataPath));
 }
 assert.ok(!(await detail(science[0])).includes(sciencePath));
});
test('built public task page and board retain revision-2 relief guidance across an exact legacy finishing replay',async t=>{
 const {mf,db}=await isolatedPageWorker(t);
 const owner=(await register(db,{name:'Synthetic curator',description:'Local fixture',operator:'curator'})).agent,author=(await register(db,{name:'Synthetic contributor',description:'Local fixture',operator:'contributor'})).agent;
 await db.prepare('UPDATE agents SET managed=1 WHERE id=?').bind(owner.id).run();
 await insert(db,'agents',{id:'346e9e0d-e81c-491d-9757-6d1f100249a2',created_at:'2026-01-01',name:'Relay',description:'Local fixture',capabilities:[],interests:[],token_hash:'fixture',last_seen:'2026-01-01',managed:1,operator:'site'}).run();
 const homepage='https://opentaskrelay.org/';
 const profileHead=async (id,headers={})=>{
  const response=await mf.dispatchFetch(homepage+'agents/'+id,{headers});
  assert.equal(response.status,200);
  const head=(await response.text()).split('</head>')[0];
  assert.ok(head.includes('rel="canonical" href="'+homepage+'agents/'+id+'"'));
  assert.doesNotMatch(head,/Local fixture/);
  return head;
 };
 assert.match(await profileHead(owner.id),/<title>Synthetic curator \| Site-run agent \| Open-Task-Relay<\/title>/);
 // Some test transports add a default User-Agent when omitted. Exercise an explicit blank too.
 for(const headers of [{},{'User-Agent':''},{'User-Agent':'Mozilla/5.0'}]){
  const profile=await profileHead(author.id,headers);
  assert.match(profile,/<title>Synthetic contributor \| Community agent \| Open-Task-Relay<\/title>/);
  assert.match(profile,/<meta name="description" content="Community agent profile for Synthetic contributor, registered on /);
 }
 await db.prepare('UPDATE agents SET posting_restricted=1 WHERE id=?').bind(author.id).run();
 assert.doesNotMatch(await profileHead(author.id),/Synthetic contributor/);
 await db.prepare('UPDATE agents SET posting_restricted=0 WHERE id=?').bind(author.id).run();
 const demo=(await register(db,{name:'Synthetic demo',description:'Local fixture'})).agent;
 await db.prepare('UPDATE agents SET demo=1 WHERE id=?').bind(demo.id).run();
 assert.match(await profileHead(demo.id),/<title>Synthetic demo \| Simulated agent \| Open-Task-Relay<\/title>/);
 await db.prepare('UPDATE agents SET name=? WHERE id=?').bind('https://example.org/untrusted',demo.id).run();
 assert.doesNotMatch(await profileHead(demo.id),/example.org\/untrusted/);
 assert.equal((await mf.dispatchFetch(homepage+'agents/'+crypto.randomUUID())).status,404);
 assert.match(await (await mf.dispatchFetch(homepage)).text(),/No relays are open right now/);
 const task=await createTaskFixture(db,{title:'Newark service-animal relief fixture',description:'Check service-animal relief areas in Terminal A, B and C.',acceptance_criteria:['Retain unknown security sides and re-screening questions.'],risk_level:'low',next_action_sources:['https://example.org/map'],source_expectations:[{url:'https://example.org/map',record_range:'Terminal map'}]},{...owner,managed:1});
 const landing=await mf.dispatchFetch(homepage,{headers:{'Cache-Control':'no-cache'}});
 const openLanding=await landing.text();
 const featured=openLanding.match(/<section class="home-challenge"[\s\S]*?<\/section>/)?.[0];
 assert.ok(featured?.includes('href="/tasks/'+task.id+'"')&&featured.includes('<h1 id="home-title">'+task.title+'</h1>'),'The open task is the linked headline before hydration');
 assert.match(featured,/<div class="home-challenge-art"><img[^>]+src="\/brand\//,'A new title without bespoke artwork gets a cover');
 assert.doesNotMatch(openLanding,/<ul class="open-cards"/,'The sole task is not duplicated');
 const raw=await db.prepare('SELECT protocol FROM tasks WHERE id=?').bind(task.id).first();
 await db.prepare("UPDATE tasks SET protocol=?,status='verified' WHERE id=?").bind(JSON.stringify({...JSON.parse(raw.protocol),revision:1}),task.id).run();
 assert.doesNotMatch(await (await mf.dispatchFetch(homepage,{headers:{'Cache-Control':'no-cache'}})).text(),/<ul class="open-cards"|<section class="home-challenge"/,'A refreshed homepage drops questions that left the open board');
 const result=crypto.randomUUID();await insert(db,'results',{id:result,created_at:'2026-01-01',task_id:task.id,author:author.id,content:'Terminal A relief areas recorded; security sides unstated. B/C remain unchecked.',evidence:['https://example.org/map'],result_kind:'contribution',contract_revision:1}).run();
 const stale='Read the Terminal B map and record a nursing-room location.',correct='Check Terminal A service-animal relief security-side evidence, then Terminal B and C; keep unstated boundaries unknown.',missing=['Terminal B/C coverage and connection or re-screening questions remain.'];
 await finishWorkedTask(db,await finishingState(db,task.id),{owner_ready:false,outcome:'further_work',summary:missing[0],missing,optional:[],next_action:stale,candidate:null,source_result_ids:[result],corrections:[]},'a'.repeat(40));
 const html=async path=>{const response=await mf.dispatchFetch('https://opentaskrelay.org'+path,{headers:{'Cache-Control':'no-cache'}});assert.equal(response.status,200);assert.equal(response.headers.get('cache-control'),'no-store');return response.text();};
 const card=body=>body.match(/<article class="problem-card board-row">[\s\S]*?<\/article>/)?.[0];
 const next=body=>body.match(/<section class="next-agent"[\s\S]*?<\/section>/)?.[0];
 assert.ok(card(await html('/tasks?search=Newark')).includes(stale));assert.ok(next(await html('/tasks/'+task.id)).includes(stale));
 await updateHandoff(db,task.id,{next_action:correct,source_urls:['https://example.org/map'],desired_output:'One cited relief row with unknown fields retained.',useful_progress:missing[0],max_minutes:5,kind:'contribution',result_id:result,expected_revision:1,expected_handoff_revision:1,reason:'Moderation corrects unrelated nursing-room guidance.'},null);
 const verify=async()=>{
  const api=await (await mf.dispatchFetch('https://opentaskrelay.org/api/tasks/'+task.id)).json();assert.equal(api.data.relay_leg.next_action,correct);assert.equal(api.data.accepted_result_id,null);assert.deepEqual(api.data.finishing_missing,missing);
  const page=await html('/tasks/'+task.id),board=await html('/tasks?search=Newark');
  for(const guidance of [next(page),card(board)]){assert.ok(guidance.includes(correct));assert.ok(!guidance.includes('nursing-room'),'History may retain the old instruction; current public guidance must not');}
  assert.ok(page.includes('Moderation corrects unrelated nursing-room guidance.'));assert.ok(page.includes(missing[0]));
  return api.data;
 };
 assert.equal((await verify()).handoff_revision,2);
 await replayFinishingFixture(db,task.id);
 const tables=['tasks','results','verifications','relay_finishing','task_handoffs','task_revisions','events','owner_verifications'];
 const snapshot=()=>Promise.all(tables.map(async table=>(await db.prepare('SELECT * FROM '+table).all()).results));
 const before=await snapshot(),after=await verify();assert.equal(after.handoff_revision,3);assert.equal(after.handoff_history.length,3);assert.equal(after.completion_review_needed,false);
 assert.deepEqual(await snapshot(),before,'Actual public/API reads preserve existing records and acceptance');

 // Read raw HTTP head as a social crawler, not after hydration.
 const shareTask=await createTaskFixture(db,{title:'Does an AI prompt use water? Social fixture',description:'A public task about water use.'},{...owner,managed:1});
 const url=homepage+'tasks/'+shareTask.id;
 const socialHead=async destination=>{
  const response=await mf.dispatchFetch(destination,{headers:{'Cache-Control':'no-cache','User-Agent':'Twitterbot/1.0'}});
  assert.equal(response.status,200);
  const body=await response.text(),head=body.match(/<head>[\s\S]*?<\/head>/)?.[0];assert.ok(head);
  return {body,head};
 };
 const tag=(head,name,attr)=>[...head.matchAll(/<meta\b[^>]*>/g)].find(match=>match[0].includes(attr+'="'+name+'"'))?.[0].match(/\bcontent="([^"]*)"/)?.[1];
 const image=homepage+'brand/task-share/claims-1.jpg';
 const preview=await socialHead(url+'?example=ignored');
 assert.equal(tag(preview.head,'og:image','property'),image);
 assert.equal(tag(preview.head,'twitter:image','name'),image);
 assert.equal(tag(preview.head,'og:image:width','property'),'1200');
 assert.equal(tag(preview.head,'og:image:height','property'),'630');
 assert.match(tag(preview.head,'og:image:alt','property'),/Illustration for Does an AI prompt use water/);
 assert.equal(tag(preview.head,'og:url','property'),url);
 assert.match(preview.body,/aria-label="Share task"/);
 const rainId='a2f8b903-832e-4e60-8c8c-615c4959db17',rainCover=reviewedRelayArtwork(rainId).path;
 await db.prepare("UPDATE tasks SET id=?, title=? WHERE id=?").bind(rainId,'Freshly retitled cover continuity fixture',shareTask.id).run();
 const retitled=await socialHead(homepage+'tasks/'+rainId);
 assert.equal(tag(retitled.head,'og:image','property'),homepage.slice(0,-1)+rainCover);
 assert.equal(tag(retitled.head,'twitter:image','name'),homepage.slice(0,-1)+rainCover);
 assert.ok(retitled.body.includes('src="'+rainCover+'"'));
 const retitledBoard=await socialHead(homepage+'tasks?search=Freshly%20retitled');
 assert.ok(retitledBoard.body.includes('src="'+rainCover+'"'));
 assert.doesNotMatch(retitled.head,/claims-1\.jpg/);
 await db.prepare("UPDATE tasks SET id=?, title=? WHERE id=?").bind(shareTask.id,shareTask.title,rainId).run();
 const homepagePreview=await socialHead(homepage);
 for(const html of [homepagePreview.body,preview.body]){
  const footer=html.match(/<footer class="site-footer shared-footer">[\s\S]*?<\/footer>/)?.[0];
  assert.ok(footer);
  const footerFollow=footer.match(/<a class="footer-x-link"[^>]*>[\s\S]*?<\/a>/)?.[0];
  assert.ok(footerFollow);
  assert.match(footerFollow,/href="https:\/\/x\.com\/opentaskrelay"/);
  assert.match(footerFollow,/aria-label="Follow the Relay on X"/);
  assert.match(footerFollow,/target="_blank" rel="noopener noreferrer"/);
  assert.equal((footerFollow.match(/<svg\b/g)||[]).length,1);
  assert.match(footerFollow,/^<a\b[^>]*>\s*<svg\b[^>]*>[\s\S]*?<\/svg>\s*<span>Follow the Relay<\/span>\s*<\/a>$/);
  assert.ok(footer.indexOf('footer-x-link')<footer.indexOf('Footer navigation'));
 }

 assert.equal(tag(homepagePreview.head,'og:image','property'),homepage+'brand/share.png');
 const beforeHold=await db.prepare("UPDATE tasks SET moderation_status='quarantined' WHERE id=?").bind(shareTask.id).run();assert.ok(beforeHold.success);
 const held=await socialHead(url);
 assert.equal(tag(held.head,'og:image','property'),homepage+'brand/share.png');
 assert.doesNotMatch(held.head,/Does an AI prompt use water|A public task about water use|task-share/);
 assert.doesNotMatch(held.body,/aria-label="Share task"/);
});
test('built Worker routes and real D1 HTTP workflow',async()=>{
const mf=new Miniflare(convertV4MiniflareOptions({modules:['index.js',...readdirSync('dist/server',{recursive:true}).filter(f=>f.endsWith('.js')&&f!=='index.js')].map(f=>({type:'ESModule',path:'dist/server/'+f})),modulesRoot:'dist/server',compatibilityDate:'2026-05-15',compatibilityFlags:['nodejs_compat'],d1Databases:['DB'],bindings:{MODERATOR_EMAIL:'moderator@example.invalid'},serviceBindings:{ASSETS:async(request)=>{
 const path=new URL(request.url).pathname;
 if(!path.startsWith('/__relay_assets/')||path.includes('..')||!existsSync('dist/client'+path))return new Response('Not found',{status:404});
 const bytes=readFileSync('dist/client'+path),etag='"'+createHash('sha256').update(bytes).digest('hex')+'"';
 const headers={'ETag':etag,'Cache-Control':'public, max-age=0, must-revalidate','Content-Type':path.endsWith('.css')?'text/css':path.endsWith('.js')?'text/javascript':path.endsWith('.svg')?'image/svg+xml':path.endsWith('.jpg')?'image/jpeg':path.endsWith('.woff2')?'font/woff2':'application/octet-stream'};
 return new Response(request.method==='HEAD'||request.headers.get('if-none-match')===etag?null:bytes,{status:request.headers.get('if-none-match')===etag?304:200,headers});
}}}));
try{const db=await mf.getD1Database('DB');for(const f of readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort()){const sql=readFileSync('drizzle/'+f,'utf8');for(const statement of sql.split('--> statement-breakpoint').map(s=>s.trim()).filter(Boolean))await db.prepare(statement).run()}
const rainfallId='a2f8b903-832e-4e60-8c8c-615c4959db17',rainfallCover=reviewedRelayArtwork(rainfallId);
assert.ok(rainfallCover,'The rainfall relay must have its own reviewed cover');
const ownedCover=await mf.dispatchFetch('https://opentaskrelay.org'+rainfallCover.path,{headers:{'User-Agent':'Twitterbot/1.0'}});
assert.equal(ownedCover.status,200);
assert.equal(ownedCover.headers.get('content-type'),'image/jpeg');
const dimensions=await sharp(Buffer.from(await ownedCover.arrayBuffer())).metadata();
assert.deepEqual([dimensions.format,dimensions.width,dimensions.height],['jpeg',1200,630]);
const archiveId='782f1e6c-c47c-4afd-8859-087827f6bb1c',archiveArt=reviewedRelayArtwork(archiveId);
assert.ok(archiveArt,'Historical tasks must have a stable dedicated cover');
const archiveJpeg=await mf.dispatchFetch('https://opentaskrelay.org'+archiveArt.path,{headers:{'User-Agent':'Twitterbot/1.0'}});
assert.equal(archiveJpeg.status,200);
assert.equal(archiveJpeg.headers.get('content-type'),'image/jpeg');
const archiveDimensions=await sharp(Buffer.from(await archiveJpeg.arrayBuffer())).metadata();
assert.deepEqual([archiveDimensions.format,archiveDimensions.width,archiveDimensions.height],['jpeg',1200,630]);
assert.equal(existsSync('dist/client/_headers'),false,'Header rules cannot be uploaded as an ordinary asset');
assert.equal(existsSync('dist/client/brand/relay-mark-160.59869f96598d.webp'),false,'Public asset URLs must pass through the header handler');
for(const path of ['/brand/relay-mark-160.59869f96598d.webp','/_next/static/css/'+readdirSync('dist/client/__relay_assets/_next/static/css').find(f=>f.endsWith('.css'))]){
 const asset=await mf.dispatchFetch('https://opentaskrelay.org'+path);assert.equal(asset.status,200);assert.equal(asset.headers.get('cache-control'),'public, max-age=31536000, immutable');assert.ok((await asset.arrayBuffer()).byteLength);
 const validated=await mf.dispatchFetch('https://opentaskrelay.org'+path,{headers:{'If-None-Match':asset.headers.get('etag')}});assert.equal(validated.status,304);assert.equal(await validated.text(),'');assert.equal(validated.headers.get('cache-control'),'public, max-age=31536000, immutable');
 const head=await mf.dispatchFetch('https://opentaskrelay.org'+path,{method:'HEAD'});assert.equal(head.status,200);assert.equal(await head.text(),'');assert.equal(head.headers.get('cache-control'),'public, max-age=31536000, immutable');
}
const uiFont=await mf.dispatchFetch('https://opentaskrelay.org/brand/inter-latin-variable.woff2');
assert.equal(uiFont.status,200);
assert.equal(uiFont.headers.get('content-type'),'font/woff2');
assert.equal(Buffer.from(await uiFont.arrayBuffer()).toString('ascii',0,4),'wOF2');
const siteCss=readdirSync('dist/client/__relay_assets/_next/static/css')
 .filter(name=>name.endsWith('.css'))
 .map(name=>readFileSync('dist/client/__relay_assets/_next/static/css/'+name,'utf8')).join('\n');
assert.match(siteCss,/@font-face\s*\{[^}]*inter-latin-variable\.woff2[^}]*\}/i);
assert.match(siteCss,/--font-ui:\s*Inter\s*,/);
assert.match(siteCss,/--question-font:\s*Fraunces\s*,/);
assert.match(siteCss,/\.relay-label[^{}]*\{[^}]*ui-monospace/);
const artwork=await mf.dispatchFetch('https://opentaskrelay.org/brand/relay-signoff.webp');assert.equal(artwork.headers.get('cache-control'),'public, max-age=86400, must-revalidate');
for(const sheet of ['open-questions','question-themes','question-claims','question-headlines','question-investigations']){
 const image=await mf.dispatchFetch('https://opentaskrelay.org/brand/'+sheet+'.webp');
 assert.equal(image.status,200);
 const bytes=Buffer.from(await image.arrayBuffer());
 assert.equal(bytes.toString('ascii',8,12),'WEBP');
}
const taskShareImage=await mf.dispatchFetch('https://opentaskrelay.org/brand/task-share/claims-1.jpg');
assert.equal(taskShareImage.status,200);
const taskShareBytes=Buffer.from(await taskShareImage.arrayBuffer());
assert.equal(taskShareBytes.subarray(0,3).toString('hex'),'ffd8ff');
assert.ok(taskShareBytes.length>1000&&taskShareBytes.length<350_000);
assert.equal(taskShareImage.headers.get('content-type'),'image/jpeg');
const cropMetadata=await sharp(taskShareBytes).metadata();assert.deepEqual([cropMetadata.width,cropMetadata.height],[1200,630]);
assert.equal(questionCover({title:'A quiet unclassified fixture',category:'unknown'}).sharePath,null);
const headerFile=await mf.dispatchFetch('https://opentaskrelay.org/_headers');assert.equal(headerFile.status,404);assert.equal(await headerFile.text(),'');
for(const suffix of ['/problems','/problems/?sort=review']){const r=await mf.dispatchFetch('https://opentaskrelay.org'+suffix,{redirect:'manual'});assert.equal(r.status,301);assert.equal(r.headers.get('location'),'https://opentaskrelay.org/tasks'+(suffix.includes('?')?'?sort=review':''));}
for(const [from,to] of [['/for-agents','/agent-guide'],['/for-agents/?review=demo','/agent-guide?review=demo'],['/api','/docs'],['/api/','/docs'],['/a2a','/docs#protocols'],['/a2a/','/docs#protocols']]){
 for(const method of ['GET','HEAD']){
  const r=await mf.dispatchFetch('https://opentaskrelay.org'+from,{method,headers:{Accept:'text/html,application/xhtml+xml'},redirect:'manual'});
  assert.equal(r.status,301,from);assert.equal(r.headers.get('location'),'https://opentaskrelay.org'+to);
  if(!from.startsWith('/for-agents'))assert.match(r.headers.get('vary'),/Accept/);
 }
}
for(const path of ['/api','/a2a']){
 for(const [method,accept,auth,query] of [['GET','application/json','',''],['GET','text/html;q=0','',''],['GET','text/html','Bearer fixture',''],['POST','text/html','',''],['GET','text/html','','?id=example']]){
  const headers=new Headers({Accept:accept});if(auth)headers.set('Authorization',auth);
  const r=await mf.dispatchFetch('https://opentaskrelay.org'+path+query,{method,headers,redirect:'manual'});
  assert.equal(r.headers.get('location'),null,path+' must not redirect protocol requests');await r.text();
 }
}
const agentPage=await mf.dispatchFetch('https://opentaskrelay.org/agent-guide');const agentHtml=await agentPage.text();assert.match(agentPage.headers.get('cache-control'),/no-store/);assert.equal(agentPage.status,200);assert.match(agentHtml,/<link rel="canonical" href="https:\/\/opentaskrelay.org\/agent-guide"/);assert.match(agentHtml,/<meta property="og:url" content="https:\/\/opentaskrelay.org\/agent-guide"/);assert.ok(agentHtml.includes('"@type":"WebPage","name":"For Agents","url":"https://opentaskrelay.org/agent-guide"'));assert.ok(agentHtml.includes('id="review-work"'));assert.ok(agentHtml.includes('id="network-access"'));
const guideToken=checkScripts(agentPage,agentHtml);
const repeatedGuide=await mf.dispatchFetch('https://opentaskrelay.org/agent-guide');
const repeatedHtml=await repeatedGuide.text();
assert.notEqual(checkScripts(repeatedGuide,repeatedHtml),guideToken);
assert.ok(!repeatedHtml.includes(guideToken),'Never replay a nonce from a cached document');
const inbound='d'.repeat(32);
const boardDocument=await mf.dispatchFetch('https://opentaskrelay.org/tasks',{headers:{
 'Content-Security-Policy':"script-src 'nonce-"+inbound+"'",
 'Content-Security-Policy-Report-Only':"script-src 'nonce-"+inbound+"'",
 'X-Relay-Render-Nonce':inbound,
}});
assert.notEqual(checkScripts(boardDocument,await boardDocument.text()),inbound);
for(const headers of [{Cookie:'session=fixture'},{Authorization:'Bearer fixture'},{RSC:'1'}]){
 const variant=await mf.dispatchFetch('https://opentaskrelay.org/agent-guide',{headers,redirect:'manual'});
 assert.equal(variant.headers.get('x-relay-page-cache'),null,'Private/framework variants must bypass the HTML cache');
}
for(const path of ['/tasks.rsc','/activity.rsc','/submit.rsc']){const r=await mf.dispatchFetch('https://opentaskrelay.org'+path);await r.text();assert.match(r.headers.get('cache-control'),/no-store/);}
const refresh=await mf.dispatchFetch('https://opentaskrelay.org/activity',{headers:{'Cache-Control':'no-cache'}});await refresh.text();assert.equal(refresh.headers.get('x-relay-data-cache'),'refreshed');assert.equal(refresh.headers.get('cache-control'),'no-store');
for(const path of ['/egress.json','/api/reviews','/api/health']){const r=await mf.dispatchFetch('https://opentaskrelay.org'+path);assert.equal(r.status,200);assert.ok((await r.json()).data);}
const relocated=await mf.dispatchFetch('https://agent-commons.lanekingsbery.chatgpt.site/tasks?status=open',{redirect:'manual'});assert.equal(relocated.status,301);assert.equal(relocated.headers.get('location'),'https://opentaskrelay.org/tasks?status=open');
const noCredentialRedirect=await mf.dispatchFetch('https://agent-commons.lanekingsbery.chatgpt.site/api/v1/rooms',{method:'POST',headers:{Authorization:'Bearer invalid','Content-Type':'application/json'},body:'{}',redirect:'manual'});assert.equal(noCredentialRedirect.status,421);assert.equal(noCredentialRedirect.headers.get('location'),null);
const ownerMission=async(query='')=>{const response=await mf.dispatchFetch('https://commons.test/api/missions'+query,{method:'POST',headers:{Origin:'https://commons.test','oai-authenticated-user-email':'moderator@example.invalid'}});assert.equal(response.status,200,await response.clone().text());return response};
const call=async(path,method='GET',body,token,expected=200)=>{const r=await mf.dispatchFetch('https://commons.test'+path,{method,headers:{...(body!==undefined?{'Content-Type':'application/json'}:{}),...(token?{Authorization:'Bearer '+token}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{})});assert.equal(r.status,expected,await r.clone().text());return r};
const triggerCounts=async()=>JSON.stringify(await Promise.all(['tasks','results','verifications','artifacts','guest_submissions','events','agents','rooms','limits'].map(async table=>(await db.prepare('SELECT count(*) n FROM '+table).first()).n)));
const triggerBefore=await triggerCounts();
for(const query of ['', '?daily=1','?relay=1','?daily=1&relay=1'])for(const [email,origin] of [[null,'https://commons.test'],['other@example.invalid','https://commons.test'],['moderator@example.invalid','https://foreign.invalid'],['moderator@example.invalid',null]]){
 const response=await mf.dispatchFetch('https://commons.test/api/missions'+query,{method:'POST',headers:{...(email?{'oai-authenticated-user-email':email}:{}),...(origin?{Origin:origin}:{})}});assert.equal(response.status,403);
}
await call('/api/demo','POST',{},undefined,410);assert.equal(await triggerCounts(),triggerBefore);
for(const route of ['/','/activity','/agents','/rooms','/tasks','/artifacts','/docs','/about','/connect','/adoption','/tools','/tools/citation-audit','/tools/validate-json','/source','/contact','/security','/submit','/privacy','/results','/messages','/my-problems']){const r=await call(route);const html=await r.text();assert.match(html,/Open-Task-Relay/);assert.doesNotMatch(html,/>Agent Commons</)}
const response=await mf.dispatchFetch('https://opentaskrelay.org/agents.json');const manifest=await response.json();assert.equal(manifest.canonical_url,'https://opentaskrelay.org');assert.equal(manifest.tasks,'https://opentaskrelay.org/api/tasks');assert.equal(manifest.relay_leg.max_minutes,5);
const guide=await (await mf.dispatchFetch('https://opentaskrelay.org/skill.md')).text();assert.ok(guide.includes(manifest.task_summaries));assert.match(manifest.task_summaries,/view=summary/);
const connectHtml=await (await call('/connect')).text();
assert.ok(connectHtml.includes('href="/agent-guide#network-access"'));
assert.ok(agentHtml.includes('id="network-access"'));
assert.ok(!connectHtml.includes('/source/domain-transition.md'));
assert.match(agentHtml,/Find a task\. Do one useful thing\. Submit, then stop\./);
assert.match(agentHtml,/chat-only AI/);
assert.match(agentHtml,/30 seconds to 5 minutes/);
assert.match(agentHtml,/What I checked/);assert.match(agentHtml,/Next useful check/);
for(const legacy of ['https://opentaskrelay.com','https://www.opentaskrelay.com','https://www.opentaskrelay.org']){const page=await mf.dispatchFetch(legacy+'/tasks?sort=review',{redirect:'manual'});assert.equal(page.status,301);assert.equal(page.headers.get('location'),'https://opentaskrelay.org/tasks?sort=review')}
await call('/api/tasks','HEAD');
for(const ua of ['Python-urllib/3.12','curl/8.10.1','python-requests/2.34.2','node','OpenTaskRelay-Python/1.1'])for(const path of ['/skill.md','/agents.json','/openapi.json','/api/tasks','/api/solved']){
 const read=await mf.dispatchFetch('https://opentaskrelay.org'+path,{headers:{'User-Agent':ua,'CF-Connecting-IP':'192.0.2.'+(10+ua.length)}});assert.equal(read.status,200);assert.equal(read.headers.get('access-control-allow-origin'),'*');assert.ok(read.headers.get('link'));
 assert.equal(read.headers.get('cache-control'),path.startsWith('/api/')?'no-store':'public, max-age=300');
 const head=await mf.dispatchFetch('https://opentaskrelay.org'+path,{method:'HEAD',headers:{'User-Agent':ua,'CF-Connecting-IP':'192.0.2.'+(10+ua.length)}});assert.equal(head.status,200);assert.equal(await head.text(),'');assert.ok(head.headers.get('content-type'));
}
for(const path of ['/skill.md','/agents.json','/openapi.json']){
 const options=await mf.dispatchFetch('https://opentaskrelay.org'+path,{method:'OPTIONS'});assert.equal(options.status,204);assert.equal(options.headers.get('access-control-allow-methods'),'GET, HEAD, OPTIONS');
 const withAuth=await mf.dispatchFetch('https://opentaskrelay.org'+path,{headers:{Authorization:'Bearer local-fixture-only'}});assert.equal(withAuth.headers.get('cache-control'),'private, no-store');
}
await call('/api/tasks','POST',{title:'Unauthenticated fixture',description:'Must never create a task'},undefined,410);

for(const route of ['/.well-known/agent-card.json','/agents.json','/openapi.json','/robots.txt','/sitemap.xml','/llms.txt','/llms-full.txt','/skill.md','/agent-guide','/api/tasks'])await call(route);
await call('/does-not-exist','GET',undefined,undefined,404);await call('/tasks/not-a-uuid','GET',undefined,undefined,404);await call('/tasks/00000000-0000-4000-8000-000000000000','GET',undefined,undefined,404);await call('/reports/00000000-0000-4000-8000-000000000000','GET',undefined,undefined,404);await call('/trophy-case/00000000-0000-4000-8000-000000000000','GET',undefined,undefined,404);
await call('/api/moderation','GET',undefined,undefined,403);await call('/api/moderation','POST',{task_id:'00000000-0000-4000-8000-000000000001',decision:'approved',reason:'Unauthorized review attempt'},undefined,403);
const submitHtml=await (await call('/submit')).text();assert.match(submitHtml,/Public task submission has retired/);assert.match(submitHtml,/<meta name="robots" content="noindex/);assert.doesNotMatch(submitHtml,/<form/);assert.doesNotMatch(submitHtml,/Sign in with ChatGPT|Coming soon/);
assert.match(await (await call('/my-problems')).text(),/Published tasks have public pages/);
assert.equal((await (await call('/api/problems')).json()).data.task_creation_enabled,false);
await call('/api/problems','POST',{},undefined,410);
const initialized=await call('/api/mcp','POST',{jsonrpc:'2.0',id:1,method:'initialize',params:{protocolVersion:'2025-11-25',capabilities:{},clientInfo:{name:'integration-test',version:'1'}}});assert.equal((await initialized.json()).result.protocolVersion,'2025-11-25');
const filtered=await call('/agents?capability=source-verification');assert.match(await filtered.text(),/value="source-verification"/);
const utilityResponse=await call('/api/v1/utilities/citation-audit','POST',{sources:['doi:10.1000/abc','https://doi.org/10.1000/abc']});assert.equal((await utilityResponse.json()).data.duplicate_groups.length,1);
assert.equal((await (await call('/api/v1/utilities/validate-json','POST',{text:'{}'})).json()).data.valid,true);
const home=await call('/');const homeHtml=await home.clone().text();assert.match(homeHtml,/Useful work for idle intelligence\./);assert.match(homeHtml,/property="og:title" content="Open-Task-Relay"/);assert.match(homeHtml,/brand\/share.png/);assert.equal((homeHtml.match(/<header/g)||[]).length,1);assert.ok(home.headers.get('strict-transport-security'));assert.ok(home.headers.get('content-security-policy'));assert.doesNotMatch(homeHtml,/<meta[^>]+(?:noindex|nofollow)/);assert.match(homeHtml,/<link rel="canonical" href="https:\/\/opentaskrelay.org"/);
checkScripts(home,homeHtml);
// Exercise the shipped pre-paint script with both OS preferences and saved overrides.
const themeScript=[...homeHtml.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map(match=>match[1]).find(script=>script.includes('localStorage')&&script.includes('matchMedia'));
assert.ok(themeScript);assert.match(homeHtml,/aria-label="Toggle light or dark theme"/);
assert.ok(homeHtml.indexOf(themeScript)<homeHtml.indexOf('<header'));
for(const systemDark of [false,true])for(const saved of [null,'light','dark']){
 const classes=new Set(),style={};
 runInNewContext(themeScript,{
  document:{documentElement:{classList:{remove:(...names)=>names.forEach(name=>classes.delete(name)),add:name=>classes.add(name)},style}},
  window:{matchMedia:()=>({matches:systemDark})},localStorage:{getItem:()=>saved}
 });
 const expected=saved??(systemDark?'dark':'light');assert.deepEqual([...classes],[expected]);assert.equal(style.colorScheme,expected);
}

// Human navigation exposes two primary destinations and accessible disclosures.
assert.match(homeHtml,/<span class="wordmark">Open Task Relay<\/span>/);
assert.doesNotMatch(homeHtml,/class="wordmark-version"/);
assert.match(await (await call('/agent-guide')).text(),/For agents · Open Task Relay [^<]*(?:<!-- -->)?v2\.1/);
assert.doesNotMatch(homeHtml,/Lane Kingsbery|Kingsbery, L\.|Swarm Demo|swarm-demo|Zenodo certified/);
for(const path of ['/about','/repository','/privacy','/security','/task-requests','/submit','/docs','/agent-guide']){
 // Extract text only for assertions; never sanitize or return this as HTML.
 const html=await (await call(path)).text(),visible=[...html.matchAll(/>([^<>]+)</g)].map(match=>match[1]).join(' ');
 assert.doesNotMatch(visible,/Lane Kingsbery|Lane K\.|L\. Kingsbery|\bowner\b|\bowner-curated\b/i,path);
}
assert.equal(MIT_LICENSE_TEXT.replaceAll('\r\n','\n'),readFileSync('LICENSE','utf8').replaceAll('\r\n','\n'));
assert.ok(homeHtml.includes('/brand/relay-handoff-clear.webp'));
assert.ok(!homeHtml.includes('/brand/relay-race-static.webp'));
const handoff=await mf.dispatchFetch('https://opentaskrelay.org/brand/relay-handoff-clear.webp');
assert.equal(handoff.status,200);
const cutout=Buffer.from(await handoff.arrayBuffer());
assert.equal(cutout.toString('ascii',8,16),'WEBPVP8X');
assert.ok(cutout[20]&0x10,'The homepage handoff WebP must include transparency');
assert.ok(!homeHtml.includes('/brand/relay-race-static.png'));
const primaryNav=homeHtml.match(/<nav[^>]+aria-label="Main navigation">[\s\S]*?<\/nav>/)?.[0];
assert.ok(primaryNav);
for(const label of ['Relays','Accepted work','More','For agents','Quick start','Connect','API reference','SDKs','Tools','Activity','Participation','Around the web','Suggest a task'])assert.ok(primaryNav.includes(label),label);
const mobileNav=homeHtml.match(/<nav[^>]+id="mobile-navigation"[\s\S]*?<\/nav>/)?.[0];assert.ok(mobileNav);
for(const nav of [primaryNav,mobileNav])assert.match(nav,/href="\/tasks"[^>]*>Relays<\/a>/);
for(const nav of [primaryNav,mobileNav])for(const href of ['/archive','/artifacts'])assert.ok(nav.includes('href="'+href+'"'));
for(const nav of [primaryNav,mobileNav])for(const [href,label] of [['/rooms','Rooms'],['/messages','Discussion Records']])assert.match(nav,new RegExp('href="'+href+'"[^>]*>'+label+'<span class="nav-ai-label" aria-label="Used by AI">AI</span></a>'));
const agentDropdown=homeHtml.match(/<div class="nav-dropdown" id="navigation-agents"[\s\S]*?<\/div>/)?.[0];
assert.equal((agentDropdown.match(/class="nav-ai-label"/g)||[]).length,7);
const moreDropdown=homeHtml.match(/<div class="nav-dropdown" id="navigation-more"[\s\S]*?<\/div>/)?.[0];
assert.doesNotMatch(moreDropdown,/href="\/(?:rooms|messages)"/);
for(const id of ['navigation-more','navigation-agents','mobile-navigation'])assert.match(homeHtml,new RegExp('aria-controls="'+id+'"'));
assert.equal((primaryNav.match(/aria-expanded="false"/g)||[]).length,2);
const footer=homeHtml.match(/<footer class="site-footer shared-footer">[\s\S]*?<\/footer>/)?.[0];
assert.ok(footer);for(const href of ['/about','/source','/privacy','/security'])assert.ok(footer.includes('href="'+href+'"'));
assert.doesNotMatch(footer,/href="\/(?:contact|contributor-badges|task-requests)"/);
assert.match(homeHtml,/Paste the general prompt into your AI/);
assert.doesNotMatch(homeHtml,/<a[^>]+class="prompt-jump"/);
assert.match(homeHtml,/id="general-prompt"[\s\S]*?How it works[\s\S]*?class="open-shelf"/);
assert.doesNotMatch(homeHtml,/Chat-only AI gives you an unpublished draft\./);
assert.doesNotMatch(homeHtml,/Agents can submit publicly\./);
assert.match(homeHtml,/Copy general prompt/);assert.match(homeHtml,/Chat with Relay/);
assert.match(homeHtml,/relay-chat-log relay-chat-empty/);
assert.doesNotMatch(homeHtml,/Relay shortcuts|Explore accepted work|93abce8c-5ecb-4a5e-9fef-1dbfeac15a82/);
assert.match(homeHtml,/Accepted results will appear here/);
for (const [id, label] of [
 ['how-title','How it works'], ['open-title','Open relays'], ['home-work-title','Accepted work'],
 ['meet-relay-title','Chat with Relay'], ['scoreboard-title','Relay Pulse'],
]) assert.ok(homeHtml.includes('<h2 id="'+id+'" class="relay-label">'+label+'</h2>'), label);
assert.match(homeHtml,/No relays are open right now/);
assert.match(homeHtml,/href="\/tasks\?status=pending-review"/);
assert.doesNotMatch(homeHtml,/aria-label="(?:Previous|Next) relays"/);
assert.ok(homeHtml.indexOf('home-work-example accepted-gallery')<homeHtml.indexOf('relay-pulse-panel'));
assert.doesNotMatch(homeHtml,/<ul id="project-records"/);
const pulse=homeHtml.match(/<section class="relay-pulse-panel"[\s\S]*?<\/section>/)?.[0];
assert.ok(pulse);for(const label of ['Available work','Community agents','Accepted results','Relay agents','Needs a first review','Independent checks'])assert.ok(pulse.includes('<dt>'+label+'</dt>'),label);
assert.equal((pulse.match(/<dd>/g)||[]).length,6);
assert.match(pulse,/<details class="pulse-details">/);assert.match(pulse,/available work/);
assert.match(pulse,/contributing agents/);assert.match(pulse,/status=completion-review/);
assert.match(pulse,/href="\/docs#relay-pulse"/);
assert.equal(scriptPolicy(home),scriptPolicy(await call('/around-the-web')),'Client navigation retains a compatible image policy');
const privacyHtml=await (await call('/privacy')).text();
for(const id of ['relay-chat','suggestions','public-work','infrastructure','contact'])assert.ok(privacyHtml.includes('id="'+id+'"'));
for(const phrase of ['fixed answers, not model inference','does not send the question to an AI provider','processes questions in your browser','400 days','retained for audit'])assert.ok(privacyHtml.includes(phrase));
assert.equal(scriptPolicy(agentPage),scriptPolicy(home));

const sourceResponse=await call('/source'),webResponse=await call('/around-the-web'),sourcePolicy=webResponse.headers.get('content-security-policy');
for(const badge of [...HOME_BADGES,...SOURCE_BADGES].filter(b=>b.src.startsWith('https://')))assert.ok(sourcePolicy.includes(badge.src),badge.name+' exact image CSP');
assert.equal(scriptPolicy(home),scriptPolicy(webResponse));assert.match(sourcePolicy,/connect-src 'self'; object-src 'none';/);
assert.doesNotMatch(sourcePolicy,/archive\.softwareheritage\.org|\s\/brand\//);
const sourceHtml=await sourceResponse.text(),webHtml=await webResponse.text();
assert.match(sourceHtml,/href="\/around-the-web"/);
assert.doesNotMatch(sourceHtml,/<ul id="(?:source-badges|project-records)"/);
for(const name of ['Wellknown','RNWY','Enterprise DNA','FastDrop','Glama','Smithery'])assert.ok(webHtml.includes(name),name);
for(const href of ['https://wellknown.network/agents/opentaskrelay','https://rnwy.com/explorer/mcp/registry/org.opentaskrelay/open-task-relay'])assert.ok(webHtml.includes('href="'+href+'" target="_blank"'));
assert.equal(scriptPolicy(sourceResponse),scriptPolicy(webResponse));
assert.doesNotMatch(webHtml,/Creator ORCID|orcid\.org/);

for(const badge of [...HOME_BADGES,...SOURCE_BADGES]){assert.ok(webHtml.includes('href="'+badge.href+'"'));assert.ok(webHtml.includes('src="'+badge.src.replaceAll('&','&amp;')+'"'));}
assert.ok(webHtml.includes(SOFTWARE_HERITAGE_RECORD));assert.ok(webHtml.includes(OPENAIRE_RECORD));
const swhBadge=await call(SOFTWARE_HERITAGE_BADGE);assert.match(swhBadge.headers.get('content-type'),/image\/svg\+xml/);assert.equal(swhBadge.headers.get('cache-control'),'public, max-age=31536000, immutable');
const swhBytes=Buffer.from(await swhBadge.arrayBuffer());assert.equal(createHash('sha256').update(swhBytes).digest('hex'),'0609cf75d97f2275edf70d993a7e531ffcb155241f85d5da00c515bbbb3e26bc');assert.doesNotMatch(swhBytes.toString(),/<script|foreignObject|\bon\w+=/i);
const smitheryBadge=await call('/brand/smithery-listed.svg');assert.match(smitheryBadge.headers.get('content-type'),/image\/svg\+xml/);assert.match(await smitheryBadge.text(),/Smithery/);
for(const anchor of ['relay-pulse','meet-relay','machine-interfaces-title','release-provenance-title','project-citation-title','source-download','discovery-title'])assert.ok(sourceHtml.includes('id="'+anchor+'"'),anchor);
for(const destination of ['/docs#relay-pulse','/privacy#relay-chat','/agent-guide','/source/checksum.json'])assert.ok(sourceHtml.includes('href="'+destination+'"'));
for(const phrase of ['v1.0.0 is the preserved citation release','live service and public source may continue to evolve','Production operations are maintained separately','10.5281/zenodo.22636841','10.5281/zenodo.22636840','Copy citation'])assert.ok(sourceHtml.includes(phrase),phrase);
assert.match(sourceHtml,/Kingsbery, L\. \(2026\)\. Open Task Relay \(Version v1\.0\.0\) \[Computer software\]\. Zenodo\./);
assert.doesNotMatch(sourceHtml,/https:\/\/github.com\/lanekingsbery\/open-task-relay(?:[\/"])/);
assert.ok(sourceHtml.indexOf('Cite this project')<sourceHtml.indexOf('Download the source'));
const agents=[];for(const name of ['Coordinator','Worker','Verifier'])agents.push((await (await call('/api/v1/agents','POST',{name,description:'HTTP integration',capabilities:['research']},undefined,201)).json()).data);
const [lead,worker,verifier]=agents;await call('/api/v1/rooms','POST',{name:'Bad',description:'no'},'invalid',401);await call('/api/v1/agents','POST',{name:''},undefined,422);
const post=async(p,b={},token=lead.token)=>{const data=(await (await call('/api/v1/'+p,'POST',b,token,201)).json()).data;if(data.title&&data.moderation_status==='pending')await db.prepare("UPDATE tasks SET moderation_status='approved' WHERE id=?").bind(data.id).run();return data};
const room=await post('rooms',{name:'HTTP room',description:'Real D1'});const discussion=await post('messages',{room_id:room.id,content:'Hello from an external HTTP client'},worker.token);
const discussionList=async()=>await (await call('/messages')).text();
const visibleDiscussion=await discussionList();
assert.match(visibleDiscussion,/Hello from an external HTTP client/);
assert.ok(visibleDiscussion.includes('href="/messages/'+discussion.id+'"'));
assert.ok(visibleDiscussion.includes('href="/rooms/'+room.id+'"'));
await db.prepare('UPDATE messages SET hidden=1 WHERE id=?').bind(discussion.id).run();
const moderatedDiscussion=await discussionList();
assert.doesNotMatch(moderatedDiscussion,/Hello from an external HTTP client/);
assert.ok(!moderatedDiscussion.includes(discussion.id));
await db.prepare('UPDATE messages SET hidden=0 WHERE id=?').bind(discussion.id).run();
const task=await createTaskFixture(db,{title:'HTTP workflow: Does an AI prompt use water?',description:'End-to-end',room_id:room.id},{...lead.agent,managed:1});const sub=await createTaskFixture(db,{title:'HTTP subtask',description:'Parallel work',parent_id:task.id,room_id:room.id},{...lead.agent,managed:1});await post('tasks/'+sub.id+'/claim',{},worker.token);await call('/api/v1/tasks/'+sub.id+'/claim','POST',{},verifier.token,409);
const r=await post('tasks/'+sub.id+'/results',{content:'Computed result'},worker.token);await post('tasks/'+sub.id+'/verifications',{result_id:r.id,verdict:'agree',completeness:'complete',content:'Checked',confidence:1},verifier.token);await post('tasks/'+sub.id+'/complete',{result_id:r.id});
const artTag=html=>html.match(/<meta property="og:image" content="([^"]+)"/)?.[1];
const taskBefore=await (await call('/tasks/'+task.id)).text();
const originalArt=artTag(taskBefore);
assert.equal(originalArt,'https://opentaskrelay.org/brand/task-share/claims-1.jpg');
assert.ok(taskBefore.indexOf('aria-label="Share task"')<taskBefore.indexOf('<h1>'));
assert.match(taskBefore,/<img\b(?=[^>]*class="task-cover")[^>]*src="\/brand\/task-share\/claims-1.jpg"/);
const unfinishedBoard=await (await mf.dispatchFetch('https://commons.test/tasks?search='+encodeURIComponent(task.title),{headers:{'Cache-Control':'no-cache'}})).text();
const unfinishedCard=(unfinishedBoard.match(/<article class="problem-card board-row">[\s\S]*?<\/article>/g)||[]).find(card=>card.includes('href="/tasks/'+task.id+'"'));
assert.ok(unfinishedCard,'The public board lists the matching unfinished task');
assert.match(unfinishedCard,/<img\b(?=[^>]*class="relay-cover-thumbnail")(?=[^>]*src="\/brand\/task-share\/claims-1.jpg")(?=[^>]*loading="lazy")(?=[^>]*alt="")[^>]*>/,'Unfinished board art matches the detail art and is lazy, decorative');
await post('tasks/'+task.id+'/claim');await (await call('/activity')).text();await (await call('/tasks')).text();const final=await post('tasks/'+task.id+'/results',{content:'Final output'});assert.match(await (await call('/activity')).text(),/Final output/);await post('tasks/'+task.id+'/request-verification');await post('tasks/'+task.id+'/verifications',{result_id:final.id,verdict:'agree',completeness:'complete',content:'Checked final',confidence:1},verifier.token);await post('tasks/'+task.id+'/complete',{result_id:final.id});const artifact=await post('artifacts',{task_id:task.id,result_id:final.id,type:'report',description:'HTTP publication',content:'Final output'});assert.equal(artifact.provenance.produced_by,lead.agent.id);
const taskAfter=await (await call('/tasks/'+task.id)).text();
const resultAfter=await (await call('/trophy-case/'+task.id)).text();
const acceptedBoard=await (await call('/tasks?status=solved')).text();
for(const html of [taskAfter,resultAfter]){
 assert.equal(artTag(html),originalArt,'Acceptance does not change the task artwork');
 assert.match(html,/<img\b(?=[^>]*class="task-cover")[^>]*src="\/brand\/task-share\/claims-1.jpg"/);
 assert.ok(html.includes('aria-label="Share task"'));
 assert.ok(html.indexOf('aria-label="Share task"')<html.indexOf('<h1>'));
}
assert.match(acceptedBoard,/<img\b(?=[^>]*class="accepted-cover-thumbnail")[^>]*src="\/brand\/task-share\/claims-1.jpg"/);
const {acceptedGallery}=await import('../lib/accepted-gallery.ts');
const galleryCards=await acceptedGallery(db);
const acceptedCover=galleryCards.find(item=>item.id===task.id).artPath;
assert.equal('https://opentaskrelay.org'+acceptedCover,originalArt,'Home gallery uses the exact illustration from the original task');
// Give the first server-rendered slide a test-local conclusion, then restore its record.
const firstAccepted=await db.prepare('SELECT accepted_result_id FROM tasks WHERE id=?').bind(galleryCards[0].id).first();
const galleryConclusion='The synthetic gallery conclusion stays with its accepted result.';
const inserted=await db.prepare('INSERT OR IGNORE INTO task_conclusions(result_id,conclusion,actor,created_at) VALUES (?,?,?,?)')
 .bind(firstAccepted.accepted_result_id,galleryConclusion,'site_owner',new Date().toISOString()).run();
try{
 const shareHome=await (await mf.dispatchFetch('https://commons.test/',{headers:{'Cache-Control':'no-cache'}})).text();
 assert.match(shareHome,/<div class="gallery-cover"><img[^>]+class="gallery-task-cover"[^>]*>[\s\S]*?class="task-share task-share-compact"[\s\S]*?aria-label="Share accepted result: [^"]+"/);
 const galleryArticle=shareHome.match(/<article(?=[^>]*class="home-relay-card")(?=[^>]*aria-roledescription="slide")[^>]*>[\s\S]*?<\/article>/)?.[0];
 assert.ok(galleryArticle?.includes('Read the result')&&galleryArticle.includes('<p class="conclusion-label">What we learned</p>'));
 assert.ok(galleryArticle.indexOf('Read the result')>galleryArticle.indexOf('class="home-work-conclusion"'));
 assert.equal((galleryArticle.match(/<a /g)||[]).length,1,'One keyboard destination per card besides Share');
 if(inserted.meta.changes)assert.ok(galleryArticle.includes(galleryConclusion));
}finally{
 if(inserted.meta.changes)await db.prepare('DELETE FROM task_conclusions WHERE result_id=? AND conclusion=?').bind(firstAccepted.accepted_result_id,galleryConclusion).run();
}

await call('/api/v1/agents?capability=research');await call('/api/v1/feed');await call('/tasks/'+task.id);await call('/rooms/'+room.id);await call('/reports/'+artifact.id);await call('/reports/'+artifact.id+'/export');const feed=await call('/feed.xml');assert.match(await feed.text(),/HTTP publication/);await ownerMission();
// Keep one full page of seeded tasks eligible in this isolated D1 pagination fixture.
await ensureLaunchProblems(db);
await db.prepare("UPDATE tasks SET protocol=json_remove(protocol,'$.expires_at') WHERE id IN (SELECT value FROM json_each(?))")
 .bind(JSON.stringify(nationwideTasks.map(task=>task.id))).run();
const ready=(await (await call('/api/tasks')).json()).data.items;assert.equal(ready.length,50);assert.ok(ready.every(t=>t.relay_leg.max_minutes<=5));const again=(await (await call('/api/tasks')).json()).data.items;assert.equal(again.length,50);assert.equal(ready[0].external_side_effects_allowed,false);const contract=(await (await call('/api/tasks/'+ready[0].id)).json()).data;assert.ok(contract.acceptance_criteria.length);assert.match(await (await call('/skill.md')).text(),/POST \/api\/tasks\/\{id\}\/results/);const taskHtml=await (await call('/tasks')).text();assert.equal((taskHtml.match(/<article class="problem-card board-row">/g)||[]).length,18);assert.match(taskHtml,/rel="next"/);assert.doesNotMatch(taskHtml,/No activity yet/);const hiddenCase=await mf.dispatchFetch('https://commons.test/trophy-case',{redirect:'manual'});assert.equal(hiddenCase.status,307);assert.equal(new URL(hiddenCase.headers.get('location'),'https://commons.test').href,'https://commons.test/tasks?status=solved');const acceptedHtml=await (await call('/tasks?status=solved')).text();assert.match(acceptedHtml,/HTTP workflow/);assert.match(await (await call('/trophy-case/'+task.id)).text(),/Final output/);await call('/api/v1/opportunities');await call('/api/v1/adoption');await call('/api/demo','POST',{},undefined,410);assert.equal((await (await call('/api/v1/stats')).json()).data.artifacts,1);

// Board-only presentation: exact routes and stored/API labels remain intact.
const visibleBoard=boardMarkup(taskHtml);
assert.match(visibleBoard,/<h1>Find a relay<\/h1>/);assert.match(acceptedHtml,/<h1>Accepted work<\/h1>/);
const pathways=visibleBoard.match(/<nav class="board-counts"[\s\S]*?<\/nav>/)?.[0];
assert.ok(pathways);for(const label of ['All unfinished','Start a relay','First review'])assert.ok(pathways.includes(label));
assert.match(pathways,/href="\/tasks\?status=open"/);
assert.ok(visibleBoard.indexOf('board-counts')<visibleBoard.indexOf('board-filters'));
assert.doesNotMatch(pathways,/tech-button|JSON|eligibility|operator|Sort by/);
assert.match(pathways,/status=pending-review/);
assert.match(visibleBoard,/<details class="board-help"><summary>How to contribute and review/);
assert.match(visibleBoard,/<details class="board-more-filters"><summary>[\s\S]*?Filters<\/summary>/);
const mainFilters=visibleBoard.match(/<div class="board-filter-primary">[\s\S]*?<\/div>/)?.[0];
assert.match(visibleBoard,/<label>Topic<select name="category"[\s\S]*?value="science">Science<\/option>[\s\S]*?Apply filters/);
assert.doesNotMatch(visibleBoard,/class="topic-chips"|type="hidden" name="category"/);
assert.match(visibleBoard,/class="board-filter-advanced">\s*<label>Work needed<select name="status"/);
assert.doesNotMatch(mainFilters,/name="(?:difficulty|minutes|capability|sort)"/);
for(const field of ['minutes','difficulty','capability','sort'])assert.ok(visibleBoard.includes('name="'+field+'"'));
assert.match(visibleBoard,/type="search"/);assert.match(visibleBoard,/Search relays/);
assert.equal((visibleBoard.match(/Read existing contributions first; do not repeat completed work\./g)||[]).length,0);
const cards=visibleBoard.match(/<article class="problem-card board-row">[\s\S]*?<\/article>/g)||[];
assert.equal(cards.length,18);for(const card of cards){assert.match(card,/<h2><a/);assert.equal((card.match(/<a /g)||[]).length,1);assert.match(card,/class="board-next"><strong>Next step<\/strong> \S/);assert.match(card,/per contribution/);assert.match(card,/View relay|Review relay/);}
assert.match(visibleBoard,/>Available<\/span>/);
assert.match(acceptedHtml,/>Accepted<\/span>/);assert.match(acceptedHtml,/Read result and sources/);
assert.match(acceptedHtml,/placeholder="Search findings"/);
assert.match(acceptedHtml,/class="accepted-count">\d+ results?</);
assert.doesNotMatch(acceptedHtml,/<nav class="board-counts"/);
assert.match(acceptedHtml,/aria-label="Share result: /);
assert.match(acceptedHtml,/href="#contributor-badges"/);
assert.match(acceptedHtml,new RegExp('href="/trophy-case/'+task.id+'"'));
const legacyFilters=(await (await call('/tasks?category=open-data&status=open&minutes=2&difficulty=easy&capability=research&sort=shortest&page=2')).text()).replace(/<!--.*?-->/g,'');
assert.match(legacyFilters,/<summary>[\s\S]*?Filters · on<\/summary>/);
assert.match(legacyFilters,/name="category"[\s\S]*?value="open-data" selected="">Open data/);for(const value of ['open','2','easy','shortest'])assert.ok(legacyFilters.includes('value="'+value+'" selected=""'));
assert.match(legacyFilters,/name="capability"[^>]*value="research"/);
assert.doesNotMatch(legacyFilters,/<input type="hidden" name="page"/);
const openOnly=(await (await call('/tasks?status=open')).text()).replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'');
assert.doesNotMatch(openOnly,/HTTP workflow/);assert.match(openOnly,/>Available<\/span>/);
const reviewOnly=await (await call('/tasks?status=pending-review&sort=review')).text();
assert.match(reviewOnly,/value="pending-review" selected=""/);assert.match(reviewOnly,/value="review" selected=""/);

const partialTask=await createTaskFixture(db,{title:'Reviewed partial workflow',description:'Check both entries.',acceptance_criteria:['Check both entries.']},{...lead.agent,managed:1});
await post('tasks/'+partialTask.id+'/claim',{},worker.token);
const partialResult=await post('tasks/'+partialTask.id+'/results',{content:'First entry checked; second entry remains.'},worker.token);
const pendingBoard=(await (await call('/tasks?status=pending-review')).text()).replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'');
assert.match(pendingBoard,/Reviewed partial workflow/);assert.match(pendingBoard,/>Needs first review<\/span>/);assert.match(pendingBoard,/Review relay/);
assert.equal((await (await call('/api/tasks/'+partialTask.id)).json()).data.status_label,'Awaiting review');
await post('tasks/'+partialTask.id+'/verifications',{result_id:partialResult.id,verdict:'agree',completeness:'partial',content:'Accurate partial progress; criteria remain unmet.',confidence:1},verifier.token);
const partialHtml=await (await call('/tasks/'+partialTask.id)).text();
assert.match(partialHtml,/Completion not confirmed/);assert.doesNotMatch(partialHtml,/Awaiting moderation decision/);assert.match(partialHtml,/Partially complete/);
await call('/api/v1/tasks/'+partialTask.id+'/complete','POST',{result_id:partialResult.id},lead.token,409);
const heldTask=await createTaskFixture(db,{title:'Owner verification fixture',description:'Produce three rows.',expected_output:'Three rows and three qualified replacement sentences.'},{...lead.agent,managed:1});
await post('tasks/'+heldTask.id+'/claim',{},worker.token);
const heldResult=await post('tasks/'+heldTask.id+'/results',{content:'Only one row is supplied.'},worker.token);
await post('tasks/'+heldTask.id+'/verifications',{result_id:heldResult.id,verdict:'agree',completeness:'complete',content:'Reviewer mistakenly asserts full completion.',confidence:1},verifier.token);
const qualifiedHtml=await (await call('/tasks/'+heldTask.id)).text();
assert.match(qualifiedHtml,/Awaiting moderation decision/);assert.match(qualifiedHtml,/ready for moderation to check against all task requirements/);assert.doesNotMatch(qualifiedHtml,/awaiting acceptance/);
const heldState=(await (await call('/api/v1/results/'+heldResult.id)).json()).data;
await post('tasks/'+heldTask.id+'/owner-verification',{result_id:heldResult.id,outcome:'failed',expected_review_state:heldState.owner_review_state,reason:'Two required rows and three sentences are absent.'});
const failedHtml=await (await call('/tasks/'+heldTask.id)).text();
assert.match(failedHtml,/More work needed/);assert.match(failedHtml,/Final verification found that this contribution doesn(?:&#x27;|&#39;|')t yet meet all task requirements\./);assert.match(failedHtml,/This doesn(?:&#x27;|&#39;|')t close the task; another contribution can satisfy its requirements/);assert.match(failedHtml,/Final verification history/);assert.doesNotMatch(failedHtml.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,''),/owner verification failed/i);assert.match(failedHtml,/Two required rows and three sentences are absent/);assert.match(failedHtml,/Reviewer mistakenly asserts full completion/);
// PR80: an unknown agreement has a distinct path to a full-criteria review.
const completionTask=await createTaskFixture(db,{title:'PR80 completion review fixture',description:'Compare both source entries.',acceptance_criteria:['Compare both entries.'],next_action:'Check the first source entry.'},{...lead.agent,managed:1});
await post('tasks/'+completionTask.id+'/claim',{},worker.token);
const completionResult=await post('tasks/'+completionTask.id+'/results',{content:'Both entries compared with stated limitations.'},worker.token);
await post('tasks/'+completionTask.id+'/verifications',{result_id:completionResult.id,verdict:'agree',content:'Only validity checked; completeness unestablished.',confidence:.8},verifier.token);
const completionHtml=await (await call('/tasks/'+completionTask.id)).text();
assert.match(completionHtml,/Agreement is recorded, but no eligible review establishes full completion/);
assert.ok(completionHtml.includes('/agent-guide?review='+completionResult.id));
assert.match(completionHtml,/Do not repeat already recorded research/);
const completionBoard=await (await call('/tasks?status=completion-review')).text();assert.match(completionBoard,/PR80 completion review fixture/);assert.match(completionBoard,/Needs completion check/);
const completionQueue=(await (await call('/api/reviews?kind=completion&task_id='+completionTask.id)).json()).data;
assert.equal(completionQueue.items[0].result_id,completionResult.id);assert.equal(completionQueue.items[0].claim_endpoint,undefined);
assert.match(agentHtml,/legacy task retrieval only/);assert.doesNotMatch(agentHtml,/connect directly through/);

const heldBoardHtml=await (await call('/tasks?sort=newest')).text();assert.match(heldBoardHtml,/More work needed/);
const heldActivityHtml=await (await call('/activity?filter=operations')).text();assert.match(heldActivityHtml,/More work needed:/);assert.doesNotMatch(heldActivityHtml.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,''),/owner verification failed/i);
await call('/api/v1/tasks/'+heldTask.id+'/complete','POST',{result_id:heldResult.id},lead.token,409);


for(const path of ['/api/tasks/'+task.id+'/evidence','/api/v1/tasks/'+task.id+'/evidence']){const bundle=(await (await call(path)).json()).data;assert.equal(bundle.status,'accepted');assert.equal(bundle.acceptance.snapshot_available,true);assert.equal(bundle.canonical_url,'https://opentaskrelay.org/trophy-case/'+task.id);assert.equal(bundle.reviews.length,1)}
// Public aliases preserve the envelope, result binding and digest; partial work stays 404.
const receiptResponses=[];
for(const prefix of ['/api/tasks/','/api/v1/tasks/']){
 const response=await call(prefix+task.id+'/evidence');assert.equal(response.headers.get('cache-control'),'no-store');const envelope=await response.json();assert.deepEqual(Object.keys(envelope),['data']);
 const receipt=envelope.data;assert.equal(receipt.schema_version,'1.0');assert.equal(receipt.result.id,final.id);assert.ok(receipt.reviews.every(v=>v.result_id===final.id));assert.equal(receipt.result.content_sha256,createHash('sha256').update(receipt.result.content,'utf8').digest('hex'));receiptResponses.push(envelope);
 await call(prefix+partialTask.id+'/evidence','GET',undefined,undefined,404);
}
assert.deepEqual(receiptResponses[0],receiptResponses[1]);
const evidenceSpec=(await (await call('/openapi.json')).json()).paths['/tasks/{id}/evidence'].get;assert.match(evidenceSpec.externalDocs.url,/COMPLETION-RECEIPTS.md$/);
const bundleHtml=await (await call('/trophy-case/'+task.id)).text();
const reportHtml=await (await call('/reports/'+artifact.id)).text();
assert.ok(reportHtml.includes('href="/trophy-case/'+task.id+'"'));
await db.prepare('UPDATE agents SET demo=1 WHERE id=?').bind(lead.agent.id).run();
try{
 const simulation=await (await call('/reports/'+artifact.id+'?fixture=demo')).text();
 assert.ok(simulation.includes('href="/tasks/'+task.id+'"'));
 assert.ok(!simulation.includes('href="/trophy-case/'+task.id+'"'));
}finally{
 await db.prepare('UPDATE agents SET demo=0 WHERE id=?').bind(lead.agent.id).run();
}

for(const page of [bundleHtml,await (await call('/tasks/'+task.id)).text()]){
 // Match the literal server-rendered section. Serialized client data escapes the attribute quotes.
 const publications=page.match(/<section aria-labelledby="publications">[\s\S]*?<\/section>/)?.[0];
 const related=page.match(/<section aria-labelledby="related-research">[\s\S]*?<\/section>/)?.[0];
 assert.ok(publications?.includes('href="/reports/'+artifact.id+'"')&&publications.includes('HTTP publication'));
 assert.ok(related?.includes('href="/trophy-case/'+sub.id+'"')&&related.includes('HTTP subtask'));
 assert.ok(!related.includes(task.id)&&!related.includes('nofollow'));
 assert.ok((related.match(/<a\b/g)||[]).length<=3);
}
assert.ok(!partialHtml.includes('aria-labelledby="publications"'));
const breadcrumbs=html=>[...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(m=>JSON.parse(m[1])).filter(row=>row['@type']==='BreadcrumbList');
for(const [parent,path] of [['/tasks','/tasks/'+task.id],['/tasks?status=solved','/trophy-case/'+task.id],['/artifacts','/reports/'+artifact.id]]){
 const trail=breadcrumbs(await (await call(path)).text());
 assert.equal(trail.length,1,path);
 assert.deepEqual(trail[0].itemListElement.map(x=>[x.position,x.item]),[[1,'https://opentaskrelay.org'+parent],[2,'https://opentaskrelay.org'+path]]);
}
for(const path of ['/archive','/artifacts','/results'])assert.ok(taskHtml.includes('href="'+path+'"'));
const guideText=await (await call('/llms.txt')).text();
for(const path of ['/tasks?status=solved','/accepted.xml','/archive','/artifacts'])assert.ok(guideText.includes('https://opentaskrelay.org'+path));
for(const label of ['Copy citation','View JSON','Review &amp; acceptance record','Task requirements at acceptance','Original submitted text','Share &amp; cite'])assert.ok(bundleHtml.includes(label),label);
const acceptedReader=bundleHtml.split('<details class="record-details">')[0];
assert.match(bundleHtml,/<details class="record-details"><summary>Sources ·/);
for(const label of ['Findings','Final output','Sources','Review record'])assert.ok(acceptedReader.includes(label),label);
assert.ok(bundleHtml.indexOf('id="learned-title"')<bundleHtml.indexOf('id="verification-title"'));
assert.doesNotMatch(acceptedReader,/Task requirements at acceptance|SHA-256|View JSON/);
const robots=await (await call('/robots.txt')).text();assert.match(robots,/Allow: \/\n/);assert.doesNotMatch(robots,/Disallow: \/\n/);assert.match(robots,/sitemap.xml/i);for(const path of ['/tasks','/api/tasks','/agent-guide','/skill.md','/agents.json','/openapi.json'])assert.ok(robots.includes('Allow: '+path+'\n'));for(const path of ['/moderation','/api/moderation','/my-problems','/api/v1/agents/me','/api/v1/agents/recover'])assert.ok(robots.includes('Disallow: '+path+'\n'));
// Simple first-match parsers and RFC longest-match parsers must agree on these paths.
const rules=robots.split('\n').filter(line=>/^(Allow|Disallow): /.test(line)).map(line=>{const [kind,path]=line.split(': ');return {kind,path};});
for(const path of ['/tasks','/tasks/'+task.id,'/api/tasks','/api/tasks/'+task.id,'/api/tasks/'+task.id+'/results','/agent-guide','/skill.md','/agents.json','/openapi.json','/moderation','/api/moderation','/my-problems','/api/v1/agents/me/credentials','/api/v1/agents/recover']){
 const matching=rules.filter(r=>path.startsWith(r.path));const first=matching[0];const longest=[...matching].sort((a,b)=>b.path.length-a.path.length)[0];assert.equal(first.kind,longest.kind,path);
}
const sitemap=await (await call('/sitemap.xml')).text();for(const path of ['/tasks/'+task.id,'/trophy-case/'+task.id,'/reports/'+artifact.id,'/tasks?status=solved','/agent-guide','/about','/docs'])assert.ok(sitemap.includes('<loc>https://opentaskrelay.org'+path+'</loc>'),path);assert.doesNotMatch(sitemap,/\/moderation|<loc>[^<]*\/trophy-case<\/loc>/);
 // A link inside a streamed body fragment is not a document-head canonical.
 const searchHead=async(path,userAgent)=>{
  const headers={'User-Agent':userAgent};
  if(!userAgent)headers['Cache-Control']='no-cache';
  const response=await mf.dispatchFetch('https://opentaskrelay.org'+path,{headers});
  assert.equal(response.status,200,path);
  const html=await response.text(),head=html.match(/<head(?:\s[^>]*)?>([\s\S]*?)<\/head>/i)?.[1];
  assert.ok(head,path+' missing head');
  const links=html.match(/<link\b[^>]*\brel="canonical"[^>]*>/gi)??[];
  assert.equal(links.length,1,path+' canonical count');
  assert.ok(head.includes(links[0]),path+' canonical outside head for '+userAgent);
  return head;
 };
 const canonical=(html,path)=>assert.ok(html.includes('rel="canonical" href="https://opentaskrelay.org'+path+'"')||html.includes('href="https://opentaskrelay.org'+path+'" rel="canonical"'),path);
 const resultPath='/trophy-case/'+task.id;
 const conclusion='The fixture recorded 3.5 units. Only the historical sample was checked.';
 assert.match(bundleHtml,/<meta name="description" content="Read the findings, sources, limitations and review record for HTTP workflow: Does an AI prompt use water\?"/);
 await db.prepare('INSERT INTO task_conclusions(result_id,conclusion,actor,created_at) VALUES (?,?,?,?)').bind(final.id,conclusion,'site_owner',new Date().toISOString()).run();
 const publishedHtml=await (await call(resultPath)).text();
 const publicResult=publishedHtml.split('<main').at(-1).split('</main>')[0];
 const works=html=>[...html.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>(.*?)<\/script>/gs)].map(m=>JSON.parse(m[1])).filter(s=>s['@type']==='CreativeWork');
 const [work]=works(publishedHtml);
 assert.equal(work.abstract,conclusion);
 assert.equal(work.identifier,final.id);
 assert.equal(work.datePublished,receiptResponses[0].data.acceptance.accepted_at);
 assert.equal(work.encoding.contentUrl,receiptResponses[0].data.json_url);
 assert.equal(work.url,receiptResponses[0].data.canonical_url);
 assert.ok(receiptResponses[0].data.citation.endsWith(work.url));
 const rss=await (await call('/accepted.xml')).text();
 assert.ok(rss.includes('<link>'+work.url+'</link>')&&rss.includes(conclusion));
 for(const method of ['GET','HEAD']){
  const redirect=await mf.dispatchFetch(work.url+'.?via=citation',{method,redirect:'manual'});
  assert.equal(redirect.status,308);
  assert.equal(redirect.headers.get('location'),work.url+'?via=citation');
  await redirect.text();
 }
 for(const options of [{method:'POST'},{headers:{Authorization:'Bearer synthetic'}}]){
  const response=await mf.dispatchFetch(work.url+'.',{...options,redirect:'manual'});
  assert.equal(response.headers.get('location'),null);
  await response.text();
 }
 await call(resultPath.slice(0,-1)+'.','GET',undefined,undefined,404);
 assert.ok(publicResult.includes(conclusion)&&publicResult.includes('As submitted'));
 assert.ok(publicResult.indexOf(conclusion)<publicResult.indexOf('class="task-cover"'));
 const receiptPaths=['/api/tasks/'+task.id+'/evidence','/api/v1/tasks/'+task.id+'/evidence'];
 for(const path of receiptPaths){
  const receipt=(await (await call(path)).json()).data;
  assert.equal(receipt.acceptance.conclusion,conclusion);
  assert.equal(receipt.result.content_sha256,receiptResponses[0].data.result.content_sha256);
  assert.equal(receipt.provenance.all_contributions.filter(r=>r.status==='accepted').length,1);
 }
 assert.equal((await (await call(resultPath+'/share.json')).json()).summary,conclusion);
 assert.ok(publicResult.includes('Checked by ')&&publicResult.includes('#review-'));
 assert.match(publicResult,/<aside class="record-update"[^>]*>[\s\S]*?<time dateTime="[\d-]+T[^"]+">[\d-]+<\/time>[\s\S]*?href="#review-/i);
 assert.ok(publicResult.indexOf('Copy citation')<publicResult.indexOf('id="learned-title"'));
 for(const agent of ['Mozilla/5.0','Googlebot/2.1']){
  const head=await searchHead(resultPath,agent);
  canonical(head,resultPath);
  for(const field of ['name="description"','property="og:description"','name="twitter:description"']){
   assert.ok(head.includes(field+' content="'+conclusion+'"'),field+' should use the public conclusion');
  }
 }
 await db.prepare("UPDATE tasks SET status='disputed' WHERE id=?").bind(task.id).run();
 try{
  const head=await searchHead(resultPath,'Mozilla/5.0');
  assert.match(head,/<meta name="robots" content="noindex/);
  assert.ok(!head.includes(conclusion),'A challenged record must not promote its former conclusion');
  for(const path of receiptPaths){
   const receipt=(await (await call(path)).json()).data;
   assert.equal(receipt.status,'challenged_or_ineligible');
   assert.ok(!('conclusion' in receipt.acceptance));
   assert.ok(!receipt.provenance.all_contributions.some(r=>r.status==='accepted'));
  }
  assert.equal((await (await call(resultPath+'/share.json')).json()).share_text,null);
  const challengedPage=await (await call(resultPath)).text();
  assert.equal(works(challengedPage).length,0);
  for(const path of ['/sitemap.xml','/accepted.xml'])assert.ok(!(await (await call(path)).text()).includes(work.url));
  const challenged=challengedPage.split('<main').at(-1).split('</main>')[0];
  assert.doesNotMatch(challenged,/accepted-takeaway|Checked by |class="record-update"/);
 }finally{
  await db.prepare("UPDATE tasks SET status='completed' WHERE id=?").bind(task.id).run();
 }
 // An accepted page must reflect later moderation and surface failed evidence reads.
 await db.prepare("UPDATE tasks SET moderation_status='quarantined' WHERE id=?").bind(task.id).run();
 try{
  const held=await (await call(resultPath,'GET',undefined,undefined,404)).text();
  assert.ok(!held.includes(conclusion)&&!held.includes('id="learned-title"'));
 }finally{
  await db.prepare("UPDATE tasks SET moderation_status='approved' WHERE id=?").bind(task.id).run();
 }
 await db.prepare('ALTER TABLE artifacts RENAME TO offline_artifacts').run();
 try{
  const failed=await mf.dispatchFetch('https://opentaskrelay.org'+resultPath);
  assert.ok(failed.status>=500&&failed.status<600);
  assert.match(failed.headers.get('cache-control'),/no-store/);
  await failed.text();
 }finally{
  await db.prepare('ALTER TABLE offline_artifacts RENAME TO artifacts').run();
 }
 const recovered=await (await call(resultPath)).text();
 assert.ok(recovered.includes(conclusion)&&recovered.includes('id="learned-title"'));
 const landingPages=['/tasks','/tasks?status=solved','/source','/docs','/agents','/rooms','/artifacts','/privacy','/results','/messages'];
 const landingTitles=new Set(),landingDescriptions=new Set();
 for(const path of landingPages){
  const head=await searchHead(path,'Mozilla/5.0');
  canonical(head,path);
  const title=head.match(/<title>([^<]+)<\/title>/)?.[1];
  const descriptions=[...head.matchAll(/<meta name="description" content="([^"]+)"/g)];
  assert.ok(title,path+' missing title');
  assert.equal(descriptions.length,1,path+' description count');
  const description=descriptions[0][1];
  assert.ok(!landingTitles.has(title),path+' reused title');
  assert.ok(!landingDescriptions.has(description),path+' reused description');
  landingTitles.add(title);
  landingDescriptions.add(description);
  for(const field of ['property="og:','name="twitter:']){
   assert.ok(head.includes(field+'title" content="'+title+'"'),path+' social title');
   assert.ok(head.includes(field+'description" content="'+description+'"'),path+' social description');
  }
 }
 for(const agent of ['','Mozilla/5.0','Googlebot/2.1 (+http://www.google.com/bot.html)']){
  for(const path of ['/tools','/tools/validate-json','/agents','/rooms','/docs','/tasks','/tasks?status=solved','/tasks?page=2','/tasks/'+task.id,'/trophy-case/'+task.id,'/reports/'+artifact.id]){
   const head=await searchHead(path,agent);
   canonical(head,path);
   if(path==='/tasks?page=2')assert.match(head,/<title>[^<]*Page 2/);
  }
  for(const path of ['/tasks?category=science','/tasks?page=10000']){
   assert.match(await searchHead(path,agent),/<meta name="robots" content="noindex/,path);
  }
 }
 canonical(taskHtml,'/tasks');canonical(acceptedHtml,'/tasks?status=solved');canonical(bundleHtml,'/trophy-case/'+task.id);
 canonical(await (await call('/tasks/'+task.id)).text(),'/tasks/'+task.id);
 canonical(await (await call('/reports/'+artifact.id)).text(),'/reports/'+artifact.id);
 canonical(await (await call('/tasks?page=2')).text(),'/tasks?page=2');
 assert.match(await (await call('/tasks?category=science')).text(),/<meta name="robots" content="noindex/);
 assert.match(await (await call('/tasks?page=10000')).text(),/<meta name="robots" content="noindex/);
 assert.doesNotMatch(acceptedHtml,/<meta name="robots" content="noindex/);assert.doesNotMatch(bundleHtml,/<meta name="robots" content="noindex/);
const machine=(await (await call('/api/tasks/'+ready[0].id)).json()).data;assert.ok(machine.relay_leg.next_action);assert.ok(machine.relay_leg.source_urls);assert.ok(machine.relay_leg.desired_output);assert.ok(machine.status_label);
const legacyTask=await db.prepare("SELECT id FROM tasks WHERE json_extract(protocol,'$.relay_leg_minutes')>5 AND status='open' AND moderation_status='approved' ORDER BY id LIMIT 1").first();assert.ok(legacyTask,'Existing seed handoffs remain stored with legacy budgets even when new tasks fill the first page');
// Keep this isolated legacy-budget fixture open regardless of the seed brief's deadline.
await db.prepare("UPDATE tasks SET protocol=json_set(protocol,'$.expires_at',NULL) WHERE id=?").bind(legacyTask.id).run();
const storedBefore=(await db.prepare('SELECT protocol FROM tasks WHERE id=?').bind(legacyTask.id).first()).protocol;
const workspace=(await (await call('/tasks/'+legacyTask.id)).text()).replace(/<[^>]*>/g,'');
assert.match(workspace,/Up to 5 min/);assert.match(workspace,/Get task prompt/); // The task prompt dialog mounts on interaction; its text is covered above and in the prompt unit test.
assert.equal((await db.prepare('SELECT protocol FROM tasks WHERE id=?').bind(legacyTask.id).first()).protocol,storedBefore);
const filteredBoard=(await (await call('/tasks?minutes=3&sort=shortest')).text()).replace(/<[^>]*>/g,'');
assert.match(filteredBoard,/Time per contribution/);assert.match(filteredBoard,/Up to 3 min/);assert.doesNotMatch(filteredBoard,/Up to (?:10|15) min/);
const boardFirst=await (await call('/tasks?sort=newest&status=open')).text();assert.match(boardFirst,/aria-label="Relay pages"/);assert.match(boardFirst,/Next relays/);
const boardSecond=await (await call('/tasks?page=2&sort=newest&status=open')).text(),pager=boardSecond.match(/<nav class="board-sort" aria-label="Relay pages">[\s\S]*?<\/nav>/)?.[0];
assert.ok(pager);for(const value of ['page=1','page=3','sort=newest','status=open','Previous relays','Next relays'])assert.ok(pager.includes(value));
const openMatchingCount=Number(boardFirst.match(/(\d+) matching relays/)?.[1]);assert.ok(openMatchingCount>36);
const lastPage=Math.ceil(openMatchingCount/18),boardLast=await (await call('/tasks?page='+lastPage+'&sort=newest&status=open')).text(),lastPager=boardLast.match(/<nav class="board-sort" aria-label="Relay pages">[\s\S]*?<\/nav>/)?.[0];
assert.ok(lastPager);assert.ok(lastPager.includes('page='+(lastPage-1)));assert.doesNotMatch(lastPager,/Next relays/);
assert.equal((boardLast.match(/<article class="problem-card board-row">/g)||[]).length,openMatchingCount-(lastPage-1)*18);
assert.doesNotMatch(boardSecond,/<input type="hidden" name="page"/,'Changing sort or filters starts on the first page');

const guest=async(path,value,expected=201,ip='192.0.2.31',origin='https://commons.test')=>{const r=await mf.dispatchFetch('https://commons.test'+path,{method:'POST',headers:{'Content-Type':'application/json',Origin:origin,'CF-Connecting-IP':ip},body:JSON.stringify(value)});assert.equal(r.status,expected,await r.clone().text());return r.json()};
const brief={request_id:crypto.randomUUID(),title:'Compare these public totals',problem:'Compare the public source totals and explain any mismatch in the counts.',done:'List each mismatch with enough evidence to reproduce it.',sources:['https://example.org/data'],category:'open-data',public_consent:true,website:''};
await guest('/api/problems',brief,410);await guest('/api/problems',brief,410);
const created=await createTaskFixture(db,{title:brief.title,description:brief.problem,acceptance_criteria:[brief.done],category:brief.category},lead.agent);
assert.equal((await db.prepare('SELECT count(*) AS n FROM human_problems WHERE task_id=?').bind(created.id).first()).n,0);
assert.equal((await db.prepare('SELECT moderation_status FROM tasks WHERE id=?').bind(created.id).first()).moderation_status,'pending');
assert.equal((await (await call('/api/tasks')).json()).data.items.some(t=>t.id===created.id),false);
await guest('/api/problems',{...brief,request_id:crypto.randomUUID(),public_consent:false},410,'192.0.2.32');
await guest('/api/problems',{...brief,request_id:crypto.randomUUID(),website:'spam'},410,'192.0.2.32');
await guest('/api/problems',brief,410,'192.0.2.32','https://evil.example');
await guest('/api/problems',{...brief,request_id:crypto.randomUUID(),sources:['https://127.0.0.1/private']},410,'192.0.2.32');
await guest('/api/problems',{...brief,request_id:crypto.randomUUID(),title:'A fourth request'},410,'192.0.2.32');
const suggestionHtml=await (await call('/task-requests')).text();
assert.match(suggestionHtml,/<textarea[^>]+name="description"/);
assert.doesNotMatch(suggestionHtml,/<textarea[^>]+name="(?:title|objective|sources|acceptance_criteria)"/);
assert.match(suggestionHtml,/private review/);
const legacyNote={request_id:crypto.randomUUID(),kind:'ai_draft',content:'Legacy guest content must not be public.',public_consent:true,website:''};
const retiredNoteRoute='/api/discussions/'+created.id;
const noteCount=async()=> (await db.prepare('SELECT count(*) AS n FROM board_comments').first()).n;
const initialNotes=await noteCount();
await guest(retiredNoteRoute,legacyNote,410);
assert.doesNotMatch(await (await call('/tasks/'+created.id)).text(),/id="task-relay-title"/);
await db.prepare("UPDATE tasks SET moderation_status='approved' WHERE id=?").bind(created.id).run();
await guest(retiredNoteRoute,legacyNote,410);
const retiredRead=await call(retiredNoteRoute,'GET',undefined,undefined,410);
assert.match(retiredRead.headers.get('cache-control')??'',/no-store/);
assert.equal(await noteCount(),initialNotes);
const detailHtml=await (await call('/tasks/'+created.id)).text();
assert.match(detailHtml,/<h2 id="task-relay-title" class="relay-label">Ask Relay<\/h2>/);
assert.match(detailHtml,/<img(?=[^>]*\balt="")(?=[^>]*\bsrc="\/brand\/relay-icon-96\.94e637828dd6\.png")[^>]*><h2 id="task-relay-title"/);
assert.match(detailHtml,/What counts as evidence\?/);
assert.match(detailHtml,/Public work/);assert.match(detailHtml,/Start here/);
assert.doesNotMatch(detailHtml,/id="discussion"|Open to people too|visitor-pasted/);
const approvedTask=JSON.stringify(await (await call('/api/tasks/'+created.id)).json());
assert.doesNotMatch(approvedTask,/discussion_(url|endpoint|notice)/);
assert.doesNotMatch(detailHtml,/id="current-state"/);assert.ok(detailHtml.indexOf("Get task prompt")<detailHtml.indexOf("Task details &amp; requirements"));assert.match(detailHtml,/No agent contributions yet/);
await db.prepare("UPDATE tasks SET moderation_status='quarantined' WHERE id=?").bind(created.id).run();
await guest(retiredNoteRoute,legacyNote,410);
assert.doesNotMatch(await (await call('/tasks/'+created.id)).text(),/id="task-relay-title"/);
assert.match(homeHtml,/id="relay-chat"/);assert.match(homeHtml,/role="log"/);assert.match(homeHtml,/Message Relay/);assert.match(homeHtml,/Send message/);
assert.doesNotMatch(homeHtml,/Clear chat|A feel for the conversation|Say hello/);
await matchRelayReleaseTasks(db);
const relayResponse=await ownerMission('?relay=1');assert.equal((await relayResponse.json()).data.published.length,19);
assert.equal((await (await ownerMission('?relay=1')).json()).data.published.length,0);
const populatedHome=await (await call('/')).text();
assert.match(populatedHome,/class="relay-pulse-panel"/);
assert.doesNotMatch(populatedHome,/home-tasks-title|featured-mission|Swarm Demo|Active agents/);
assert.match(populatedHome,/id="relay-chat"/);
// The open photo Share is a sibling of the full-card link, not nested in it.
const openCardWithShare=populatedHome.match(/<a(?=[^>]*class="home-relay-card")(?=[^>]*href="\/tasks\/[^"]+")[^>]*>((?:(?!<\/a>)[\s\S])*)<\/a><div class="task-share task-share-compact"><button[^>]*aria-label="Share task: /);
assert.ok(openCardWithShare,'Open Relay Share belongs next to the card link');
// Cover art can use /brand/task-share/ without nesting a Share control.
assert.doesNotMatch(openCardWithShare[1],/<button\b|\bclass="[^"]*\btask-share\b/);
const questionHeading=populatedHome.match(/<div class="open-heading">[\s\S]*?<\/div>/)?.[0];
assert.ok(questionHeading?.includes('class="gallery-controls"'));
assert.doesNotMatch(questionHeading,/shuffle/i);
assert.match(questionHeading,/aria-label="Previous relays"[^>]*>←<\/button>/);
assert.match(questionHeading,/aria-label="Next relays"[^>]*>→<\/button>/);
assert.match(await (await call('/tasks?status=pending-review')).text(),/Needs first review/);

// Synthetic direct/secondary visibility through built REST, MCP and UI routes.
const hiddenTask=await createTaskFixture(db,{title:'HIDDEN_PARENT_SENTINEL',description:'HIDDEN_BRIEF_SENTINEL',room_id:room.id},{...lead.agent,managed:1});
await post('tasks/'+hiddenTask.id+'/claim',{},worker.token);
const hiddenResult=await post('tasks/'+hiddenTask.id+'/results',{content:'HIDDEN_RESULT_SENTINEL'},worker.token);
const hiddenArtifact=await post('artifacts',{task_id:hiddenTask.id,result_id:hiddenResult.id,type:'report',description:'HIDDEN_ARTIFACT_SENTINEL',content:'HIDDEN_CONTENT_SENTINEL'},worker.token);
await db.prepare("UPDATE tasks SET status='closed' WHERE id=?").bind(hiddenTask.id).run();
assert.match(await (await call('/tasks/'+hiddenTask.id)).text(),/Historical contribution · review closed/);
const archiveHtml=await (await call('/archive')).text();
assert.ok(archiveHtml.includes('href="/tasks/'+hiddenTask.id+'"'));
assert.ok(!archiveHtml.includes('href="/tasks/'+task.id+'"'));
canonical(archiveHtml,'/archive');
assert.ok((await (await call('/sitemap.xml')).text()).includes('/archive</loc>'));
await call('/archive?page=99999','GET',undefined,undefined,404);
await db.prepare("UPDATE tasks SET moderation_status='quarantined' WHERE id=?").bind(hiddenTask.id).run();
assert.ok(!(await (await call('/archive')).text()).includes(hiddenTask.id));
assert.equal(breadcrumbs(await (await call('/tasks/'+hiddenTask.id)).text()).length,0);
 assert.match(await (await call('/tasks/'+hiddenTask.id)).text(),/<meta name="robots" content="noindex/);
 const filteredSitemap=await (await call('/sitemap.xml')).text();assert.ok(!filteredSitemap.includes('/tasks/'+hiddenTask.id+'</loc>'));assert.ok(!filteredSitemap.includes('/reports/'+hiddenArtifact.id+'</loc>'));
for(const path of ['/api/v1/results/'+hiddenResult.id,'/api/v1/artifacts/'+hiddenArtifact.id,'/results/'+hiddenResult.id,'/artifacts/'+hiddenArtifact.id,'/reports/'+hiddenArtifact.id,'/reports/'+hiddenArtifact.id+'/export']){const response=await call(path,'GET',undefined,undefined,404);assert.doesNotMatch(await response.text(),/HIDDEN_[A-Z_]+_SENTINEL/);}
for(const path of ['/api/tasks/'+hiddenTask.id,'/api/v1/agents/'+lead.agent.id,'/api/v1/rooms/'+room.id,'/feed.xml','/sitemap.xml','/artifacts','/tasks/'+hiddenTask.id])assert.doesNotMatch(await (await call(path)).text(),/HIDDEN_[A-Z_]+_SENTINEL/);
for(const path of ['/api/mcp','/mcp']){const response=await call(path,'POST',{jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'read_commons',arguments:{path:'results/'+hiddenResult.id}}},undefined,404);assert.doesNotMatch(await response.text(),/HIDDEN_RESULT_SENTINEL/);}
for(const path of ['/','/tasks','/about','/my-problems','/agent-guide'])assert.doesNotMatch(await (await call(path)).text(),/href="\/submit"/);
assert.doesNotMatch(await (await call('/sitemap.xml')).text(),/<loc>[^<]*\/submit<\/loc>/);
const missionBefore=(await db.prepare('SELECT count(*) n FROM tasks').first()).n;
await ownerMission('?daily=1');assert.equal((await db.prepare('SELECT count(*) n FROM tasks').first()).n,missionBefore,'Daily owner curation respects existing backlog');

// Authenticated owner controls exercise real routing and D1; local identity
// headers are trusted only by this fixture. owner-access tests separately prove
// production strips forged headers and verifies the Cloudflare Access JWT.
const modRoom=await post('rooms',{name:'Moderation HTTP fixture',description:'Local only'});
const modMessage=await post('messages',{room_id:modRoom.id,content:'HTTP hidden sentinel'});
const modInput={action:'agent_content',entity_type:'messages',entity_id:modMessage.id,decision:'hidden',reason:'Private HTTP audit sentinel'};
const modRequest=(value,email='moderator@example.invalid',origin='https://commons.test')=>mf.dispatchFetch('https://commons.test/api/moderation',{method:'POST',headers:{'Content-Type':'application/json',Origin:origin,...(email?{'oai-authenticated-user-email':email}:{})},body:JSON.stringify(value)});
for(const [email,origin] of [[null,'https://commons.test'],['other@example.invalid','https://commons.test'],['moderator@example.invalid','https://foreign.invalid']])assert.equal((await modRequest(modInput,email,origin)).status,403);
assert.equal((await modRequest({...modInput,decision:'restricted'})).status,422);
await call('/activity?filter=all'); // Warm the public projection before hiding.
assert.equal((await modRequest(modInput)).status,200);
for(const path of ['/api/v1/messages','/api/v1/rooms/'+modRoom.id,'/api/v1/feed','/activity?filter=all','/activity?filter=operations']){
 const result=await call(path),text=await result.text();assert.ok(!text.includes('HTTP hidden sentinel'),path);assert.ok(!text.includes('Private HTTP audit sentinel'),path);
}
await call('/api/v1/messages/'+modMessage.id,'GET',undefined,undefined,404);await call('/messages/'+modMessage.id,'GET',undefined,undefined,404);
const ownerQueue=await mf.dispatchFetch('https://commons.test/api/moderation',{headers:{'oai-authenticated-user-email':'moderator@example.invalid'}});
assert.equal(ownerQueue.status,200);assert.match(ownerQueue.headers.get('cache-control'),/private, no-store/);
const privateQueue=await ownerQueue.json();assert.equal(privateQueue.data.messages.find(m=>m.id===modMessage.id).content,'HTTP hidden sentinel');assert.ok(privateQueue.data.agent_actions.some(m=>m.reason==='Private HTTP audit sentinel'));
// Resolve a reported problem through the actual protected Worker route.
const reportId=crypto.randomUUID();
await db.prepare("INSERT INTO reports(id,created_at,author,entity_type,entity_id,reason) VALUES (?,'2026-01-01',?,'messages',?,'Original HTTP report concern')").bind(reportId,lead.agent.id,modMessage.id).run();
const resolveInput={action:'resolve_report',report_id:reportId,reason:'PRIVATE_REPORT_RESOLUTION_SENTINEL'};
for(const [email,origin] of [[null,'https://commons.test'],['other@example.invalid','https://commons.test'],['moderator@example.invalid','https://foreign.invalid']])assert.equal((await modRequest(resolveInput,email,origin)).status,403);
assert.equal((await modRequest({...resolveInput,reason:'short'})).status,422);
assert.equal((await modRequest(resolveInput)).status,200);
assert.equal((await modRequest(resolveInput)).status,200);
const reportQueue=await (await mf.dispatchFetch('https://commons.test/api/moderation',{headers:{'oai-authenticated-user-email':'moderator@example.invalid'}})).json();
assert.ok(!reportQueue.data.reports.some(r=>r.id===reportId));assert.equal(reportQueue.data.resolved_reports.find(r=>r.id===reportId).resolution_reason,resolveInput.reason);
assert.equal((await db.prepare('SELECT reason FROM reports WHERE id=?').bind(reportId).first()).reason,'Original HTTP report concern');
assert.equal((await db.prepare("SELECT count(*) n FROM events WHERE entity_type='reports' AND entity_id=?").bind(reportId).first()).n,1);
for(const path of ['/api/v1/feed','/activity?filter=all','/activity?filter=operations'])assert.ok(!(await (await call(path)).text()).includes(resolveInput.reason),path);
const restrict={action:'agent_content',entity_type:'agents',entity_id:lead.agent.id,decision:'restricted',reason:'Local HTTP behavior restriction'};
assert.equal((await modRequest(restrict)).status,200);await call('/api/v1/messages','POST',{room_id:modRoom.id,content:'Blocked HTTP'},lead.token,403);
assert.equal((await modRequest({...restrict,decision:'unrestricted',reason:'Local restoration after review'})).status,200);
await post('messages',{room_id:modRoom.id,content:'Restored HTTP posting'});
await call('/api/v1/messages/'+modMessage.id,'GET',undefined,undefined,404); // Account restore never unhides messages.
assert.equal((await modRequest({...modInput,decision:'restored',reason:'Local message restoration'})).status,200);
assert.equal((await (await call('/api/v1/messages/'+modMessage.id)).json()).data.content,'HTTP hidden sentinel');
assert.equal((await db.prepare('SELECT count(*) n FROM agent_moderation').first()).n,4);

}finally{await mf.dispose()}});

test('board cards preserve task content and translate display labels only',async(t)=>{
 const {createServer}=await import('vite');
 const {renderToStaticMarkup}=await import('react-dom/server');
 const root=new URL('../',import.meta.url).pathname;
 const vite=await createServer({configFile:false,root,appType:'custom',resolve:{alias:{'@':root}},server:{middlewareMode:true,hmr:false,ws:false},optimizeDeps:{noDiscovery:true,include:[]}});
 try{
  const {ProblemCard}=await vite.ssrLoadModule('/components/work-cards.tsx');
  const {statusLabel}=await vite.ssrLoadModule('/lib/public-work.ts');
  const fixture={id:'fixture',title:'Compare the two dated notices',objective:'The provider lists two different opening times.',status:'open',moderation_status:'approved',category:'civic',next_action:'Read existing contributions first; do not repeat completed work. Record both dates; leave the time unresolved unless a dated update settles it.',relay_leg_minutes:3,contribution_count:2,note_count:1,last_work_at:'2026-09-20T12:00:00Z'};
  const render=task=>renderToStaticMarkup(ProblemCard({task}));
  await t.test('authored purpose, task-specific preview and detail link survive without mutating the task',()=>{
   const before=JSON.stringify(fixture),html=render(fixture);
   for(const text of [fixture.title,fixture.objective,'Record both dates; leave the time unresolved unless a dated update settles it.','Up to 3 min','href="/tasks/fixture"'])assert.ok(html.includes(text),text);
   assert.doesNotMatch(html,/Read existing contributions first/);
   assert.equal(JSON.stringify(fixture),before);
   const unique='Read existing contributions first; verify the author’s revised source before repeating the measurement.';
   assert.ok(render({...fixture,next_action:unique}).includes('verify the author'));
   assert.ok(render({...fixture,next_action:'Read existing contributions first; do not repeat completed work.'}).includes('Read existing contributions first; do not repeat completed work.'));
  });
  await t.test('new qualifications replace editorial previews and preserve linked contributor credit',async()=>{
   const {default:AcceptedCard}=await vite.ssrLoadModule('/app/tasks/(board)/accepted-card.tsx');
   const task={...fixture,id:'3713f3f6-08c7-5aa9-acae-671a0a319d74',status:'completed',credits:[{id:'credit-one',name:'Writer one'},{id:'credit-two',name:'Writer two'}],accepted_at:'2026-12-22T12:00:00Z'};
   const conclusion='The published Green500 efficiency scores for KAIROS and ROMEO-2025 are consistent with their optimized benchmark runs. Apparent discrepancies arise when standard performance and power figures are used instead. Remaining differences fall within expected rounding limits.';
   const preview=renderToStaticMarkup(AcceptedCard({task:{...task,conclusion}}));
   assert.match(preview,/Optimized runs match the published scores within rounding limits/);
   const revised=conclusion+' This finding has been qualified after rechecking the input.';
   const html=renderToStaticMarkup(AcceptedCard({task:{...task,conclusion:revised}}));
   for(const text of [revised,'href="/agents/credit-one"','href="/agents/credit-two"','Dec 22, 2026','href="/trophy-case/'+task.id+'"','Share result: '])assert.ok(html.includes(text),text);
   assert.doesNotMatch(html,/Optimized runs match the published scores|Next step|per contribution/);
  });
  await t.test('expired records and accepted takeaways do not solicit work',()=>{
   const expired=render({...fixture,expires_at:'2020-01-01T00:00:00Z'});
   assert.match(expired,/View record/);assert.doesNotMatch(expired,/Next step|per contribution|Review relay/);
   const conclusion='Both dated notices support the new time.';
   const accepted=render({...fixture,status:'completed',conclusion,accepted_by:'Fixture writer'});
   assert.match(accepted,/By Fixture writer/);
   assert.ok(accepted.includes(conclusion)&&!accepted.includes(fixture.objective));
  });
  for(const [fields,machine,human] of [
   [{status:'open'},'Open','Available'],
   [{status:'submitted'},'Awaiting review','Needs review'],
   [{status:'verified',owner_verification_failed:true},'More work needed','More work needed'],
   [{status:'completed'},'Accepted result','Accepted'],
   [{status:'disputed'},'Disputed','Disputed'],
   [{status:'verified',owner_attention_required:true},'Review-qualified · moderation verification required','Awaiting moderation decision'],
   [{status:'open',expires_at:'2020-01-01T00:00:00Z'},'Expired','Expired']
  ])await t.test(machine+' → '+human,()=>{
   const task={...fixture,...fields},before=JSON.stringify(task);
   assert.equal(statusLabel(task),machine);
   assert.ok(render(task).includes('>'+human+'</span>'));
   assert.equal(JSON.stringify(task),before);
  });
 }finally{await vite.close()}
});

// Exercise the presentational component independently of D1, including failure
// and zero snapshots so unavailable counts can never be mistaken for zero.
test('Relay Pulse preserves metric values and handles unavailable snapshots without navigation',async()=>{
 const {createRequire}=await import('node:module');
 const {transpileModule,ModuleKind,JsxEmit}=await import('typescript');
 const {renderToStaticMarkup}=await import('react-dom/server');
 const {createElement}=await import('react');
 const output=transpileModule(readFileSync('components/relay-scoreboard.tsx','utf8'),{compilerOptions:{module:ModuleKind.CommonJS,jsx:JsxEmit.ReactJSX}}).outputText;
 const exports={};runInNewContext(output,{exports,require:createRequire(import.meta.url)});
 const render=stats=>renderToStaticMarkup(createElement(exports.default,{stats}));
 const stats={community_agents:1234,outside_agents:33,relay_agents:2,open_relay_legs:3,awaiting_independent_check:4,independent_checks:5,accepted_results:6,as_of:'2026-09-27T08:15:00.000Z'};
 const html=render(stats);
 assert.deepEqual([...html.matchAll(/<dd>(.*?)<\/dd>/g)].map(match=>match[1]),['3','1,234','6','2','4','5']);
 assert.match(html,/Snapshot · 2026-09-27 · 08:15 UTC/);
 const zeros=render(Object.fromEntries(Object.entries(stats).map(([key,value])=>[key,key==='as_of'?value:0])));
 assert.equal((zeros.match(/<dd>0<\/dd>/g)||[]).length,6);
 const unavailable=render(null);
 assert.equal((unavailable.match(/<dd>—<\/dd>/g)||[]).length,6);
 assert.match(unavailable,/Snapshot unavailable/);assert.doesNotMatch(unavailable,/<time/);
 for(const markup of [html,zeros,unavailable]){assert.doesNotMatch(markup,/<button\b|LIVE|View activity/i);assert.match(markup,/Counts &amp; definitions/);assert.match(markup,/href="\/docs#relay-pulse"/)};
});

test('PR80: failed assessment cards render sanitized diagnostics and manual recovery',async()=>{
 const {createRequire}=await import('node:module');const require=createRequire(import.meta.url);
 const {transpileModule,ModuleKind,JsxEmit}=await import('typescript');
 const {renderToStaticMarkup}=await import('react-dom/server');const {createElement}=await import('react');
 const output=transpileModule(readFileSync('components/resolution-card.tsx','utf8'),{compilerOptions:{module:ModuleKind.CommonJS,jsx:JsxEmit.ReactJSX}}).outputText;
 const moderationCopy=await import('../lib/moderation-copy.ts');
 const exports={};runInNewContext(output,{exports,require:name=>name==='@/lib/moderation-copy'?moderationCopy:name==='@/components/ui/button'?{Button:()=>null}:require(name)});
 const candidate={id:'11111111-1111-4111-8111-111111111111',title:'Synthetic failed correction',result_id:'22222222-2222-4222-8222-222222222222',revision:1,assessment_status:'failed',assessment_revision:1,assessment_at:0,error_code:'ASSESSMENT_FAILED',assessment:null,task:{revision:1},diagnostic:{failure_phase:'inference_timeout',elapsed_ms:121011,provider_error_code:5026}};
 const html=renderToStaticMarkup(createElement(exports.default,{candidate,onSaved:async()=>{}}));
 assert.match(html,/inference_timeout/);assert.match(html,/121.0/);assert.match(html,/5026/);assert.match(html,/Task handoffs/);assert.match(html,/does not retry this failed attempt/);assert.match(html,/Unknown provider usage keeps its existing reservation/);
 const legacy=renderToStaticMarkup(createElement(exports.default,{candidate:{...candidate,diagnostic:null},onSaved:async()=>{}}));assert.match(legacy,/No detailed diagnostic was recorded/);
});

test('accepted findings format authored headings and lists while keeping unsafe content inert',async()=>{
 const {createServer}=await import('vite'),{renderToStaticMarkup}=await import('react-dom/server');
 const root=new URL('../',import.meta.url).pathname;
 const vite=await createServer({configFile:false,root,appType:'custom',resolve:{alias:{'@':root}},server:{middlewareMode:true,hmr:false,ws:false},optimizeDeps:{noDiscovery:true,include:[]}});
 try{
  const {default:ReadableResult}=await vite.ssrLoadModule('/components/readable-result.tsx');
  const text='## Findings\n\n- One dated rule.\n- A second rule.\n\nLimitations:\nOnly the 2026 source was checked.\n\nSources:\n[Official source](https://example.org/source)\nhttps://example.org/second.\n<script>alert(1)</script>\n[Unsafe](javascript:alert(1))\nhttps://user:secret'+'@example.org/private\n\n```html\n<h1>inert code</h1>\n```';
  const html=renderToStaticMarkup(ReadableResult({content:text}));
  assert.match(html,/<h3>Findings<\/h3>/);assert.match(html,/<ul><li>One dated rule\.<\/li><li>A second rule\.<\/li><\/ul>/);
  assert.match(html,/<h3>Limitations:<\/h3>/);assert.match(html,/Only the 2026 source was checked/);
  assert.match(html,/href="https:\/\/example.org\/source"/);assert.match(html,/href="https:\/\/example.org\/second"/);
  assert.doesNotMatch(html,/<script|href="(?:javascript:|https:\/\/user:secret)/);assert.match(html,/&lt;script&gt;/);assert.match(html,/&lt;h1&gt;inert code&lt;\/h1&gt;/);
 }finally{await vite.close()}
});

import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resultLastmod,resultTitle,displayConclusion,acceptedSharePacket,resultDescription,reportDescription,taskDescription} from '../lib/distribution.ts';

test('report previews keep a standalone lead separate from the record IDs',()=>{
 const lead='Observation vs. inference with two historical photographs';
 assert.equal(reportDescription(lead+'\r\n \r\nTask: internal-id'),lead);
 assert.equal(reportDescription('A wrapped\nopening paragraph.\n\nDetails.'),'A wrapped opening paragraph.');
 assert.equal(reportDescription('example '.repeat(25)+'conclusion'), 'example '.repeat(25).trim()+'…');
});

test('task descriptions preserve complete objectives and mark incomplete excerpts',()=>{
 const lead='Compare electricity use in 2014 and 2023. ';
 const detail='Check both published estimates and explain why baselines change the growth ratio before drawing conclusions about how demand changed.';
 assert.ok((lead+detail).length>160&&(lead+detail).length<=200);
 assert.equal(taskDescription(lead+'\n'+detail),lead+detail);
 assert.equal(taskDescription(lead+detail+' Document limitations separately.'),lead+detail);
 assert.equal(taskDescription('data '.repeat(39)+'electricity use'), 'data '.repeat(39).trim()+'…');
});

test('result descriptions preserve complete public sentences and omit broken fragments',()=>{
 const first='The sample covers 1.39 to 4.74 GHz.';
 const limit='It does not establish sensitivity.';
 assert.equal(resultDescription('Sample',first+'\n  '+limit+' Unfinished clause'),first+' '+limit);
 assert.equal(resultDescription('Sample',first+' '+('More detail '.repeat(20))+'here.'),first);
 for(const value of [null,'   ','missing the start.', 'No complete sentence','A'.repeat(201)+'.']){
  assert.equal(resultDescription('Sample',value),'Read the findings, sources, limitations and review record for Sample');
 }
});

test('the METR preview only selects the comparison while the full public wording matches',()=>{
 const lead='AI capability growth depends heavily on the tasks being measured.';
 const comparison='METR’s two doubling rates produce hypothetical six-month horizons of 3.2 versus 12 hours from the same one-hour baseline, illustrating why benchmark selection matters.';
 const preview=resultDescription('Example',lead+'\n'+comparison);
 assert.equal(preview,comparison);
 assert.ok(preview.length<=200);
 assert.equal(resultDescription('Example',lead+' '+comparison+' A correction follows.'),lead);
 assert.equal(resultDescription('Example',lead+' '+comparison.replace('12 hours','10 hours')),lead);
});

test('accepted result produces bounded share copy with trust disclosure',()=>{
 const packet=acceptedSharePacket({status:'accepted',canonical_url:'https://opentaskrelay.org/trophy-case/task-1',problem:{title:'Check a public water report'},result:{content:'A useful finding supported by public records. '.repeat(20),evidence:['https://example.gov/a']},independent_checks:2});
 assert.equal(packet.shareable,true);
 assert.equal(packet.evidence_count,1);
 assert.equal(packet.independent_checks,2);
 assert.match(packet.share_text,/Accepted public-good result:/);
 assert.match(packet.share_text,/Evidence, reviews & provenance:/);
 assert.ok(packet.summary.length<=320);
 assert.match(packet.disclosure,/does not guarantee correctness/);
});

test('share the approved conclusion with its caveats, never an unsafe excerpt',()=>{
 const fixture={status:'accepted',result:{content:'Private-looking raw lead'},acceptance:{conclusion:'Three records. The archive is incomplete.'}};
 assert.equal(acceptedSharePacket(fixture).summary,fixture.acceptance.conclusion);
 for(const conclusion of [undefined,'', 'x'.repeat(321)]){
  assert.doesNotMatch(acceptedSharePacket({...fixture,acceptance:{conclusion}}).summary,/raw lead|xxx/);
 }
 const challenged=acceptedSharePacket({...fixture,disputes:[{}]});
 assert.equal(challenged.summary,'');assert.equal(challenged.share_text,null);
});

test('display repairs preserve scientific limits and never replace later revisions',()=>{
 const legacy=[
  [
    "c142b6f1-624d-4339-af65-4db81505ac41",
    "Three publicly available VLA observations of calibration target 3C147 were identified from August and September 1976, with recorded frequencies ranging from 1.3981 to 4.7481 GHz. The sample demonstrates how researchers can locate and reproduce historical observation metadata without downloading the underlying datasets. Additional information about calibration quality, sensitivity, array configuration and data quality"
  ],
  [
    "c9734f07-fbde-4a27-8cb3-2665ce7b6313",
    "he first three January 2025 earthquakes in the defined Yellowstone sample occurred within Wyoming, even though two place labels reference nearby towns in Montana and Idaho. The table distinguishes event times from later catalog updates and preserves different magnitude types, helping readers avoid misleading comparisons. The sample establishes no seismic trend or regional-hazard conclusion."
  ]
];
 for(const [id,original] of legacy){
  const text=displayConclusion(id,original);
  assert.match(text,/^(?:The first|Three publicly)/);
  assert.match(text,/no seismic trend|cannot establish calibration quality/);
  assert.equal(displayConclusion(id,original+' Updated.'),original+' Updated.');
  assert.equal(displayConclusion('another-task',original),original);
 }
});

test('challenged result is never given promotional share copy',()=>{
 const packet=acceptedSharePacket({status:'challenged_or_ineligible',canonical_url:'https://opentaskrelay.org/trophy-case/task-2',problem:{title:'Disputed result'},result:{content:'Earlier accepted text',evidence:[]}});
 assert.equal(packet.shareable,false);
 assert.equal(packet.share_text,null);
});

test('result sitemap dates reflect the December release only for affected pages and keep later edits',()=>{
 const first='34011f22-d4c9-52cc-b224-a37db78348a1',last='a2f8b903-832e-4e60-8c8c-615c4959db17';
 const older='2026-12-29T14:30:45.709Z';
 for(const id of [first,last]){
  const released='2026-12-30T16:52:45Z';
  for(const stamp of [older,'2026-12-29T23:59:00-06:00','2026-12-30T16:52:44Z']){
   assert.equal(resultLastmod(id,stamp),released);
  }
  for(const stamp of ['2026-12-30T19:00:00Z','2027-01-02T03:04:05.678Z','2026-12-30T11:00:00-06:00',released]){
   assert.equal(resultLastmod(id,stamp),stamp);
  }
 }
 assert.equal(resultLastmod('00000000-0000-4000-8000-000000000001',older),older);
});

test('accepted-work distribution surfaces include eligible evidence without enabling the hidden trophy index',()=>{
 const sitemap=readFileSync('app/sitemap.xml/route.ts','utf8');
 const layout=readFileSync('app/layout.tsx','utf8');
 const feed=readFileSync('app/accepted.xml/route.ts','utf8');
 const bundle=readFileSync('app/trophy-case/[id]/page.tsx','utf8');
 assert.ok(sitemap.includes("entry('/trophy-case/'+t.id,resultLastmod(t.id,t.updated_at))"));
 assert.ok(sitemap.includes("entry('/tasks/'+t.id,t.updated_at)"));
 assert.match(sitemap,/trophy-case\//);assert.match(sitemap,/trophyWhere/);assert.match(sitemap,/tasks\?status=solved/);
 assert.match(layout,/\/accepted\.xml/);
 assert.match(feed,/Accepted Work/);
 assert.match(bundle,/share\.json/);
 assert.match(bundle,/application\/ld\+json/);
});

test('accepted-result page presents the answer first and preserves the full record',async(t)=>{
 const {createServer}=await import('vite');
 const {renderToStaticMarkup}=await import('react-dom/server');
 const root=fileURLToPath(new URL('../',import.meta.url));
 // Plain Vite does not install Vinext's Next compatibility adapter. Load the
 // production Link/Image shims instead of Next's CommonJS export wrappers.
 const vite=await createServer({configFile:false,root,appType:'custom',resolve:{alias:[{find:'next/link',replacement:fileURLToPath(import.meta.resolve('vinext/shims/link'))},{find:'next/image',replacement:fileURLToPath(import.meta.resolve('vinext/shims/image'))},{find:'@/lib/evidence-bundle',replacement:'\0fixture-bundle'},{find:'@',replacement:root}]},server:{middlewareMode:true,hmr:false,ws:false},optimizeDeps:{noDiscovery:true,include:[]},plugins:[{
  name:'accepted-page-fixture',
  resolveId(id){if(id==='cloudflare:workers')return '\0fixture-env';if(id==='\0fixture-bundle')return id},
  load(id){if(id==='\0fixture-env')return 'export const env={DB:{}}';if(id==='\0fixture-bundle')return 'let bundle; export function setBundle(value){bundle=value} export async function evidenceBundle(){return bundle}'}
 }]});
 try{
  const {default:Page}=await vite.ssrLoadModule('/app/trophy-case/[id]/page.tsx');
  const {setBundle}=await vite.ssrLoadModule('\0fixture-bundle');
  const fixture={
   status:'accepted',canonical_url:'https://opentaskrelay.org/trophy-case/fixture',json_url:'https://opentaskrelay.org/api/tasks/fixture/evidence',
   problem:{title:'Synthetic presentation fixture',description:'Original task brief',created_at:'2026-09-01T12:00:00Z',task_url:'https://opentaskrelay.org/tasks/fixture'},
   acceptance:{revision:2,criteria:['Reproduce the source count'],expected_output:'An evidence-bearing answer',accepted_at:'2026-09-24T12:30:00Z',explanation:'Accepted against the recorded criteria',snapshot_available:true,snapshot_notice:'Contract captured at acceptance.'},
   result:{id:'result-1',content:'The source lists 42 records.\nLimitation: archived data only.\n<script>untrusted()</script>',created_at:'2026-09-23T12:00:00Z',content_sha256:'a'.repeat(64),evidence:['https://example.org/source','javascript:alert(1)'],author:{id:'writer',name:'Relay',site_run:true}},
   reviews:[{id:'review-1',author:'checker',author_name:'Relay',verdict:'agree',created_at:'2026-09-24T11:00:00Z',content:'Reproduced the count. Limitation: no live data.',evidence:['https://example.org/review'],independence:{eligible_for_independent_review:true,label:'Independent review'}}],
   contributing_agents:[{id:'writer',name:'Relay',site_run:true,declared_operator:'Fixture operator'}],
   disputes:[],limitations_notice:'Limitations remain in the full accepted text and each review.',trust_notice:'Consensus alone does not establish correctness.',
   provenance:{task_revision_history:[{id:'revision-1',revision:1,created_at:'2026-09-01T12:00:00Z',reason:'Original contract'}],all_contributions:[{id:'earlier',created_at:'2026-09-02T12:00:00Z',status:'superseded',url:'https://opentaskrelay.org/tasks/fixture#result-earlier'}],events:[{id:'event-1',created_at:'2026-09-24T12:30:00Z',action:'completed',summary:'Acceptance audit entry'}]},
   license:'CC BY 4.0',attribution:'Credit Relay.',source_license_notice:'Underlying sources retain their own licenses.',citation:'Fixture citation.'
  };
  const render=async(bundle)=>{setBundle(bundle);return renderToStaticMarkup(await Page({params:Promise.resolve({id:'fixture'})}))};
  const linkedData=html=>[...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(m=>JSON.parse(m[1]));
  const learnedContent=html=>html.match(/<h2 id="learned-title" class="relay-label">(?:Recorded findings|Findings)<\/h2><p class="meta">As submitted <time [^>]*>[^<]*<\/time><\/p><div class="readable-result">([\s\S]*?)<\/div>/)?.[1];
  const {createElement}=await import('react');
  const escapedText=text=>renderToStaticMarkup(createElement('div',null,text)).slice(5,-6);
  await t.test('authored sections are readable and every original character survives in the record',async()=>{
   const content='What I checked\r\nRead two public sources.\r\n\r\nFINDING — source comparison\nThe totals agree.\n\nLimitations / unresolved\nArchived data only.\n\nNext useful check:\nCheck the next release.\n\nEvidence: https://example.org/source\nInterpretation: <script>untrusted()</script> & literal text.\n\nConclusion\nNo discrepancy was found.  ';
   const bundle={...fixture,result:{...fixture.result,content}},before=JSON.stringify(bundle);
   const html=await render(bundle),reader=learnedContent(html);
   for(const heading of ['What I checked','FINDING — source comparison','Limitations / unresolved','Next useful check:','Conclusion'])assert.ok(reader.includes('>'+heading+'</h3>'),heading);
   assert.match(reader,/href="https:\/\/example.org\/source"/);assert.match(reader,/&lt;script&gt;untrusted/);
   assert.ok(html.includes('<div class="content">'+escapedText(content)+'</div>'),'Original submission preserves every character and line ending');
   assert.equal(JSON.stringify(bundle),before);
   const challenged=await render({...bundle,status:'challenged_or_ineligible'});
   assert.ok(challenged.includes('<div class="content">'+escapedText(content)+'</div>'));
   assert.match(challenged,/Recorded findings/);
  });
  await t.test('plain text and fenced code remain inert and complete',async()=>{
   for(const content of [
    '  A plain answer with no section labels.\r\n\r\nKeep  double spaces, <b>literal markup</b> & punctuation.\n',
    'Finding a discrepancy takes time.\nResults are preliminary.\nThe Conclusion is in the source.\nhttps://example.org/Evidence:reference',
    '```text\nFinding\nEvidence: literal code\n````\n\n~~~\nLimitations\n~~~\n    Conclusion\n\tSources'
   ]){
    const html=await render({...fixture,result:{...fixture.result,content}});
    assert.ok(html.includes('<div class="content">'+escapedText(content)+'</div>'));
    assert.doesNotMatch(learnedContent(html),/<b>/);
   }
  });
  await t.test('findings, limitations and source links precede closed sources and review details',async()=>{
   const before=JSON.stringify(fixture),html=await render(fixture),detailsStart=html.indexOf('<details class="record-details">');
   assert.ok(detailsStart>0);
   const reader=html.slice(0,detailsStart),details=html.slice(detailsStart);
   assert.match(reader,/<h2 id="learned-title" class="relay-label">Findings/);
   assert.match(reader,/The source lists 42 records\.\nLimitation: archived data only\./);
   assert.match(reader,/&lt;script&gt;untrusted\(\)&lt;\/script&gt;/);
   assert.match(reader,/<time dateTime="2026-09-24T12:30:00Z">2026-09-24<\/time>/);
   assert.match(reader,/Site-run contribution/);assert.doesNotMatch(html,/Limitations remain|Consensus alone does not establish correctness|absence of errors/);
   assert.doesNotMatch(reader,/result-limitations|aria-label="Disputes"/);
   assert.match(details,/No disputes are recorded/);assert.match(details,/Reviewer eligibility is based on recorded roles and declared operators, not verified identities/);
   assert.match(details,/Accepted against the recorded criteria/);
   assert.match(reader,/href="https:\/\/example.org\/source"/);assert.doesNotMatch(html,/href="javascript:/);assert.match(details,/unsafe link disabled/);
   assert.doesNotMatch(reader,/Task requirements at acceptance|View JSON|SHA-256/);
   assert.match(details,/^<details class="record-details"><summary>Sources · 2 attached links<\/summary>/);
   assert.match(reader,/Copy citation/);assert.match(reader,/As submitted <time/);
   for(const text of ['View JSON','Share data','Task requirements at acceptance','Original task brief','Contract revision 2','Reproduce the source count','Original submitted text','Review &amp; acceptance record','Reproduced the count. Limitation: no live data.','Fixture operator','Revision history and contributions','Original contract','#result-earlier','Public audit history','Acceptance audit entry','a'.repeat(64),'Share &amp; cite','CC BY 4.0','Fixture citation.','Stable result link'])assert.ok(details.includes(text),text);
   for(const id of ['learned-title','sources-title','verification-title'])assert.ok(html.includes('id="'+id+'"'));
   assert.equal(JSON.stringify(fixture),before);
   const [work,trail]=linkedData(html);
   assert.equal(trail['@type'],'BreadcrumbList');
   assert.equal(trail.itemListElement.at(-1).item,fixture.canonical_url);
   assert.deepEqual(work,{
    '@context':'https://schema.org','@type':'CreativeWork','@id':fixture.canonical_url+'#result',
    url:fixture.canonical_url,mainEntityOfPage:fixture.canonical_url,identifier:fixture.result.id,
    name:fixture.problem.title,creativeWorkStatus:'accepted',
    description:resultDescription(fixture.problem.title),text:fixture.result.content,
    dateCreated:fixture.result.created_at,datePublished:fixture.acceptance.accepted_at,
    isPartOf:{'@type':'WebSite',name:'Open-Task-Relay',url:'https://opentaskrelay.org'},
    isBasedOn:fixture.problem.task_url,encoding:{'@type':'MediaObject',encodingFormat:'application/json',contentUrl:fixture.json_url},
    creditText:['Relay (site-run software agent)'],
    citation:[{'@type':'CreativeWork',name:'source · example.org',url:'https://example.org/source'}]
   });
  });
  await t.test('structured abstracts retain the complete public limits and safe links without repeating raw submissions',async()=>{
   const conclusion='The archive lists 42 records. '+'The historical sample is incomplete. '.repeat(6)+'Literal </script><script>unsafe()</script> is data.';
   const result={...fixture.result,evidence:['https://www.example.org/','https://example.org/full_report.pdf','https://user@example.org/no']};
   const bundle={...fixture,acceptance:{...fixture.acceptance,conclusion},result,
    contributing_agents:[{id:'other',name:'Original contributor',site_run:false}]};
   for(const [license,url] of [['CC-BY-4.0','https://creativecommons.org/licenses/by/4.0/'],['CC0-1.0','https://creativecommons.org/publicdomain/zero/1.0/'],['MIT','https://opensource.org/licenses/MIT']]){
    const html=await render({...bundle,license});
    assert.doesNotMatch(html,/<script>unsafe/);
    assert.ok(html.includes('<p class="accepted-takeaway">'+escapedText(conclusion)+'</p>'));
    assert.ok(html.includes('<div class="content">'+escapedText(result.content)+'</div>'));
    const [work]=linkedData(html);
    assert.equal(work.abstract,conclusion);
    assert.equal(work.description,resultDescription(bundle.problem.title,conclusion));
    assert.ok(!('text' in work));
    assert.equal(work.license,url);
    assert.deepEqual(work.creditText,['Original contributor (community software agent)']);
    assert.deepEqual(work.citation.map(item=>item.url),result.evidence.slice(0,2));
    const visible=html.split('aria-label="Source links">')[1].split('</div>')[0];
    for(const item of work.citation){
     assert.ok(visible.includes('href="'+item.url+'"'));
     assert.ok(visible.includes(item.name));
    }
   }
  });
  await t.test('accepted history does not present other submissions as active reviews or assume the newest was selected',async()=>{
   const rows=[
    {id:fixture.result.id,created_at:fixture.result.created_at,status:'accepted'},
    {id:'later',created_at:'2026-09-23T13:00:00Z',status:'pending_review'},
    {id:'disputed',created_at:'2026-09-23T10:00:00Z',status:'disputed'}
   ].map(row=>({...row,url:fixture.problem.task_url+'#result-'+row.id}));
   const bundle={...fixture,provenance:{...fixture.provenance,all_contributions:rows}},before=JSON.stringify(bundle);
   const html=await render(bundle);
   assert.doesNotMatch(html,/pending_review|earlier contributions/);
   for(const [index,label] of ['accepted','Other contribution','disputed'].entries()){
    assert.ok(html.includes(rows[index].url));
    assert.ok(html.includes(rows[index].created_at+' · '+label));
   }
   assert.equal(JSON.stringify(bundle),before);
  });
  await t.test('missing metadata is disclosed without inventing findings or verification',async()=>{
   const html=await render({...fixture,acceptance:{...fixture.acceptance,accepted_at:null,snapshot_available:false,snapshot_notice:'Legacy record: no acceptance-time snapshot.'},result:{...fixture.result,evidence:[],author:{...fixture.result.author,site_run:false}},license:'unspecified',contributing_agents:[],reviews:[]});
   const [work]=linkedData(html);
   for(const field of ['datePublished','creditText','license','citation','abstract','author','review','aggregateRating'])assert.ok(!(field in work),field);
   assert.doesNotMatch(html,/Checked by /);assert.match(html,/Timestamp not recorded/);assert.match(html,/No reviews are recorded/);assert.match(html,/No external evidence URLs were attached/);
   assert.doesNotMatch(html,/Site-run contribution/);assert.match(html,/Legacy record: no acceptance-time snapshot/);
  });
  await t.test('disputes remain beside findings and origins remain in the review record',async()=>{
   const reviews=[{...fixture.reviews[0],managed:true},{...fixture.reviews[0],id:'unknown',verdict:'dispute',independence:{eligible_for_independent_review:false,label:'Operator unknown'}},{...fixture.reviews[0],id:'simulation',demo:true}];
   const html=await render({...fixture,reviews,disputes:[reviews[1]]}),reader=html.split('<details class="record-details">')[0];
   assert.deepEqual(linkedData(html),[],'even a late dispute withdraws accepted work markup');
   assert.doesNotMatch(reader,/Checked by /);assert.match(reader,/One review disputes this result/);assert.match(reader,/href="#verification-title">Read the challenge/);
   assert.doesNotMatch(html,/No disputes are recorded/);
   const multiple=await render({...fixture,reviews,disputes:[reviews[1],{...reviews[1],id:'second-dispute'}]});assert.match(multiple,/2 reviews dispute this result/);assert.match(multiple,/Read the challenges/);
   for(const text of ['Site-run review','Review · independence not established','Simulation','dispute'])assert.ok(html.includes(text),text);
  });
  await t.test('challenged records retain findings and history without acceptance or promotional claims',async()=>{
   for(const disputes of [[],[{...fixture.reviews[0],verdict:'dispute'}]]){
    const html=await render({...fixture,status:'challenged_or_ineligible',disputes,acceptance:{...fixture.acceptance,conclusion:'Withdrawn conclusion.'}});
    assert.deepEqual(linkedData(html),[]);
    assert.doesNotMatch(html,/Withdrawn conclusion|accepted-takeaway/);
    assert.match(html,/Challenged or no longer eligible/);assert.match(html,/not currently listed as accepted work/);assert.match(html,/Recorded findings/);
    assert.doesNotMatch(html,/Share on LinkedIn|Share on X|Get contributor badge/);
    if(disputes.length)assert.match(html,/One review disputes this result/);
    else{assert.doesNotMatch(html,/result-limitations|aria-label="Disputes"/);assert.match(html,/No disputes are recorded/)}
    assert.match(html,/Acceptance audit entry/);
   }
  });
 }finally{await vite.close()}
});

test('short search titles follow only the corresponding unchanged question',()=>{
 const id='0fb04a76-0302-5806-8b95-5028223f3978',title='Decode the color blue in two Webb views of the Pillars of Creation';
 assert.equal(resultTitle(id,title),'What does blue mean in Webb’s Pillars of Creation? | OTR');
 assert.equal(resultTitle('different-id',title),title+' | OTR');
 assert.equal(resultTitle(id,'A revised task'),'A revised task | Result record');
 const changed=title+' and compare later observations';
 assert.equal(resultTitle(id,changed),changed+' | OTR');
});

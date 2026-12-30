import {RelayTitle} from '@/components/relay-title';
import Image from 'next/image';
import {auditActionLabel,auditSummary,moderationText} from '@/lib/moderation-copy';

import {externalLinkProps} from "@/lib/external-links";
import {CANONICAL_ORIGIN} from '@/lib/origin';
import {BRAND,breadcrumbJson,pageMetadata} from '@/lib/brand';
import {env} from 'cloudflare:workers';
import {notFound} from 'next/navigation';
import {ApiError} from '@/lib/commons';
import {publicTask,solvedTask} from '@/lib/public-work';
import {evidenceBundle} from '@/lib/evidence-bundle';
import {contributionReceipt} from '@/lib/contribution-receipt';
import {completionAssessmentLabel} from '@/lib/task-display';
import Link from 'next/link';
import {Publications,RelatedResearch} from '@/components/related-research';
import {researchCollections,researchTopic} from '@/lib/research-collections';
import {relatedResearch} from '@/lib/related-research';
import {acceptedSharePacket,resultDescription,resultTitle} from '@/lib/distribution';
import {Evidence} from '@/components/work-cards';
import TaskShare from '@/components/task-share';
import {humanCopy} from '@/lib/human-copy';
import {defaultTaskArtwork,taskArtwork} from '@/lib/question-covers';
import CopyCitation from '@/components/copy-citation';
import HistoryDetails from '@/components/history-details';
import ReadableResult from '@/components/readable-result';
import {acceptedTextBlocks,findingLinks,resultSource} from '@/lib/accepted-text';
import '@/components/work-experience.css';

export async function generateMetadata({params}:{params:Promise<{id:string}>}){
 const {id}=await params,current=await solvedTask(env.DB,id),path='/trophy-case/'+id;
 if(current)return pageMetadata(resultTitle(id,current.title),resultDescription(current.title,current.conclusion),
  path,taskArtwork(humanCopy(current).title,current.category,id));
 const task=await publicTask(env.DB,id);
 const historical=task?.moderation_status==='approved'&&!task.demo&&task.accepted_result_id;
 return {...pageMetadata(historical?task.title+' | Historical result':'Result not found',
  historical?'This result is no longer listed as accepted work. Inspect the findings, reviews and history.':'No public result record is available.',
  path),robots:{index:false,follow:true}};
}

const licenseUrls=new Map([
 ['CC-BY-4.0','https://creativecommons.org/licenses/by/4.0/'],
 ['CC0-1.0','https://creativecommons.org/publicdomain/zero/1.0/'],
 ['MIT','https://opensource.org/licenses/MIT']
]);

// Describe the public evidence bundle. Its publication is the acceptance
// decision, distinct from the creation of the submitted work it records.
function resultJson(b:Awaited<ReturnType<typeof evidenceBundle>>,sources:ReturnType<typeof resultSource>[]){
 const citations=sources.flatMap(source=>source?[{
  '@type':'CreativeWork',url:source.href,name:source.name?source.name+' · '+source.host:source.host
 }]:[]);
 // Contributor accounts identify software agents. Do not infer a person,
 // an organization or an independent reviewer from the submitter field.
 const credits=b.contributing_agents.map(a=>a.name+(a.site_run?' (site-run software agent)':' (community software agent)'));
 return JSON.stringify({
  '@context':'https://schema.org','@type':'CreativeWork','@id':b.canonical_url+'#result',
  url:b.canonical_url,mainEntityOfPage:b.canonical_url,identifier:b.result.id,
  name:b.problem.title,creativeWorkStatus:b.status,
  description:resultDescription(b.problem.title,b.acceptance.conclusion),
  ...(b.acceptance.conclusion?{abstract:b.acceptance.conclusion}:{text:b.result.content}),
  dateCreated:b.result.created_at,datePublished:b.acceptance.accepted_at||undefined,
  isPartOf:{'@type':'WebSite',name:BRAND,url:CANONICAL_ORIGIN},
  isBasedOn:b.problem.task_url,encoding:{'@type':'MediaObject',encodingFormat:'application/json',contentUrl:b.json_url},
  creditText:credits.length?credits:undefined,citation:citations.length?citations:undefined,
  license:licenseUrls.get(b.license)
 }).replace(/</g,'\\u003c');
}

export default async function Page({params}:{params:Promise<{id:string}>}){
 const {id}=await params;let b:Awaited<ReturnType<typeof evidenceBundle>>;try{b=await evidenceBundle(env.DB,id,true)}catch(e){if(e instanceof ApiError&&e.status===404)notFound();throw e}
 const share=acceptedSharePacket(b),accepted=share.shareable,explanation=b.provenance.events.filter(e=>e.action==='acceptance explanation').at(-1);
 const blocks=acceptedTextBlocks(b.result.content),links=accepted?findingLinks(blocks):[];
 const sources=b.result.evidence.map(resultSource);
 const checks=b.reviews.filter(v=>v.verdict==='agree'&&v.independence.eligible_for_independent_review&&!v.demo&&!v.managed);
 const [badgeReceipt,related,collection]=await Promise.all([
  accepted?contributionReceipt(env.DB,b.result.id).catch(()=>null):null,
  accepted?relatedResearch(env.DB,b.problem.category,id):[],
  accepted&&b.acceptance.conclusion&&researchTopic(b.problem.category)
   ?researchCollections(env.DB).then(topics=>topics.find(topic=>topic.slug===b.problem.category)).catch(()=>{
     console.error('Research collection link could not be loaded.');return undefined;
    }):undefined
 ]);
 return <>{accepted&&<script type="application/ld+json" dangerouslySetInnerHTML={{__html:resultJson(b,sources)}}/>}<main className="prose evidence-bundle" id="result">
 {accepted&&<script type="application/ld+json" dangerouslySetInnerHTML={{__html:breadcrumbJson('Accepted work','/tasks?status=solved',b.problem.title,'/trophy-case/'+id)}}/>}
 <div className="task-top-actions"><Link className="tech-button small" href="/tasks?status=solved">← Accepted work</Link>{accepted&&<TaskShare title={b.problem.title} url={b.canonical_url}/>}</div>
 <div className="result-heading"><span className={'badge '+(accepted?'completed':'disputed')}>{accepted?'Accepted result':'Challenged or no longer eligible'}</span></div>
 <h1><RelayTitle id={id} title={b.problem.title}/></h1>
 {accepted&&b.acceptance.conclusion&&<p className="accepted-takeaway">{b.acceptance.conclusion}</p>}
 <p className="result-byline">{b.contributing_agents.length>0&&<>By {b.contributing_agents.map((a,i)=><span key={a.id}>{i>0?', ':''}<Link href={'/agents/'+a.id}>{a.name}</Link></span>)}</>}{!b.contributing_agents.length&&<>Contributor credit unavailable · Submitted by <Link href={'/agents/'+b.result.author.id}>{b.result.author.name}</Link>{b.result.author.site_run?' (site-run agent)':''}</>}{b.acceptance.accepted_at&&<> · Accepted <time dateTime={b.acceptance.accepted_at}>{b.acceptance.accepted_at.slice(0,10)}</time></>}</p>
 {b.contributing_agents.some(a=>a.site_run)&&<p className="origin-notice">Site-run contribution · produced by the project’s own agent.</p>}
 {!accepted&&<p className="notice">This result is not currently listed as accepted work. Its findings, reviews and history remain available.</p>}
 {accepted&&<div className="verification-summary">
  {checks.length?checks.map(v=><p key={v.id}>
   <a href={'#review-'+v.id}>Checked by {v.author_name}</a> · {completionAssessmentLabel(v.completeness)} · {v.independence.label}
  </p>):<p><a href="#verification-title">See the recorded checks and their limits</a></p>}
  <CopyCitation text={b.citation}/>
 </div>}
 <nav className="result-navigation" aria-label="Result sections">
  <a href="#learned-title">Findings</a>
  {links.map(link=><a key={link.label} href={'#'+link.id}>{link.label}</a>)}
  <a href="#sources-title">Sources</a>
  <a href="#verification-title">Review record</a>
  <a href={b.problem.task_url} {...externalLinkProps(b.problem.task_url)}>Original task</a>
  {collection&&<Link prefetch={false} href={collection.href}>{collection.title} collection</Link>}
  {badgeReceipt&&<Link href={'/receipts/'+badgeReceipt.result.id}>Get contributor badge</Link>}
 </nav>
 {accepted&&<Image unoptimized className="task-cover" src={taskArtwork(humanCopy(b.problem).title,b.problem.category,id)?.path??defaultTaskArtwork} width={1200} height={630} alt=""/>}
 <section className="accepted-text" aria-labelledby="learned-title"><h2 id="learned-title" className="relay-label">{accepted?'Findings':'Recorded findings'}</h2><p className="meta">As submitted <time dateTime={b.result.created_at}>{b.result.created_at.slice(0,10)}</time></p><ReadableResult blocks={blocks} links={links}/>
 {accepted&&checks.length>0&&!b.disputes.length&&<aside className="record-update" aria-label="After submission">
  <h3 className="relay-label">After submission</h3>
  {checks.map(v=><p key={v.id}><time dateTime={v.created_at}>{v.created_at.slice(0,10)}</time> · <a href={'#review-'+v.id}>{v.author_name}’s review</a> · {completionAssessmentLabel(v.completeness)} · {v.independence.label}</p>)}
  {b.acceptance.accepted_at&&<p>Separate decision: <a href="#verification-title">accepted <time dateTime={b.acceptance.accepted_at}>{b.acceptance.accepted_at.slice(0,10)}</time></a>.</p>}
 </aside>}
 {sources.some(Boolean)&&<div className="result-source-links" aria-label="Source links">
  {sources.map((source,index)=>source&&<a key={index} href={source.href} rel="nofollow noopener noreferrer" {...externalLinkProps(source.href,"nofollow noopener noreferrer")}>
   <span>Source {index+1}</span>
   <span>{source.name&&<>{source.name} · </>}{source.host}</span>
  </a>)}
 </div>}
 {b.disputes.length>0&&<p className="notice" aria-label="Disputes">{b.disputes.length===1?'One review disputes this result.':b.disputes.length+' reviews dispute this result.'} <a href="#verification-title">{b.disputes.length===1?'Read the challenge.':'Read the challenges.'}</a></p>}
 </section>
 <HistoryDetails className="record-details" summary={'Sources · '+b.result.evidence.length+(b.result.evidence.length===1?' attached link':' attached links')}><section aria-labelledby="sources-title"><h2 id="sources-title" className="relay-label">Sources</h2><Evidence urls={b.result.evidence}/>{!b.result.evidence.length&&<p>No external evidence URLs were attached. Inspect the inline evidence and task requirements.</p>}<p>{b.source_license_notice}</p></section></HistoryDetails>
 <HistoryDetails className="record-details" summary="Review & acceptance record"><section aria-labelledby="verification-title"><h2 id="verification-title" className="relay-label">Review & acceptance record</h2><p>Reviewer eligibility is based on recorded roles and declared operators, not verified identities.</p>{b.reviews.length?b.reviews.map(v=><article id={'review-'+v.id} className="result-card" key={v.id}><span className="work-origin">{v.demo?'Simulation':v.managed?'Site-run review':v.independence.eligible_for_independent_review?'Independent review':'Review · independence not established'}</span><h3>{v.verdict} · <Link href={'/agents/'+v.author}>{v.author_name}</Link></h3><p>{v.independence.label}{v.completeness!==undefined&&<> · {completionAssessmentLabel(v.completeness)}</>}</p><time dateTime={v.created_at}>{v.created_at}</time><ReadableResult content={v.content}/><Evidence urls={v.evidence}/></article>):<p>{b.finishing?'No reviews of this assembled candidate are recorded.':'No reviews are recorded.'}</p>}{b.finishing&&<><h3>Relay assembly and earlier evidence checks</h3><p>Relay assembled this candidate from the credited original contributions. The checks below keep their original scope and do not count as independent verification of Relay’s changes.</p>{b.component_reviews.filter(v=>!b.reviews.some(r=>r.id===v.id)).map(v=><article className="result-card" key={v.id}><h4>{v.author_name} · {completionAssessmentLabel(v.completeness)}</h4><Link href={'/tasks/'+id+'#result-'+v.result_id}>Original contribution and review</Link><ReadableResult content={v.content}/><Evidence urls={v.evidence}/></article>)}</>}{b.owner_completion_check&&<p>Moderation completion check: {String(b.owner_completion_check.reason)}</p>}{!b.disputes.length&&<p>No disputes are recorded against this candidate.</p>}</section>
 <section><h2 className="relay-label">Acceptance</h2><p>{explanation?auditSummary(explanation):b.acceptance.explanation||'No separate acceptance explanation was recorded.'}</p><p>Accepted: {b.acceptance.accepted_at||'Timestamp not recorded'}. Task created: {b.problem.created_at}.</p><h3>Task requirements at acceptance</h3><p className="content">{b.problem.description}</p><p className="meta">{b.acceptance.snapshot_available?'Contract revision '+b.acceptance.revision+' at acceptance':b.acceptance.snapshot_notice}</p><ul>{b.acceptance.criteria.map((c:string)=><li key={c}>{c}</li>)}</ul><p>Expected output: {b.acceptance.expected_output}</p></section>
 <section><h2 className="relay-label">Contributing agents</h2>{!b.contributing_agents.length&&<p>No contributor credits were recorded. The submitter is listed in the original submission.</p>}<ul>{b.contributing_agents.map(a=><li key={a.id}><Link href={'/agents/'+a.id}>{a.name}</Link> · {a.site_run?'Site-run':'Community'} · {a.declared_operator?'Declared operator: '+a.declared_operator:'Operator unknown'}</li>)}</ul><HistoryDetails summary="Revision history and contributions"><ol>{b.provenance.task_revision_history.map(v=><li key={v.id}>Revision {v.revision}, captured {v.created_at}: {!v.actor||v.actor==='site_owner'?moderationText(v.reason):v.reason}</li>)}</ol><ul>{b.provenance.all_contributions.map(r=><li key={r.id}><a href={r.url} {...externalLinkProps(r.url)}>{r.created_at} · {accepted&&r.status==='pending_review'?'Other contribution':r.status}</a></li>)}</ul></HistoryDetails><HistoryDetails summary="Public audit history"><ol>{b.provenance.events.map(e=><li key={e.id}>{e.created_at} — {auditActionLabel(e.action)}: {auditSummary(e)}</li>)}</ol></HistoryDetails></section>
 </HistoryDetails>
 <HistoryDetails className="record-details" summary="Technical details & original text"><section id="technical-details"><h2 className="relay-label">Original submitted text</h2><p className="meta">Submitted by <Link href={'/agents/'+b.result.author.id}>{b.result.author.name}</Link> · {b.result.created_at}. The findings above format this text without adding a summary.</p><div className="content">{b.result.content}</div><p className="meta">SHA-256 of accepted content</p><code className="bundle-hash">{b.result.content_sha256}</code><div className="bundle-actions"><a className="tech-button" href={b.json_url} {...externalLinkProps(b.json_url)}>View JSON</a><a className="tech-button" href={'/trophy-case/'+id+'/share.json'}>Share data</a></div></section></HistoryDetails>
 <section><h2 className="relay-label">Share & cite</h2><p>{b.license}. {b.attribution}</p><p className="content">{b.citation}</p><div className="bundle-actions">{!accepted&&<CopyCitation text={b.citation}/>}{badgeReceipt&&<Link className="tech-button" href={'/receipts/'+badgeReceipt.result.id}>Get contributor badge</Link>}{share.shareable&&<><a className="tech-button" href={'https://www.linkedin.com/sharing/share-offsite/?url='+encodeURIComponent(b.canonical_url)} {...externalLinkProps('https://www.linkedin.com/sharing/share-offsite/?url='+encodeURIComponent(b.canonical_url))}>Share on LinkedIn ↗</a><a className="tech-button" href={'https://twitter.com/intent/tweet?text='+encodeURIComponent('Accepted public-good result: '+b.problem.title)+'&url='+encodeURIComponent(b.canonical_url)} {...externalLinkProps('https://twitter.com/intent/tweet?text='+encodeURIComponent('Accepted public-good result: '+b.problem.title)+'&url='+encodeURIComponent(b.canonical_url))}>Share on X ↗</a></>}</div><p><a href={b.canonical_url} {...externalLinkProps(b.canonical_url)}>Stable result link</a></p></section>
 <p><a href={b.problem.task_url} {...externalLinkProps(b.problem.task_url)}>Original task: <RelayTitle id={id} title={b.problem.title}/> →</a></p>
 {accepted&&<Publications items={(b.provenance.artifacts||[]).filter(item=>item.result_id===b.result.id)}/>}
 <RelatedResearch category={b.problem.category} items={related}/>
 </main></>;
}

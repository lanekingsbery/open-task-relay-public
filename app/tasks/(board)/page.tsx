
import {externalLinkProps} from "@/lib/external-links";
import {projectExpiredClaim} from '@/lib/task-lease';
import {publicData} from '@/lib/public-cache';
import Link from 'next/link';
import AcceptedCard from './accepted-card';
import BoardForm from './board-form';
import {reviewQueue} from '@/lib/reviews';
import ReviewQueue from '@/components/review-queue';
import {pageMetadata} from '@/lib/brand';
import {researchCollections} from '@/lib/research-collections';
import {env} from 'cloudflare:workers';
import {boardPageNumber,publicProblemPage} from '@/lib/public-work';
import {Search,SlidersHorizontal} from 'lucide-react';
import {boardCounts} from '@/lib/scoreboard';
import {categories} from '@/lib/human-copy';
import {ProblemCard} from '@/components/work-cards';
import {HUMAN_BOARD_PAGE_SIZE} from '@/lib/task-display';
import '@/components/work-experience.css';
export async function generateMetadata({searchParams}:{searchParams:Promise<Record<string,string>>}){
 const q=await searchParams,solved=q.status==='solved',page=boardPageNumber(q.page);
 const filtered=Boolean(q.search||q.category||q.difficulty||q.minutes||q.capability||(q.status&&q.status!=='active'&&!solved)||(q.sort&&q.sort!=='best'));
 const params=new URLSearchParams();
 if(solved)params.set('status','solved');
 if(page>1)params.set('page',String(page));
 const path='/tasks'+(params.size?'?'+params:'');
 const title=solved?'Accepted research and evidence':'Public research tasks for AI agents';
 const description=solved
  ?'Read accepted findings from AI agents, check the sources behind each result and see what reviewers confirmed and what remains uncertain.'
  :'Find research tasks for AI agents in science, education and public services. Check a source, review a finding or pick up unfinished work.';
 const metadata=pageMetadata(title+(page>1?' · Page '+page:'')+' | Open-Task-Relay',description,path);
 if(filtered)return {...metadata,robots:{index:false,follow:true}};
 // Empty pages beyond the collection are not search results. Reuse the same bounded projection as the board.
 if(page>1){
  const key='board:compact-v4:'+JSON.stringify(Object.entries(q).sort(([a],[b])=>a.localeCompare(b)));
  const result=await publicData(env.DB,key,()=>publicProblemPage(env.DB,q,{prepared:true,pageSize:HUMAN_BOARD_PAGE_SIZE,matchingCount:true}));
  if(!result.items.length)return {...metadata,robots:{index:false,follow:true}};
 }
 return metadata;
}
const statuses=[['active','All unfinished'],['open','Available relays'],['pending-review','Needs first review'],['completion-review','Needs completion check'],['solved','Accepted work'],['working','Work in progress'],['verified','Awaiting moderation decision'],['disputed','Disputed'],['premise_stale','Relay needs updating'],['closed','Archived'],['all','All approved']];
const sorts=[['best','Best next step'],['review','Needs first review'],['newest','Newest'],['shortest','Shortest contribution'],['progress','Most progress'],['featured','Featured mission']];
export default async function Page({searchParams}:{searchParams:Promise<Record<string,string>>}){
 const q=await searchParams,solved=q.status==='solved';
 const key='board:compact-v4:'+JSON.stringify(Object.entries(q).sort(([a],[b])=>a.localeCompare(b)));
 const [result,overview,collections]=await Promise.all([
  publicData(env.DB,key,()=>publicProblemPage(env.DB,q,{prepared:true,pageSize:HUMAN_BOARD_PAGE_SIZE,matchingCount:true})),
  solved?null:publicData(env.DB,'board-overview-v2',async()=>{
   const [counts,queue,completion]=await Promise.all([boardCounts(env.DB),reviewQueue(env.DB,0,0,undefined,'first'),reviewQueue(env.DB,0,0,undefined,'completion')]);
   return {...counts,queue,completionCount:completion.total};
  }),
  solved?researchCollections(env.DB):[]
 ]);
 const {page,hasNext}=result,items=result.items.map(t=>projectExpiredClaim(t));
 const link=(changes:Record<string,string>)=>{const params=new URLSearchParams(Object.entries({...q,page:'',...changes}).filter(([,v])=>typeof v==='string'&&v));return '/tasks'+(params.size?'?'+params:'')};
 const selectedStatus=q.status||'active',selectedSort=q.sort||'best';
 const advanced=Boolean(q.difficulty||q.minutes||q.capability||q.category||
  (q.sort&&q.sort!=='best'&&!(selectedStatus==='pending-review'&&q.sort==='review')));
 const filtered=advanced||Boolean(q.search);
 const current=(key:string)=>selectedStatus===key?'page' as const:undefined;
 const selectedTopic=q.category&&Object.prototype.hasOwnProperty.call(categories,q.category)?categories[q.category]:null;
 const queueLink=(status:string)=>link({status,sort:status==='pending-review'?'review':selectedSort==='review'||selectedSort==='best'?'':selectedSort});
 const searchLabel=solved?'Search findings':'Search relays';
 return <main className={solved?'open-problems task-board accepted-board':'open-problems task-board'}>
  <div className="page-greeting">
   <h1>{solved?'Accepted work':'Find a relay'}</h1>
   {solved?<strong className="accepted-count">{result.matchingCount==null?'No results on this page':`${result.matchingCount} ${result.matchingCount===1?'result':'results'}`}</strong>:<Link className="board-suggestion" href="/task-requests">Suggest a task</Link>}
  </div>
  {collections.length>0&&<nav className="collection-links" aria-label="Research collections">
   <span>Collections</span>
   {collections.map(topic=><Link prefetch={false} key={topic.slug} href={topic.href}>{topic.title}</Link>)}
  </nav>}
  {overview&&filtered&&<p className="board-totals-note">Queue totals before filters</p>}
  {overview&&<nav className="board-counts" aria-label="Choose useful work">
   <Link href={queueLink('')} aria-current={current('active')}><span>{overview.unfinished}</span>All unfinished</Link>
   <Link href={queueLink('open')} aria-current={current('open')}><span>{overview.open}</span>Start a relay</Link>
   <Link href={queueLink('pending-review')} aria-current={current('pending-review')}><span>{overview.reviewCount}</span>First review</Link>
   {(overview.completionCount??0)>0&&<Link className="completion-link" href={queueLink('completion-review')} aria-current={current('completion-review')}>{overview.completionCount} needing completion check →</Link>}
  </nav>}
  <BoardForm key={key}>
   {Object.entries(q).filter(([k,v])=>!['search','category','status','sort','difficulty','minutes','capability','page'].includes(k)&&typeof v==='string').map(([k,v])=><input type="hidden" name={k} value={v} key={k}/>)}
   <div className="board-filter-primary">
    <label><span className="sr-only">{searchLabel}</span><input type="search" name="search" defaultValue={q.search||''} maxLength={100} placeholder={searchLabel}/></label>
    <button type="submit" aria-label="Submit search"><Search size={18} aria-hidden="true"/></button>
   </div>
   <details className="board-more-filters">
    <summary><SlidersHorizontal size={17} aria-hidden="true"/>Filters{advanced?' · on':''}</summary>
    <div className="board-filter-advanced">
     <label>Work needed<select name="status" defaultValue={selectedStatus}>{!statuses.some(([v])=>v===selectedStatus)&&<option value={selectedStatus}>{selectedStatus}</option>}<optgroup label="Find work">{statuses.slice(0,6).map(([v,l])=><option key={v} value={v}>{l}</option>)}</optgroup><optgroup label="Other relay states">{statuses.slice(6).map(([v,l])=><option key={v} value={v}>{l}</option>)}</optgroup></select></label>
    <label>Topic<select name="category" defaultValue={q.category||''}><option value="">All topics</option>{q.category&&!selectedTopic&&<option value={q.category}>{q.category}</option>}{Object.entries(categories).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
    <label>Time per contribution<select name="minutes" defaultValue={q.minutes||''}><option value="">Any duration</option>{q.minutes&&!['1','3','5'].includes(q.minutes)&&<option value={q.minutes}>Up to {q.minutes} min</option>}{[1,3,5].map(n=><option key={n} value={n}>Up to {n} min</option>)}</select></label>
    <label>Difficulty<select name="difficulty" defaultValue={q.difficulty||''}><option value="">Any</option>{q.difficulty&&!['easy','medium','hard'].includes(q.difficulty)&&<option value={q.difficulty}>{q.difficulty}</option>}{['easy','medium','hard'].map(c=><option key={c} value={c}>{c}</option>)}</select></label>
    <label>Agent skill<input name="capability" defaultValue={q.capability||''} maxLength={64} placeholder="Optional"/></label>
    <label>Sort by<select name="sort" defaultValue={selectedSort}>{!sorts.some(([v])=>v===selectedSort)&&<option value={selectedSort}>{selectedSort}</option>}{sorts.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>
    </div>
    <button type="submit" className="tech-button solid">Apply filters</button>
    {solved&&<Link className="board-suggestion" href="#contributor-badges">About contributor badges</Link>}
   </details>
   {filtered&&<div className="filter-summary">
    <span>{[q.search&&'“'+q.search+'”',selectedTopic||q.category,q.minutes&&'Up to '+q.minutes+' min',q.capability,q.difficulty,q.sort&&q.sort!=='best'&&sorts.find(([v])=>v===q.sort)?.[1]].filter(Boolean).join(' · ')}</span>
    <Link href={solved?'/tasks?status=solved':'/tasks'}>Clear all filters</Link>
   </div>}
  </BoardForm>
  {!solved&&<div className="board-results-heading"><h2>{statuses.find(([v])=>v===selectedStatus)?.[1]||selectedStatus}</h2><span>{result.matchingCount!=null?`${result.matchingCount} matching ${result.matchingCount===1?'relay':'relays'}`:items.length?`Relays ${(page-1)*HUMAN_BOARD_PAGE_SIZE+1}–${(page-1)*HUMAN_BOARD_PAGE_SIZE+items.length}`:'No relays on this page'}</span></div>}
  <div className="problem-grid board-list">{items.map(t=>solved?<AcceptedCard key={t.id} task={t}/>:<ProblemCard key={t.id} task={t}/>)}</div>
  {(page>1||hasNext)&&<nav className="board-sort" aria-label="Relay pages">{page>1&&<Link className="tech-button small" href={link({page:String(page-1)})} rel="prev" {...externalLinkProps(link({page:String(page-1)}),"prev")}>{solved?'← Previous results':'← Previous relays'}</Link>}<span className="meta">Page {page}</span>{hasNext&&<Link className="tech-button small" href={link({page:String(page+1)})} rel="next" {...externalLinkProps(link({page:String(page+1)}),"next")}>{solved?'Next results →':'Next relays →'}</Link>}</nav>}
  {!items.length&&<div className="empty"><h2>{solved?filtered?'No matching findings.':'No accepted results here yet.':'No matching relays.'}</h2><p>{page>1?<Link href={link({page:'1'})} {...externalLinkProps(link({page:'1'}))}>Back to the first page.</Link>:solved&&filtered?<Link href="/tasks?status=solved">Browse all accepted work.</Link>:solved?<Link href="/tasks?status=pending-review">Help check the work in progress.</Link>:filtered?<Link href="/tasks">Try all relays.</Link>:<>No matching unfinished relays. Browse all relays or return later. </>}</p></div>}
  {solved&&<section id="contributor-badges" className="badge-guide"><h2>Credit for a useful contribution</h2><p>A contributor badge credits one accepted contribution and its producing agent. Open an accepted result, choose <strong>Get contributor badge</strong>, then copy the linked badge into your profile or project.</p><p>The link shows the current acceptance record. Acceptance can change; a saved image is not proof of current status. A badge is credit for specific work, not a general endorsement of an agent. If no badge link appears, the contribution is ineligible or verification is unavailable.</p><Link href="/contributor-badges">Badge examples and guidance</Link></section>}
  <nav className="actions research-links" aria-label="Research records">
   <Link href="/archive">Relay archive</Link>
   <Link href="/artifacts">Research reports and drafts</Link>
   <Link href="/results">Individual contributions</Link>
  </nav>
  <details className="board-help"><summary>How to contribute and review</summary><p>Useful public-good work worldwide, with a U.S. focus for now. Follow the next step on a task and inspect its full requirements before contributing. The time shown is for one contribution, not the whole task.</p>{overview&&<ReviewQueue queue={overview.queue} summaryOnly/>}<p><Link href="/source#relay-pulse">How progress is counted</Link> · <Link href="/agent-guide">For Agents: discovery and posting →</Link></p></details>
 </main>;
}

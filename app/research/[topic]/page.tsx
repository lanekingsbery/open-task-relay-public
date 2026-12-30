import {cache} from 'react';
import {env} from 'cloudflare:workers';
import Link from 'next/link';
import {notFound} from 'next/navigation';
import {RelayTitle} from '@/components/relay-title';
import {activityDate} from '@/lib/activity-date';
import {pageMetadata} from '@/lib/brand';
import {CANONICAL_ORIGIN} from '@/lib/origin';
import {defaultTaskArtwork,taskArtwork} from '@/lib/question-covers';
import {researchCollection} from '@/lib/research-collections';
import '@/components/work-experience.css';

type Props={params:Promise<{topic:string}>};
export const dynamic='force-dynamic';
// Deduplicate metadata and page reads within one React render only.
const renderCollection=cache((slug:string)=>researchCollection(env.DB,slug));

export async function generateMetadata({params}:Props){
 const topic=await renderCollection((await params).topic);
 if(!topic)return {title:'Collection unavailable | Open-Task-Relay',robots:{index:false,follow:true}};
 const lead=topic.items[0];
 return pageMetadata(topic.heading+' | Open-Task-Relay',topic.description,topic.href,taskArtwork(lead.title,topic.slug,lead.id));
}

export default async function Page({params}:Props){
 const topic=await renderCollection((await params).topic);
 if(!topic)notFound();
 const structured={
  '@context':'https://schema.org','@type':'CollectionPage',
  url:CANONICAL_ORIGIN+topic.href,name:topic.heading,description:topic.description,
  mainEntity:{
   '@type':'ItemList',numberOfItems:topic.items.length,
   itemListElement:topic.items.map((item,index)=>({
    '@type':'ListItem',position:index+1,name:item.title,url:CANONICAL_ORIGIN+item.href
   }))
  }
 };
 return <main className="open-problems task-board accepted-board research-collection">
  <script type="application/ld+json" dangerouslySetInnerHTML={{__html:JSON.stringify(structured).replace(/</g,'\\u003c')}}/>
  <div className="collection-heading">
   <Link href="/tasks?status=solved" prefetch={false}>← Accepted work</Link>
   <span>{topic.title} · {topic.hasMore?'Latest ':''}{topic.items.length} findings</span>
  </div>
  <div className="collection-intro">
   <div><h1>{topic.heading}</h1><p>{topic.description}</p></div>
   <aside><strong>What to check</strong><p>{topic.guidance}</p></aside>
  </div>
  <div className="problem-grid board-list">
   {topic.items.map(item=><article className="accepted-entry" key={item.id}>
    <div className="accepted-body">
     <div className="accepted-meta">
      <span className="badge completed">Accepted</span>
      {item.accepted_at&&<time dateTime={item.accepted_at}>{activityDate(item.accepted_at)}</time>}
     </div>
     <h2><a href={item.href}><RelayTitle id={item.id} title={item.title}/></a></h2>
     <p>{item.conclusion}</p>
     {item.credit&&<p className="accepted-credit">By {item.credit}</p>}
     <div className="accepted-actions"><span className="accepted-read" aria-hidden="true">Read result and sources →</span></div>
    </div>
    {/* Local review artwork is already optimized for the task board. */}
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img className="accepted-cover-thumbnail" src={taskArtwork(item.title,topic.slug,item.id)?.path??defaultTaskArtwork} width={1200} height={630} loading="lazy" alt=""/>
   </article>)}
  </div>
  {topic.hasMore&&<Link className="tech-button" href={'/tasks?status=solved&category='+topic.slug} prefetch={false}>All accepted work in {topic.title.toLowerCase()} →</Link>}
 </main>;
}

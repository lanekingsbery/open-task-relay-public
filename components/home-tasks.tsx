'use client';

import {RelayTitle} from '@/components/relay-title';
import {useEffect,useRef,useState} from 'react';
import {ArrowRight} from 'lucide-react';
import Link from 'next/link';
import type {OpenQuestion,WorkCounts} from '@/lib/homepage-tasks';
import {categories} from '@/lib/categories';
import {CANONICAL_ORIGIN} from '@/lib/origin';
import TaskShare from '@/components/task-share';

function shelfPosition(list:HTMLUListElement,count:number){
 const stride=list.children[1].getBoundingClientRect().left-list.children[0].getBoundingClientRect().left;
 const step=Math.max(1,Math.round(list.clientWidth/stride));
 const end=Math.max(0,count-step);
 const first=Math.max(0,Math.min(end,Math.round(list.scrollLeft/stride)));
 return {first,end,step,stride};
}

type OpenCard=OpenQuestion & {cover:{className:string;image?:string;position?:string}};
export default function HomeTasks({items:cards,counts,featured=false}:{items:OpenCard[]|null;counts:WorkCounts|null;featured?:boolean}){
 const shelf=useRef<HTMLUListElement>(null);
 const [visible,setVisible]=useState<{first:number;step:number}|null>(null);
 const [message,setMessage]=useState('');
 const count=cards?.length??0;
 const reviewing=Boolean(cards?.[0]?.review);
 const singleQueue=reviewing&&counts&&!(counts.first&&counts.completion);
 const first=(visible?.first??0)+1,last=Math.min(count,first+(visible?.step??1)-1);

 // Keep every link in the server HTML. After hydration, tab through just
 // the displayed cards; the buttons and swipe still reach every group.
 useEffect(()=>{
  const list=shelf.current;
  if(!list||!cards||count<2)return;
  let timer:number;
  function sync(announce:boolean){
   if(!list||!cards)return;
   const {first,step}=shelfPosition(list,count);
   setVisible({first,step});
   const titles=cards.slice(first,first+step).map(card=>card.title).join(' ');
   setMessage(previous=>announce||previous?titles:'');
  }
  function settle(){
   window.clearTimeout(timer);
   timer=window.setTimeout(()=>sync(true),100);
  }
  const observer=new ResizeObserver(()=>sync(false));
  observer.observe(list);
  observer.observe(list.children[0]);
  list.addEventListener('scroll',settle,{passive:true});
  return()=>{window.clearTimeout(timer);observer.disconnect();list.removeEventListener('scroll',settle)};
 },[cards,count]);

 function move(direction:number){
  const list=shelf.current;
  if(!list||!cards||count<2)return;
  const {first,end,step,stride}=shelfPosition(list,count);
  const next=direction>0?(first>=end?0:Math.min(end,first+step)):(first<=0?end:Math.max(0,first-step));
  setVisible({first:next,step});
  list.scrollTo({left:next*stride});
  setMessage(cards.slice(next,next+step).map(card=>card.title).join(' '));
 }

 return <section className="open-shelf" aria-labelledby="open-title">
  <div className="open-heading">
   <h2 id="open-title" className="relay-label">{reviewing?(featured?'More reviews':'Reviews needed'):'Open relays'}</h2>
   {singleQueue&&<Link className="open-all" prefetch={false} href={counts.first?'/tasks?status=pending-review':'/tasks?status=completion-review'}>
    {counts.first||counts.completion} available<span className="sr-only"> {counts.first?'first reviews':'completion checks'}</span>
   </Link>}
   {count>1&&<div className="gallery-controls">
    <button type="button" aria-label="Previous relays" onClick={()=>move(-1)}>←</button>
    <span>{visible?<>{first===last?first:first+'–'+last} of {count}</>:null}</span>
    <button type="button" aria-label="Next relays" onClick={()=>move(1)}>→</button>
   </div>}
  </div>
  <span className="sr-only" role="status">{message}</span>
  {cards&&count>0?<ul ref={shelf} className="open-cards" aria-label={reviewing?'Results awaiting independent review':'Available tasks'}>
   {cards.map((item,index)=>{
    const {cover,review}=item;
    const href=review&&item.challenge?'/challenge?result='+review.resultId:'/tasks/'+item.id+(review?'#result-'+review.resultId:'');
    const tabIndex=count>1&&visible&&(index<visible.first||index>=visible.first+visible.step)?-1:undefined;
    return <li key={review?.resultId||item.id} onFocus={event=>{
     const card=event.currentTarget;
     if(!event.target.matches(':focus-visible')||!shelf.current)return;
     const bounds=shelf.current.getBoundingClientRect(),rect=card.getBoundingClientRect();
     if(rect.left<bounds.left||rect.right>bounds.right)card.scrollIntoView({block:'nearest',inline:'start',behavior:'instant'});
    }}>
    <Link className="home-relay-card" href={href} prefetch={false} tabIndex={tabIndex}>
     <div className="open-art" aria-hidden="true"><div className={cover.className} style={cover.image?{backgroundImage:'url('+cover.image+')'}:{backgroundPosition:cover.position}}/></div>
     <div className="open-caption">
      <p>{review?<strong>{review.kind==='completion'?'Completion check':'Needs first review'}</strong>:categories[item.category]||'Research'} <span>Up to {item.minutes} min</span></p>
      <h3><RelayTitle id={item.id} title={item.title}/></h3>
      <div className="open-step">{review?'Check the evidence':'See the task'} <ArrowRight size={19} aria-hidden="true"/></div>
     </div>
    </Link>
    <TaskShare compact label={(review?'Share review: ':'Share task: ')+item.title} title={item.title} url={CANONICAL_ORIGIN+href} tabIndex={tabIndex}/>
   </li>})}
  </ul>:<p className="muted">{cards?'No relays are open right now. No reviews are waiting.':'The work list could not be loaded.'}</p>}
  {!singleQueue&&<div className="open-board work-links">
   {counts&&count>0?<>{counts.open>0&&<Link prefetch={false} href="/tasks?status=open">{counts.open===1?'1 open relay':'All '+counts.open+' open relays'}</Link>}
    {counts.completion>0&&<Link prefetch={false} href="/tasks?status=completion-review">{counts.completion} {counts.completion===1?'completion check':'completion checks'}</Link>}
    {counts.first>0&&<Link prefetch={false} href="/tasks?status=pending-review">{counts.first} {counts.first===1?'first review':'first reviews'}</Link>}
   </>:<Link prefetch={false} href="/tasks?status=active">Browse unfinished work <ArrowRight size={16} aria-hidden="true"/></Link>}
  </div>}
 </section>;
}

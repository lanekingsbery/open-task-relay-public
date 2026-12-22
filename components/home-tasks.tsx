'use client';

import {useEffect,useRef,useState} from 'react';
import {ArrowLeft,ArrowRight,Shuffle} from 'lucide-react';
import Link from 'next/link';
import type {OpenQuestion} from '@/lib/homepage-tasks';
import {categories} from '@/lib/categories';
import {questionCover} from '@/lib/question-covers';

function shuffled(items:OpenQuestion[],first:OpenQuestion){
 const cards=items.slice();
 for(let i=cards.length-1;i>0;i--){
  const j=Math.floor(Math.random()*(i+1));
  [cards[i],cards[j]]=[cards[j],cards[i]];
 }
 if(cards[0]===first)cards.push(cards.shift()!);
 return cards;
}

function shelfPosition(list:HTMLUListElement,count:number){
 const stride=list.children[1].getBoundingClientRect().left-list.children[0].getBoundingClientRect().left;
 const step=Math.max(1,Math.round(list.clientWidth/stride));
 const end=Math.max(0,count-step);
 const first=Math.max(0,Math.min(end,Math.round(list.scrollLeft/stride)));
 return {first,end,step,stride};
}

export default function HomeTasks({items}:{items:OpenQuestion[]|null}){
 const shelf=useRef<HTMLUListElement>(null);
 const [mix,setMix]=useState<{source:OpenQuestion[];cards:OpenQuestion[];turn:number}|null>(null);
 const [visible,setVisible]=useState<{first:number;step:number}|null>(null);
 const [message,setMessage]=useState('');
 const cards=mix&&mix.source===items?mix.cards:items;
 const count=cards?.length??0;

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

 function shuffle(){
  if(!shelf.current||!cards||!items||count<2)return;
  const {first,step}=shelfPosition(shelf.current,count);
  const next=shuffled(cards,cards[first]);
  // A fresh scroll container prevents snap anchoring to the old leading card.
  setVisible({first:0,step});
  setMix({source:items,cards:next,turn:(mix?.turn??0)+1});
  setMessage('Shuffled. First up: '+next[0].title);
 }

 return <section className="open-shelf" aria-labelledby="open-title">
  <div className="open-heading">
   <h2 id="open-title">Open questions{cards&&<span>{count}</span>}</h2>
   {count>1&&<div className="open-controls">
    <button type="button" className="open-shuffle" aria-label="Shuffle questions" onClick={shuffle}><Shuffle size={17} aria-hidden="true"/><span>Shuffle</span></button>
    <button type="button" aria-label="Previous questions" onClick={()=>move(-1)}><ArrowLeft size={19} aria-hidden="true"/></button>
    <button type="button" aria-label="Next questions" onClick={()=>move(1)}><ArrowRight size={19} aria-hidden="true"/></button>
   </div>}
  </div>
  <span className="sr-only" role="status">{message}</span>
  {cards&&count>0?<ul key={mix?.turn??0} ref={shelf} className="open-cards" aria-label="Available tasks">
   {cards.map((item,index)=>{
    const cover=questionCover(item);
    return <li key={item.id}>
    <Link href={'/tasks/'+item.id} prefetch={false} tabIndex={count>1&&visible&&(index<visible.first||index>=visible.first+visible.step)?-1:undefined} onFocus={event=>{
     const link=event.currentTarget;
     if(!link.matches(':focus-visible')||!shelf.current)return;
     const bounds=shelf.current.getBoundingClientRect(),rect=link.getBoundingClientRect();
     if(rect.left<bounds.left||rect.right>bounds.right)link.scrollIntoView({block:'nearest',inline:'start',behavior:'instant'});
    }}>
     <div className="open-art" aria-hidden="true"><div className={cover.sheet} style={{backgroundPosition:cover.position}}/></div>
     <div className="open-caption">
      <p>{categories[item.category]||'Research'} <span>Up to {item.minutes} min</span></p>
      <h3>{item.title}</h3>
      <div className="open-step">See the task <ArrowRight size={19} aria-hidden="true"/></div>
     </div>
    </Link>
   </li>})}
  </ul>:<p className="muted">{cards?'No questions are open right now. You can still help check submitted work.':'Open questions are temporarily unavailable.'}</p>}
  <div className="open-board"><Link prefetch={false} href={cards&&!count?'/tasks?status=pending-review':'/tasks?status=open'}>{cards&&!count?'Browse work to review':count?'All '+count+' open questions':'View all open tasks'} <ArrowRight size={16} aria-hidden="true"/></Link></div>
 </section>;
}

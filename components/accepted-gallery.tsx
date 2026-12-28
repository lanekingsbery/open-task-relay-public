'use client';
import {renderRelayTitle} from '@/components/relay-title';
import {useEffect,useMemo,useRef,useState,useSyncExternalStore} from 'react';
import Link from 'next/link';
import {ArrowRight} from 'lucide-react';
import type {AcceptedCard} from '@/lib/accepted-gallery';
import {activityDate} from '@/lib/activity-date';
import {CANONICAL_ORIGIN} from '@/lib/origin';
import TaskShare from '@/components/task-share';

const positionKey='otr-accepted-gallery';
// Session position is browser state. The server snapshot stays at the first
// card; subscribing after hydration selects the next saved card exactly once.
// New object identities with the same ordered IDs keep the current position.
function galleryPosition(snapshot:string){
 const ids:string[]=JSON.parse(snapshot),count=ids.length,listeners=new Set<()=>void>();
 let index=0,initialized=false;
 const save=()=>{if(count)try{sessionStorage.setItem(positionKey,ids[index])}catch{}};
 return {snapshot,getSnapshot:()=>index,getServerSnapshot:()=>0,
  subscribe:(listener:()=>void)=>{
   listeners.add(listener);
   if(!initialized){
    initialized=true;
    let previous=-1;try{previous=ids.indexOf(sessionStorage.getItem(positionKey)||'')}catch{}
    // Keep the server's first card on a fresh visit. Swapping it at hydration
    // repaints a large text block and can move everything below the gallery.
    index=previous>=0?(previous+1)%count:0;save();
   }
   return()=>{listeners.delete(listener)};
  },
  move:(step:number)=>{if(count<2)return;index=(index+step+count)%count;save();listeners.forEach(listener=>listener())},
 };
}
export default function AcceptedGallery({items}:{items:AcceptedCard[]|null}){
 const [focused,setFocused]=useState(false),[touching,setTouching]=useState(false),[reduced,setReduced]=useState(true),[visible,setVisible]=useState(false),[hovered,setHovered]=useState(false),[pageVisible,setPageVisible]=useState(true);
 const panel=useRef<HTMLElement>(null),start=useRef<{x:number;y:number}|null>(null),swiped=useRef(false);
 const count=items?.length||0;
 const ids=useMemo(()=>JSON.stringify(items?.map(item=>item.id)||[]),[items]);
 // Keep every result discoverable without hydrating every slide or prefetching
 // a result page each time a new card rotates into view.
 const directory=useMemo(()=>items&&items.length>1?<details className="gallery-directory">
  <summary>Browse results by title</summary>
  <ul>{items.map(item=><li key={item.id}><Link prefetch={false} href={'/trophy-case/'+item.id}>{renderRelayTitle(item.id,item.title)}</Link></li>)}</ul>
 </details>:null,[items]);
 const [position,setPosition]=useState(()=>galleryPosition(ids));
 // Reconcile the ordered snapshot without resetting focus or pointer pauses.
 if(position.snapshot!==ids)setPosition(galleryPosition(ids));
 const index=useSyncExternalStore(position.subscribe,position.getSnapshot,position.getServerSnapshot);
 useEffect(()=>{
  const motion=matchMedia('(prefers-reduced-motion: reduce)'),update=()=>setReduced(motion.matches);
  update();motion.addEventListener('change',update);
  const visibility=()=>setPageVisible(!document.hidden);visibility();document.addEventListener('visibilitychange',visibility);
  const observer=new IntersectionObserver(entries=>setVisible(entries[0]?.isIntersecting||false),{threshold:.3});
  if(panel.current)observer.observe(panel.current);
  return()=>{motion.removeEventListener('change',update);document.removeEventListener('visibilitychange',visibility);observer.disconnect()};
 },[]);
 // A finger can leave the card before it is released. Always end the pause,
 // including when the page loses focus before it receives pointerup.
 useEffect(()=>{
  if(!touching)return;
  const release=()=>{start.current=null;setTouching(false)};
  window.addEventListener('pointerup',release);window.addEventListener('pointercancel',release);window.addEventListener('blur',release);
  return()=>{window.removeEventListener('pointerup',release);window.removeEventListener('pointercancel',release);window.removeEventListener('blur',release)};
 },[touching]);
 const rotating=!focused&&!touching&&!reduced&&visible&&!hovered&&pageVisible&&count>1;
 useEffect(()=>{if(!rotating)return;const timer=setTimeout(()=>position.move(1),15000);return()=>clearTimeout(timer)},[rotating,position,index]);
 // Render only the current window. CSS uses the same 3/2/1 breakpoints as Open Relays.
 const cards=items?.length?Array.from({length:Math.min(3,count)},(_,offset)=>{
  const slot=(index+offset)%count;
  return {item:items[slot],slot};
 }):[];
 const manual=(step:number)=>position.move(step);
 return <section ref={panel} className="home-work-example accepted-gallery" aria-labelledby="home-work-title" aria-roledescription="carousel"
  onPointerEnter={event=>{if(event.pointerType!=='touch')setHovered(true)}} onPointerLeave={()=>setHovered(false)}
  onFocusCapture={()=>setFocused(true)} onBlurCapture={event=>{if(!event.currentTarget.contains(event.relatedTarget as Node|null))setFocused(false)}}>
  <div className="open-heading"><h2 id="home-work-title" className="relay-label">Accepted work</h2>
   {count>1&&<div className="gallery-controls"><button type="button" aria-label="Previous accepted result" onClick={()=>manual(-1)}>←</button><span className="sr-only" aria-live={rotating?'off':'polite'} aria-atomic="true">{index+1} / {count}</span><button type="button" aria-label="Next accepted result" onClick={()=>manual(1)}>→</button></div>}
  </div>
  {items===null?<p>Accepted work is temporarily unavailable.</p>:!cards.length?<p>Accepted results will appear here as work is completed.</p>:<div className="gallery-body"
   onPointerDown={event=>{if(event.pointerType==='touch'){start.current={x:event.clientX,y:event.clientY};swiped.current=false;setTouching(true)}}}
   onPointerCancel={()=>{start.current=null;setTouching(false)}}
   onPointerUp={event=>{setTouching(false);if(!start.current)return;const dx=event.clientX-start.current.x,dy=event.clientY-start.current.y;start.current=null;if(count>1&&Math.abs(dx)>50&&Math.abs(dx)>Math.abs(dy)*1.5){swiped.current=true;manual(dx<0?1:-1)}}}
   onClickCapture={event=>{if(swiped.current){event.preventDefault();event.stopPropagation();swiped.current=false}}}>
   {cards.map(({item,slot})=><article className="home-relay-card" key={item.id} aria-roledescription="slide" aria-label={`${slot+1} of ${count}`}>
    {item.artPath&&<div className="gallery-cover">
     {/* Already optimized at build time; keep the exact original asset. */}
     {/* eslint-disable-next-line @next/next/no-img-element */}
     <img className="gallery-task-cover" src={item.artPath} width={1200} height={630} loading="lazy" alt=""/>
     <TaskShare compact label={'Share accepted result: '+item.title} title={item.title} url={CANONICAL_ORIGIN+'/trophy-case/'+item.id}/>
    </div>}
    <div className="open-caption">
     <p>{item.author?'Accepted · '+item.author:'Accepted'} {item.acceptedAt&&<time dateTime={item.acceptedAt}>{activityDate(item.acceptedAt)}</time>}</p>
     <h3><Link prefetch={false} href={'/trophy-case/'+item.id}>{renderRelayTitle(item.id,item.title)}</Link></h3>
     <Link prefetch={false} className="open-step" href={'/trophy-case/'+item.id}>Read the result <ArrowRight size={19} aria-hidden="true"/></Link>
    </div>
    {item.conclusion&&<div className="home-work-conclusion"><span className="conclusion-mark" aria-hidden="true">✓</span><div><p className="conclusion-label">What we learned</p><p>{item.conclusion}</p></div></div>}
   </article>)}
  </div>}
  <div className="open-board accepted-links">
   <Link href="/tasks?status=solved" prefetch={false}>All accepted work</Link>
   {directory}
  </div>
 </section>;
}

'use client';
import {useEffect,useRef,type ReactNode} from 'react';

export default function BoardForm({children}:{children:ReactNode}){
 const form=useRef<HTMLFormElement>(null);
 useEffect(()=>{
  // A back/forward cache entry retains edits from just before submission.
  // Restore the server defaults for that history entry, including selects.
  const restore=(event:PageTransitionEvent)=>{if(event.persisted)form.current?.reset()};
  window.addEventListener('pageshow',restore);
  return ()=>window.removeEventListener('pageshow',restore);
 },[]);
 return <form ref={form} className="board-filters" method="get" action="/tasks" autoComplete="off">{children}</form>;
}

'use client';
import {useState} from 'react';
import {Share2} from 'lucide-react';
import {copyPublicText} from '@/lib/clipboard';

export default function TaskShare({title,url,compact=false,label='Share task',tabIndex}:{title:string;url:string;compact?:boolean;label?:string;tabIndex?:number}){
 const [status,setStatus]=useState<'idle'|'working'|'copied'|'manual'>('idle');
 async function share(){
  if(status==='working')return;
  setStatus('working');
  const data={title,url};
  try{
   if(navigator.share&&(!navigator.canShare||navigator.canShare(data))){
    await navigator.share(data);
    setStatus('idle');
    return;
   }
  }catch(error){
   if((error as {name?:string}|null)?.name==='AbortError'){setStatus('idle');return;}
  }
  try{await copyPublicText(url);setStatus('copied');}
  catch{setStatus('manual');}
 }
 return <div className={compact?'task-share task-share-compact':'task-share'}>
  <button type="button" className={compact?undefined:'tech-button solid'} aria-label={label} tabIndex={tabIndex} disabled={status==='working'} onClick={share}><Share2 size={16} aria-hidden="true"/>{!compact&&' Share'}</button>
  <span className={compact&&status==='manual'?'task-share-status sr-only':'task-share-status'} role="status">{status==='copied'?'Link copied':status==='manual'?'Copy the link below.':''}</span>
  {status==='manual'&&<input className="task-share-url" aria-label="Task link" tabIndex={tabIndex} readOnly value={url} onFocus={event=>event.currentTarget.select()}/>}
 </div>;
}

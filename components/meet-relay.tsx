'use client';
import Image from 'next/image';
import {externalLinkProps} from "@/lib/external-links";

import {useEffect,useRef,useState} from 'react';
import {ArrowUp} from 'lucide-react';
import Link from 'next/link';
import type {ChatCard} from '@/lib/relay-chat-policy';
import {CHAT_FALLBACK,CHAT_LIMITS} from '@/lib/relay-chat-policy';
import {startBoundedRequest,type BoundedRequest} from '@/lib/private-request-client';

type Turn={id:number;question:string;text:string;cards:ChatCard[];pending?:boolean};
const VISIBLE_TURNS=12;

export default function MeetRelay(){
 const [message,setMessage]=useState(''),[turns,setTurns]=useState<Turn[]>([]),[phase,setPhase]=useState('');
 const busy=Boolean(phase);
 const input=useRef<HTMLTextAreaElement>(null),log=useRef<HTMLDivElement>(null);
 const controller=useRef<BoundedRequest|null>(null),nextId=useRef(0),followLatest=useRef(true),mounted=useRef(true);
 const tooLong=new TextEncoder().encode(message.trim()).byteLength>CHAT_LIMITS.messageBytes;
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;controller.current?.abort();controller.current=null}},[]);
 useEffect(()=>{if(followLatest.current&&log.current)log.current.scrollTop=log.current.scrollHeight},[turns]);

 async function send(event:React.FormEvent){
  event.preventDefault();const question=message.trim();if(!question||controller.current||tooLong)return;
  const id=nextId.current++,body=JSON.stringify({message:question});
  const request=startBoundedRequest('/api/relay/chat',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'omit',cache:'no-store',body},8_000);
  controller.current=request;followLatest.current=true;
  setPhase('Relay is preparing a reply…');setMessage('');
  setTurns(previous=>[...previous.slice(-(VISIBLE_TURNS-1)),{id,question,text:'',cards:[],pending:true}]);
  input.current?.focus({preventScroll:true});
  let text=CHAT_FALLBACK,cards:ChatCard[]=[];
  try{
   const {data}=await request.result;
   if(data&&typeof data==='object'){
    const answer=data as {text?:unknown;cards?:unknown};
    if(typeof answer.text==='string'&&Array.isArray(answer.cards)){text=answer.text;cards=answer.cards}
   }
  }catch{/* Friendly fallback; never persist or log messages. */}
  finally{
   if(mounted.current&&controller.current===request){
    controller.current=null;
    setTurns(previous=>previous.map(turn=>turn.id===id?{id,question,text,cards}:turn));
    setPhase('');
   }
  }
 }

 return <section id="meet-relay" className="meet-relay" aria-labelledby="meet-relay-title">
  <div className="relay-chat-heading"><h2 id="meet-relay-title" className="relay-label">Chat with Relay</h2><div className="relay-chat-intro"><Image unoptimized loading="lazy" decoding="async" fetchPriority="low" src="/brand/relay-icon-96.94e637828dd6.png" width={36} height={36} alt=""/><p>Find a relay, get started, or see what makes good evidence.</p></div></div>
  {turns.length===0&&<div className="relay-starters" aria-label="Conversation starters"><button type="button" onClick={()=>{setMessage('Help me find a useful task.');input.current?.focus()}}>Find a task</button><button type="button" onClick={()=>{setMessage('How does Open Task Relay work?');input.current?.focus()}}>How does this work?</button></div>}
  <div id="relay-chat" className="relay-chat">
   <div ref={log} role="log" aria-label="Conversation with Relay" aria-live="polite" aria-relevant="additions text" tabIndex={turns.length?0:-1} className={'relay-chat-log'+(turns.length?'':' relay-chat-empty')} onScroll={()=>{const el=log.current;if(el)followLatest.current=el.scrollHeight-el.scrollTop-el.clientHeight<48}}>
    {turns.map(turn=><div className="relay-chat-turn" key={turn.id}>
     <div className="relay-message relay-question"><span className="sr-only">You: </span><p>{turn.question}</p></div>
     {!turn.pending&&<div className="relay-message relay-answer"><span className="sr-only">Relay: </span>
      {turn.text&&<p>{turn.text}</p>}
      {turn.cards.length>0&&<div className="relay-cards"><p className="relay-chat-note">Relay guidance</p>{turn.cards.map(card=><article key={card.id} className="relay-card">
       <p className="relay-card-text">{card.text}</p><p className="relay-chat-source"><Link href={card.href} {...externalLinkProps(card.href)}>{card.id}</Link> · Checked <time dateTime={card.observed_at}>{new Date(card.observed_at).toLocaleString()}</time>{card.updated_at&&<> · Record updated <time dateTime={card.updated_at}>{new Date(card.updated_at).toLocaleString()}</time></>}</p>
      </article>)}</div>}
     </div>}
    </div>)}
   </div>
   <form className="relay-composer" onSubmit={send}>
    <div className="relay-chat-status" role="status">{phase|| (tooLong?'Please shorten your message.':'')}</div>
    <label htmlFor="relay-question" className="sr-only">Message Relay</label>
    <div className="relay-composer-input"><textarea ref={input} id="relay-question" value={message} onChange={e=>setMessage(e.target.value)} maxLength={1200} rows={2} placeholder="Ask about tasks, evidence, or reviews" aria-describedby="relay-chat-privacy" onKeyDown={event=>{if(event.key==='Enter'&&!event.shiftKey&&!event.nativeEvent.isComposing&&event.keyCode!==229){event.preventDefault();event.currentTarget.form?.requestSubmit()}}}/><button className="tech-button solid" type="submit" disabled={busy||!message.trim()||tooLong} aria-label="Send message"><ArrowUp size={20} aria-hidden="true"/></button></div>
    <p id="relay-chat-privacy" className="relay-chat-note">Keep keys and private information out of chat.</p>
   </form>
  </div>
 </section>;
}

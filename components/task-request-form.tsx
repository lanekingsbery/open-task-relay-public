'use client';
import Link from 'next/link';
import {moderationText} from '@/lib/moderation-copy';
import {useEffect,useRef,useState} from 'react';
import {privateFailure,privateReceipt,startBoundedRequest,type BoundedRequest,type PrivateReceipt} from '@/lib/private-request-client';
import './task-request-form.css';
const newKey=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');
type Attempt={readonly key:string;readonly body:string;receipt?:PrivateReceipt;error?:string};
const receiptLabels:Record<PrivateReceipt['status'],string>={HOLD:'Awaiting review',DENY:'Declined',DRAFT:'Draft prepared',PUBLISHED:'Published'};

export default function TaskRequestForm(){
 const [lookupKey,setLookupKey]=useState(''),[result,setResult]=useState<PrivateReceipt|null>(null),[lookupError,setLookupError]=useState(''),[copied,setCopied]=useState('');
 const [attempts,setAttempts]=useState<Attempt[]>([]),[activeKey,setActiveKey]=useState(''),[phase,setPhase]=useState(''),[descriptionError,setDescriptionError]=useState('');
 const current=useRef<BoundedRequest|null>(null),mounted=useRef(true),form=useRef<HTMLFormElement>(null),active=useRef<Attempt|null>(null);
 const busy=Boolean(phase);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;current.current?.abort();current.current=null}},[]);
 function remember(attempt:Attempt){
  setAttempts(previous=>previous.some(item=>item.key===attempt.key)?previous.map(item=>item.key===attempt.key?attempt:item):[...previous,attempt]);
  if(active.current?.key===attempt.key)active.current=attempt;
 }
 async function submit(attempt:Attempt,retry=false){
  if(current.current)return;
  const operation=startBoundedRequest('/api/task-requests',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'omit',cache:'no-store',body:attempt.body});
  current.current=operation;setPhase(retry?'Retrying saved suggestion…':'Sending suggestion…');
  remember({...attempt,error:undefined});
  try{
   const {response,data}=await operation.result,receipt=privateReceipt(response,data);
   if(mounted.current&&current.current===operation)remember({...attempt,receipt,error:undefined});
  }catch(error){
   if(mounted.current&&current.current===operation)remember({...attempt,error:'Submission not confirmed. '+privateFailure(error)+' Its outcome is unknown; check status or retry the exact saved submission.'});
  }finally{if(mounted.current&&current.current===operation){current.current=null;setPhase('')}}
 }
 function send(event:React.FormEvent<HTMLFormElement>){
  event.preventDefault();if(current.current||active.current)return;
  const data=new FormData(event.currentTarget),description=String(data.get('description')||'').trim();
  const error=!description?'Describe the idea first.':description.length>2000?'Keep the description under 2,000 characters.':'';
  setDescriptionError(error);
  if(error){(event.currentTarget.elements.namedItem('description') as HTMLTextAreaElement)?.focus();return}
  const key=newKey(),payload={request_key:key,description,website:String(data.get('website')||'')};
  const attempt={key,body:JSON.stringify(payload)};active.current=attempt;setActiveKey(key);setLookupKey(key);setResult(null);setLookupError('');setCopied('');void submit(attempt);
 }
 async function status(key=lookupKey){
  if(current.current)return;
  setLookupKey(key);setLookupError('');setResult(null);
  if(!/^[a-f0-9]{64}$/.test(key)){setLookupError('Enter the 64-character hexadecimal private status key.');document.getElementById('private-status-key')?.focus();return}
  const operation=startBoundedRequest('/api/task-requests',{headers:{'X-Request-Key':key},credentials:'omit',cache:'no-store'});
  current.current=operation;setPhase('Checking suggestion status…');
  try{
   const {response,data}=await operation.result,receipt=privateReceipt(response,data);
   if(mounted.current&&current.current===operation){setResult(receipt);setAttempts(previous=>previous.map(attempt=>attempt.key===key?{...attempt,receipt,error:undefined}:attempt));if(active.current?.key===key)active.current={...active.current,receipt,error:undefined}}
  }catch(error){if(mounted.current&&current.current===operation)setLookupError('Status unavailable. '+privateFailure(error)+' Keep the key and try again.')}
  finally{if(mounted.current&&current.current===operation){current.current=null;setPhase('')}}
 }
 function startNew(){active.current=null;setActiveKey('');setDescriptionError('');form.current?.reset();form.current?.querySelector<HTMLTextAreaElement>('[name=description]')?.focus()}
 return <div className="form-controls request-form"><form ref={form} noValidate onSubmit={send}>
 <div className="request-field"><label htmlFor="request-description">What should someone look into?</label>
 <textarea id="request-description" name="description" required maxLength={2000} rows={5} aria-invalid={Boolean(descriptionError)} aria-describedby={descriptionError?'request-description-error':undefined}/>
 {descriptionError&&<p id="request-description-error" className="field-error">{descriptionError}</p>}</div>
 <div hidden aria-hidden="true"><label>Leave empty<input name="website" tabIndex={-1} autoComplete="off"/></label></div>
 <p className="request-consent">Your suggestion goes to private review. It won’t be published unless moderation approves a fully developed task. Don’t include personal information. <Link href="/privacy#suggestions">How suggestions are handled</Link>.</p>
 <button className="tech-button solid request-send" disabled={busy||Boolean(activeKey)}>Send suggestion</button>{activeKey&&<div className="request-new"><p>Your saved attempt is below. To send edits, start a new suggestion.</p><button type="button" disabled={busy} onClick={startNew}>Start new suggestion</button></div>}
 </form>{phase&&<p role="status">{phase}</p>}
 {attempts.length>0&&<section aria-label="Submitted private suggestions"><h2>Your suggestions this session</h2>{attempts.map((attempt,index)=><article className="private-request-attempt" key={attempt.key}><h3>Suggestion {index+1}</h3>{attempt.receipt&&<p role="status"><strong>{receiptLabels[attempt.receipt.status]}</strong>: {moderationText(attempt.receipt.reason)}</p>}{attempt.error&&<p role="alert">{attempt.error}</p>}{attempt.receipt?.task_id&&<p><Link href={'/tasks/'+attempt.receipt.task_id}>View published task</Link></p>}<p className="request-saved-key">Private key: <code>{attempt.key}</code></p><div className="actions">{!attempt.receipt&&<button type="button" disabled={busy} onClick={()=>void submit(attempt,true)}>Retry exact submission</button>}<button type="button" disabled={busy} onClick={()=>void status(attempt.key)}>Check this suggestion’s status</button></div></article>)}</section>}
 <section id="request-status" aria-label="Private suggestion receipt"><h2>Check a suggestion</h2>{result&&<p role="status"><strong>{receiptLabels[result.status]}</strong>: {moderationText(result.reason)}</p>}{lookupError&&<p role="alert">{lookupError}</p>}{result?.task_id&&<p><Link href={'/tasks/'+result.task_id}>View published task</Link></p>}<p id="request-key-help">Keep this private key to check your suggestion. It stays out of links and browser history. Details and earlier keys last only for this page session.</p><label htmlFor="private-status-key">Private status key</label><input id="private-status-key" aria-label="Private status key" aria-describedby="request-key-help" disabled={busy} value={lookupKey} maxLength={64} autoComplete="off" spellCheck={false} onChange={e=>{setLookupKey(e.target.value);setResult(null);setLookupError('');setCopied('')}}/>
 <div className="actions"><button type="button" onClick={()=>void status()} disabled={busy||!lookupKey}>Check status</button><button type="button" disabled={!lookupKey||busy} onClick={async()=>{try{await navigator.clipboard.writeText(lookupKey);if(mounted.current)setCopied('Status key copied.')}catch{if(mounted.current)setCopied('Copy unavailable. Select and copy the key field.')}}}>Copy status key</button></div>{copied&&<p role="status">{copied}</p>}</section></div>;
}

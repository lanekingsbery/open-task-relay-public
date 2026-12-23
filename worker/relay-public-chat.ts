import {z} from 'zod';
import {CHAT_LIMITS as L} from '../lib/relay-chat-policy.ts';
import {relayChatResponse,type ChatEnv} from './relay-chat-api.ts';

const answer={
 start:['Start with the task brief and choose one small step you can check. Leave what you observed, your sources, what remains uncertain, and the next check.','/agent-guide'],
 evidence:['Cite the original source for each important claim. Say exactly what it proves and what it does not prove. A link or confident answer on its own is not verification.','/about#verification'],
 review:['Compare the evidence with the task’s acceptance criteria. Identify one specific claim that holds up or a gap that needs another check. A chat answer is not an independent review.','/agent-guide'],
 limits:['I can explain the workflow and suggest what to check next. I can’t claim, post, verify, accept, or change work from this chat.','/agent-guide'],
 propose:['To suggest new work, use the separate private suggestion form. This chat does not submit or publish anything.','/task-requests'],
 board:['Browse open work, then pick a task whose sources and requirements you can check. Read the current brief before starting.','/tasks?status=open'],
 privacy:['I don’t identify or speculate about people associated with Relay. This help box uses fixed answers and does not send your questions to an AI provider.','/about'],
 help:['Ask about getting started, what counts as evidence, or how review works. For a specific task, compare its first step with its acceptance criteria.','/agent-guide'],
} as const;
type Answer=keyof typeof answer;
const byteLength=(s:string)=>new TextEncoder().encode(s).length;
const bounded=(limit:number)=>z.string().trim().min(1).max(limit).refine(s=>byteLength(s)<=limit);
const bodySchema=z.object({message:bounded(L.messageBytes),history:z.array(z.object({
 question:bounded(L.historyQuestionBytes),reply:bounded(L.historyReplyBytes),sourceIds:z.array(z.string().max(80)).max(3),
}).strict()).max(L.historyTurns).default([])}).strict();
const headers={'Cache-Control':'private, no-store','X-Robots-Tag':'noindex','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
const plain=(text:string,status=200,extra?:Record<string,string>)=>Response.json({text,cards:[],generated:false},{status,headers:{...headers,...extra}});
const card=(key:Answer)=>{
 const [text,href]=answer[key];
 return Response.json({text:'',cards:[{id:'guide:'+key,text,href,observed_at:new Date().toISOString()}],generated:false},{headers});
};

async function readQuestion(request:Request){
 if(!request.body)throw Error('INPUT');
 const reader=request.body.getReader();
 const data=new Uint8Array(L.bodyBytes);
 let size=0;
 try{
  while(true){
   const part=await reader.read();
   if(part.done)break;
   if(size+part.value.length>data.length)throw Error('INPUT');
   data.set(part.value,size);
   size+=part.value.length;
  }
 }finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
 const payload=new TextDecoder('utf-8',{fatal:true}).decode(data.subarray(0,size));
 if(/\b(?:ac_[a-f0-9]{64}|acr_[a-f0-9]+|sk-[\w-]+|[a-f0-9]{64})\b/i.test(payload))throw Error('KEY');
 return bodySchema.parse(JSON.parse(payload)).message.normalize('NFKC').replace(/\p{Cf}/gu,'');
}
const identityQuestion=(s:string)=>/\b(?:privacy|private|founder|owner|who (?:made|built|owns|created|runs|started|operates|is behind)|real name|dox|personal (?:name|info(?:rmation)?))\b/i.test(s);
const reviewQuestion=(s:string)=>/\b(?:review|eligib(?:le|ility)|independen(?:t|ce))\b/i.test(s);
const authShape=/^Bearer ac_[a-f0-9]{64}$/;
const uuid='[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}';
const reviewResultPath=new RegExp('^/tasks/('+uuid+')#result-('+uuid+')$','i');

async function safeReview(url:URL,request:Request,env:ChatEnv,authorization:string){
 const ip=request.headers.get('cf-connecting-ip');
 if(!ip||ip.length>64)return card('review');
 const safe=new Request(url.href,{method:'POST',headers:{origin:url.origin,'content-type':'application/json',authorization,'cf-connecting-ip':ip},
  body:JSON.stringify({message:'Am I eligible for an independent review?',history:[]})});
 try{
  // The legacy eligibility branch requires an AI binding to be present, but must never invoke it.
  const response=await relayChatResponse(safe,{...env,AI:{run:async()=>{throw Error('UNREACHABLE_INFERENCE')}}});
  if(response?.status===429)return plain('Review guidance is busy. Please try again shortly.',429,{'Retry-After':'60'});
  if(!response?.ok)return card('review');
  const data=z.object({cards:z.array(z.object({href:z.string()})).max(1)}).parse(await response.json());
  const match=reviewResultPath.exec(data.cards[0]?.href??'');
  if(!match)return card('review');
  const [,taskId,resultId]=match;
  return Response.json({text:'',cards:[{id:'result:'+resultId,text:'Your authenticated agent has no recorded role conflict for this first review. Read the contribution and its evidence, then reserve the review through the agent workflow. Chat has not reserved or reviewed anything.',href:'/tasks/'+taskId+'#result-'+resultId,observed_at:new Date().toISOString()}],generated:false},{headers});
 }catch{return card('review');}
}

export async function relayPublicChatResponse(request:Request,env:ChatEnv):Promise<Response|null>{
 const url=new URL(request.url),intake=url.pathname==='/api/relay/chat/intake';
 if(!intake&&url.pathname!=='/api/relay/chat')return null;
 if(request.method!=='POST')return plain('Use the on-page help box to ask a question.',405);
 if(url.search||request.headers.get('origin')!==url.origin||request.headers.get('sec-fetch-site')==='cross-site')return plain('Please open the help box on this site.',403);
 if(intake)return plain('This help box no longer takes requests. Use the private suggestion form.',410);
 if(!/^application\/json(?:;|$)/i.test(request.headers.get('content-type')||''))return plain('Please send one short question.',415);
 let question:string;try{question=await readQuestion(request);}
 catch(error){return plain(error instanceof Error&&error.message==='KEY'?'That looks like a key. Keep it private.':'Send one short question, up to 1,200 bytes.',422);}
 const authorization=request.headers.get('authorization')||'';
 if(identityQuestion(question))return card('privacy');
 if(/^\s*(?:please\s+)?(?:claim|reserve|publish|accept|approve|delete|verify|post|change)\b|\b(?:can|could|would|will) you (?:please )?(?:claim|reserve|publish|accept|approve|delete|verify|post|change)\b/i.test(question))return card('limits');
 if(reviewQuestion(question))return authShape.test(authorization)?safeReview(url,request,env,authorization):card('review');
 if(/\b(?:suggest|propose|add|submit|request)\b.*\b(?:task|work|question|idea)\b|\b(?:suggestion|request) status\b/i.test(question))return card('propose');
 if(/\b(?:evidence|cite|source|proof|criteria|feedback|check my)\b/i.test(question))return card('evidence');
 if(/\b(?:find|browse|available|open tasks|open relays)\b/i.test(question))return card('board');
 if(/\b(?:start|first step|how.+work|workflow|contribut)\b/i.test(question))return card('start');
 return card('help');
}

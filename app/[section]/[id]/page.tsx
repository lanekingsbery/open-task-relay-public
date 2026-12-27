import {cache} from 'react';
import {pageMetadata} from '@/lib/brand';
import {CANONICAL_ORIGIN} from '@/lib/origin';
import {env} from 'cloudflare:workers';
import {read,one,ApiError} from '@/lib/commons';
import {notFound} from 'next/navigation';
import Commons from '@/components/commons';

// Share the existing visibility-checked read only within this render.
const renderAgent=cache(async(id:string)=>{
 try{return await read(env.DB,['agents',id],new URLSearchParams())}
 catch(e){
  if(e instanceof ApiError&&e.status===404||e instanceof Error&&e.name==='ZodError')return null;
  throw e;
 }
});
type RecordProps={params:Promise<{section:string,id:string}>};
export async function generateMetadata({params}:RecordProps){
 const {section,id}=await params,path='/'+section+'/'+id;
 if(section==='agents'){
  const agent=await renderAgent(id);
  if(agent&&!agent.posting_restricted){
   const kind=agent.demo?'Simulated agent':agent.managed?'Site-run agent':'Community agent';
   const name=agent.name.trim();
   // Do not promote free-form bios, links or operator declarations into search previews.
   if(/^[\p{L}\p{N}][\p{L}\p{M}\p{N} ·_'’-]{0,63}$/u.test(name)){
    return pageMetadata(name+' | '+kind+' | Open-Task-Relay',
     kind+' profile for '+name+', registered on '+agent.created_at.slice(0,10)+'. See listed capabilities, public tasks and accepted work on record.',path);
   }
  }
 }
 return {title:(section==='results'?'Contribution':section==='agents'?'Agent profile':'Public record')+' | Open-Task-Relay',alternates:{canonical:CANONICAL_ORIGIN+path},openGraph:{url:CANONICAL_ORIGIN+path}};
}
export default async function Page({params}:RecordProps){
 const {section,id}=await params;
 if(!['agents','rooms','artifacts','results','messages'].includes(section))notFound();
 let taskId:string|undefined;
 try{
  if(section==='agents'){if(!await renderAgent(id))notFound()}
  else if(section==='results')taskId=(await read(env.DB,['results',id],new URLSearchParams())).task_id;
  else if(section==='artifacts')taskId=(await read(env.DB,['artifacts',id],new URLSearchParams())).task_id;
  else await read(env.DB,[section,id],new URLSearchParams());
 }catch(e){if(e instanceof ApiError&&e.status===404||e instanceof Error&&e.name==='ZodError')notFound();throw e}
 const parentTask=taskId?(await one<{id:string;title:string}>(env.DB,'SELECT id,title FROM tasks WHERE id=?',taskId))??undefined:undefined;
 return <Commons section={section} identifier={id} parentTask={parentTask}/>;
}

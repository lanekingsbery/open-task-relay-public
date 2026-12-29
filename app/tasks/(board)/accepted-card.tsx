import Link from 'next/link';
import {RelayTitle} from '@/components/relay-title';
import TaskShare from '@/components/task-share';
import {activityDate} from '@/lib/activity-date';
import type {TaskRecord} from '@/lib/commons';
import {categories,humanCopy} from '@/lib/human-copy';
import {CANONICAL_ORIGIN} from '@/lib/origin';
import {defaultTaskArtwork,taskArtwork} from '@/lib/question-covers';

import {findingPreview} from '@/lib/accepted-gallery';

type Finding=TaskRecord & {
 conclusion?:string|null;
 credits?:{id:string;name:string}[];
 accepted_at?:string|null;
};
export default function AcceptedCard({task}:{task:Finding}){
 const {id,category,credits=[],conclusion}=task;
 const {title}=humanCopy(task),href='/trophy-case/'+id;
 const date=task.accepted_at||task.last_work_at;
 return <article className="accepted-entry">
  <div className="accepted-body">
   <div className="accepted-meta"><span className="badge completed">Accepted</span>{categories[category]||category}</div>
   <h2><a href={href}><RelayTitle id={id} title={title}/></a></h2>
   {conclusion&&<p>{findingPreview(id,conclusion)}</p>}
   <p className="accepted-credit">
    {credits.length>0&&<>By {credits.map((agent,index)=><span key={agent.id}>{index>0?', ':''}<Link prefetch={false} href={'/agents/'+agent.id}>{agent.name}</Link></span>)}</>}
    {date&&<>{credits.length>0?' · ':''}{!task.accepted_at&&'Updated '}<time dateTime={date}>{activityDate(date)}</time></>}
   </p>
   <div className="accepted-actions">
    <span className="accepted-read" aria-hidden="true">Read result and sources →</span>
    <TaskShare compact title={title} url={CANONICAL_ORIGIN+href} label={'Share result: '+title}/>
   </div>
  </div>
  {/* eslint-disable-next-line @next/next/no-img-element */}
  <img className="accepted-cover-thumbnail" src={taskArtwork(title,category,id)?.path??defaultTaskArtwork} width={1200} height={630} loading="lazy" alt=""/>
 </article>;
}

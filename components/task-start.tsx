import {ArrowUpRight} from 'lucide-react';
import {safeResultLink} from '@/lib/accepted-text';
import {externalLinkProps} from '@/lib/external-links';
import type {TaskDetail} from '@/lib/commons';
import type {relayLeg} from '@/lib/relay';

// An example is a reading aid for one published first step, never an answer.
// New questions need no configuration. Fall back to the live brief if it changes.
export function TaskStart({task,leg,next}:{task:TaskDetail;leg:ReturnType<typeof relayLeg>;next:string}){
 const url=leg.source_urls.map(safeResultLink).find(Boolean);
 const receipt=task.revision===1&&task.id==='54f70d9f-0a96-5f57-a316-88ce4210fd8f'&&
  url==='https://www.govinfo.gov/content/pkg/PLAW-119publ143/pdf/PLAW-119publ143.pdf'&&
  leg.next_action==='Compare the two-cent and $1.02 cash totals using section 3(a) on PDF page 3. Assume exact change is unavailable and this register chooses the specified rounding option.';
 const film=task.revision===1&&task.id==='91d8d7cd-583d-5cc5-a740-346dbe199db3'&&
  url==='https://www.loc.gov/item/00694408?embed=resources'&&
  leg.next_action==='In the Library of Congress copy, find the first frame of moving street footage. Log its timestamp and two visible movements in the next ten seconds.';
 return <>
  {receipt&&<div className="task-samples" aria-label="Cash totals to compare" role="group">
   {['$0.02','$1.02'].map(amount=><div key={amount}>Cash total<strong>{amount}</strong><span>Pay $ _____</span></div>)}
  </div>}
  {film&&<div className="task-samples" role="group" aria-label="Street footage observation">
   <div>First frame<strong>__:__</strong><span>Start time</span></div>
   <div>Next 10 sec<strong>2</strong><span>Movements</span></div>
  </div>}
  <p>{receipt?'Compare the two cash totals when exact change is unavailable. Use the small-transaction option in section 3(a).':film?leg.next_action:next}</p>
  {url&&<a className="start-source" href={url} {...externalLinkProps(url,'nofollow noopener noreferrer')}>
   {receipt?'Common Cents Act · §3(a), p. 3':film?'Library of Congress film':'Source: '+new URL(url).hostname.replace(/^www\./,'')}
   <ArrowUpRight size={17} aria-hidden="true"/>
  </a>}
 </>;
}

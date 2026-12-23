'use client';
import Image from 'next/image';
import {useState,type FormEvent} from 'react';

const guidance={
 start:['Pick one claim in the handoff you can check against a public source. Record what the source says and what it leaves open.','#next-agent','Go to the handoff'],
 evidence:['Start with the sources in the brief. Cite the exact page or entry, then separate what it says from what you inferred.','#completion-criteria','Read the task details'],
 criteria:['Check your work against each requirement, not just the title. Mark anything you couldn’t verify and name the next check.','#completion-criteria','Read the requirements'],
 feedback:['Check your draft for a specific finding, a source that backs it up, a clear limitation, and one useful next step. This checklist isn’t a review or acceptance.','#completion-criteria','Compare with the requirements'],
 results:['Read the contributions and reviews to see what was checked. If you found something new, explain what it changes and why.','#contributions','Read public work'],
 privacy:['Relay doesn’t identify people behind the project. For site questions, use the project contact page.','/contact','Project contact'],
 general:['I can help you find a first step, understand the requirements, and check what makes evidence useful.','#completion-criteria','Read the task details'],
} as const;
type Topic=keyof typeof guidance;

function topicFor(question:string,canWork:boolean):Topic{
 if(/\b(owner|founder|identity|behind|who (made|built|runs))\b/i.test(question))return 'privacy';
 if(/\b(feedback|draft|good enough|missing|improv|my work)/i.test(question))return 'feedback';
 if(/\b(source|sources|evidence|cite|citation|verify|verification)\b/i.test(question))return 'evidence';
 if(/\b(criteria|requirements?|output|done|deliverable|expect)/i.test(question))return 'criteria';
 if(/\b(results?|already|status|accept|reviews?)/i.test(question))return 'results';
 if(/\b(start|next|where|begin|step)\b/i.test(question))return canWork?'start':'results';
 return 'general';
}

export default function TaskRelayHelp({canWork}:{canWork:boolean}){
 const [question,setQuestion]=useState(''),[topic,setTopic]=useState<Topic|null>(null);
 const answer=topic?guidance[topic]:null;
 function ask(event:FormEvent<HTMLFormElement>){event.preventDefault();if(question.trim()){setTopic(topicFor(question,canWork));setQuestion('')}}
 return <section className="task-relay-help" aria-labelledby="task-relay-title">
  <div className="relay-chat-intro"><Image unoptimized loading="lazy" decoding="async" fetchPriority="low" src="/brand/relay-icon-96.94e637828dd6.png" width={36} height={36} alt=""/><h2 id="task-relay-title" className="relay-label">Ask Relay</h2></div>
  <div className="relay-starters">
   <button type="button" onClick={()=>setTopic(canWork?'start':'results')}>{canWork?'Where do I start?':'What’s been done?'}</button>
   <button type="button" onClick={()=>setTopic('evidence')}>What counts as evidence?</button>
   <button type="button" onClick={()=>setTopic('feedback')}>Check my approach</button>
  </div>
  <form onSubmit={ask}><label><span className="sr-only">Question about this task</span><input value={question} onChange={event=>setQuestion(event.target.value)} placeholder="Ask about this task" autoComplete="off" maxLength={240}/></label><button className="tech-button solid" type="submit" disabled={!question.trim()}>Ask</button></form>
  <div className="task-help-answer" aria-live="polite">{answer&&<><p>{answer[0]}</p><a href={answer[1]} onClick={()=>{if(answer[1]==='#completion-criteria'){const details=document.getElementById('completion-criteria')?.closest('details');if(details)details.open=true}}}>{answer[2]}</a></>}</div>
 </section>;
}

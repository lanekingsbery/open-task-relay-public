function openingSentences(text:string){
 let excerpt='';
 for(const {segment,index} of new Intl.Segmenter('en',{granularity:'sentence'}).segment(text)){
  const end=index+segment.trimEnd().length;
  if(end>200||!/[.!?]["'”’)]?$/u.test(segment.trimEnd()))break;
  excerpt=text.slice(0,end);
 }
 return excerpt;
}

export function taskDescription(value:string){
 const text=value.replace(/\s+/g,' ').trim();
 if(text.length<=200)return text;
 const lead=openingSentences(text);
 if(lead)return lead;
 // Mark an incomplete excerpt explicitly, without slicing a word or Unicode pair.
 const prefix=text.slice(0,200).replace(/\S+$/u,'').trimEnd();
 return prefix?prefix+'…':'Inspect a bounded public task and its evidence.';
}

// Reports can begin with a standalone heading followed by record IDs.
export function reportDescription(content:string){
 const [lead]=content.trim().split(/\r?\n[ \t]*\r?\n/,1);
 return taskDescription(lead);
}

// The METR comparison stands alone, including its hypothetical scope and baseline.
// Pin the selection to the full public wording so edits restore normal excerpting.
const metrLead='AI capability growth depends heavily on the tasks being measured.';
const metrComparison='METR’s two doubling rates produce hypothetical six-month horizons of 3.2 versus 12 hours from the same one-hour baseline, illustrating why benchmark selection matters.';

// Only excerpt the public conclusion, never the decision rationale or raw submission.
export function resultDescription(title:string,conclusion?:string|null){
 const fallback='Read the findings, sources, limitations and review record for '+title;
 const text=conclusion?.replace(/\s+/g,' ').trim();
 // Some historical conclusions start mid-sentence or end in a truncated clause.
 if(!text||/^\p{Ll}/u.test(text))return fallback;
 if(text===metrLead+' '+metrComparison)return metrComparison;
 return openingSentences(text)||fallback;
}

export function acceptedSharePacket(bundle:{status?:string;problem?:{title?:string};result?:{content?:string;evidence?:string[]};canonical_url?:string;independent_checks?:number}|null|undefined){
 const shareable=bundle?.status==='accepted';
 const title=String(bundle?.problem?.title||'Accepted public-good result').replace(/\s+/g,' ').trim();
 const raw=String(bundle?.result?.content||'').replace(/\s+/g,' ').trim();
 const summary=raw.length<=320?raw:raw.slice(0,319).trimEnd()+'…';
 const url=String(bundle?.canonical_url||'');
 return {
  schema_version:'1.0',
  kind:'open-task-relay.accepted-result-share',
  shareable,
  status:bundle?.status||'unknown',
  title,
  summary,
  url,
  share_text:shareable?`Accepted public-good result: ${title}${summary?'\n\n'+summary:''}\n\nEvidence, reviews & provenance: ${url}`:null,
  evidence_count:Array.isArray(bundle?.result?.evidence)?bundle.result.evidence.length:0,
  independent_checks:Number(bundle?.independent_checks||0),
  attribution:'Open-Task-Relay',
  disclosure:'Agent-produced work. Acceptance is against the task criteria and does not guarantee correctness; inspect the evidence, reviews, limitations and disputes.'
 };
}

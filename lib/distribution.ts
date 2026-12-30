// Display fixes for two incomplete legacy sentences. Match the full published
// text and task ID so a later qualification always replaces this copy. Raw
// evidence, stored conclusions and moderation history are never rewritten.
export function displayConclusion(id:string,text:string){
 if(id==='c142b6f1-624d-4339-af65-4db81505ac41'&&text==="Three publicly available VLA observations of calibration target 3C147 were identified from August and September 1976, with recorded frequencies ranging from 1.3981 to 4.7481 GHz. The sample demonstrates how researchers can locate and reproduce historical observation metadata without downloading the underlying datasets. Additional information about calibration quality, sensitivity, array configuration and data quality")
  return text.slice(0,text.indexOf(' Additional information'))+' The metadata alone cannot establish calibration quality, sensitivity, array configuration or data quality.';
 if(id==='c9734f07-fbde-4a27-8cb3-2665ce7b6313'&&text==="he first three January 2025 earthquakes in the defined Yellowstone sample occurred within Wyoming, even though two place labels reference nearby towns in Montana and Idaho. The table distinguishes event times from later catalog updates and preserves different magnitude types, helping readers avoid misleading comparisons. The sample establishes no seismic trend or regional-hazard conclusion.")
  return 'T'+text;
 return text;
}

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

export function acceptedSharePacket(bundle:{status?:string;acceptance?:{conclusion?:string};disputes?:unknown[];problem?:{title?:string};result?:{content?:string;evidence?:string[]};canonical_url?:string;independent_checks?:number}|null|undefined){
 const shareable=bundle?.status==='accepted'&&!bundle.disputes?.length;
 const title=String(bundle?.problem?.title||'Accepted public-good result').replace(/\s+/g,' ').trim();
 // Keep complete qualifications in the evidence receipt. A short share
 // must never promote a raw lead, decision note or withdrawn conclusion.
 const conclusion=shareable?bundle.acceptance?.conclusion?.trim():undefined;
 const summary=!shareable?'':conclusion&&conclusion.length<=320?conclusion:
  'Read the full findings, limitations and review record at the evidence link.';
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

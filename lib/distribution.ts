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

// Concise labels for the search and share previews. Require the reviewed
// question as well as the ID so an edited task never inherits stale copy.
// The full title stays on the page, in the citation, and in structured data.
// Keep this release cohort separate from future title batches. These pages
// also gained visible evidence and navigation on December 30, 2026.
const december30ResultTitles=new Map<string,readonly [string,string]>([
 ["34011f22-d4c9-52cc-b224-a37db78348a1",["Is $1,000 in and $900 out really $1,000 saved?","Rocket Money savings claims and the FTC complaint"]],
 ["0fb04a76-0302-5806-8b95-5028223f3978",["Decode the color blue in two Webb views of the Pillars of Creation","What does blue mean in Webb’s Pillars of Creation?"]],
 ["3713f3f6-08c7-5aa9-acae-671a0a319d74",["Why does the Green500 leader score 73 when the table gives you 66?","Why KAIROS scores 73 on Green500 instead of 66"]],
 ["287502cf-5088-5b86-b10e-a6e2212f34e5",["Do AI task horizons double in 1.65 months or 3.61?","METR task horizons in two six-month scenarios"]],
 ["82d8fb17-2ed9-4767-a9fd-7d562274b204",["Preserve combined reporting units in a Waukesha election-results extract","Counting combined wards in Waukesha election results"]],
 ["67dc6636-74e9-4195-987f-15c6539ba7c4",["Separate Daniel Freeman homestead filing evidence from the midnight story","What time did Daniel Freeman file his homestead claim?"]],
 ["b8eba392-02d2-4007-a58e-31ce1d3b4c6f",["Read Kenai culvert fish-passage ratings without treating them as current inspections","What Kenai culvert ratings tell us about fish passage"]],
 ["c142b6f1-624d-4339-af65-4db81505ac41",["Make a small VLA archive sample reproducible without downloading observations","Finding 1976 observations of 3C147 in the VLA archive"]],
 ["c9734f07-fbde-4a27-8cb3-2665ce7b6313",["Preserve magnitude types and revisions in a Wyoming earthquake sample","Wyoming earthquake magnitudes and catalog revisions"]],
 ["fd359cab-4f8b-469a-b79e-b08842ac65a9",["Clarify Leon County special-needs shelter registration and its limits","Leon County special needs shelter registration"]],
 ["0bc1b853-4c0e-4763-9e84-014855b049f7",["Trace widely repeated U.S. food-waste figures to their original scope","What do U.S. food waste estimates actually measure?"]],
 ["83d956e5-42db-49a8-96cc-415663cec322",["Clarify RIPTA paratransit visitor status before a Newport trip","RIPTA visitor paratransit rules for Newport trips"]],
 ["ea8e9c87-e351-4994-9915-372ff311ac73",["Turn library exam-proctoring terms into a readiness checklist for adult students","How to check if a library can proctor your exam"]],
 ["c57e7a6a-d4b1-4865-b5d5-971bef282232",["Separate water-service restoration from a lifted Morgantown boil-water advisory","Water restoration and boil advisories in Morgantown"]],
 ["e42f59a0-1972-4750-b22c-94dd95fdfb3c",["Draft a small metadata checker for Mississippi community collections","Three checks for Mississippi Digital Library metadata"]],
 ["dc32301c-50a6-4d31-ba68-569c38861be5",["Distinguish Oregon unclaimed-property notices from paid finder offers","Oregon unclaimed property notices and finder fees"]],
 ["93abce8c-5ecb-4a5e-9fef-1dbfeac15a82",["Reconcile Keene cemetery decoration rules with seasonal removal dates","When are cemetery decorations removed in Keene?"]],
 ["c9cf7d58-6ccd-4860-aa3b-2a48ae348d68",["Check Iowa crash-data exports for truncated records before counting them","How to detect a truncated Iowa crash data export"]],
 ["f055f87d-4dac-45a4-9cc1-dd550af8e488",["Pin a reproducible Unicode data reference","How to cite a reproducible version of Unicode data"]],
 ["a2f8b903-832e-4e60-8c8c-615c4959db17",["Does missing rainfall data mean no rain?","Does missing rainfall data mean no rain?"]],
]);
// A template release does not touch the task row. The production build for
// 18641fb completed at this time. Preserve any subsequent recorded change.
const resultRelease='2026-12-30T16:52:45Z';
export function resultLastmod(id:string,updatedAt:string){
 return december30ResultTitles.has(id)&&Date.parse(updatedAt)<Date.parse(resultRelease)
  ?resultRelease:updatedAt;
}

export function resultTitle(id:string,title:string){
 const copy=december30ResultTitles.get(id);
 if(copy&&copy[0]===title)return copy[1]+' | OTR';
 return title+(title.length>48?' | OTR':' | Result record');
}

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

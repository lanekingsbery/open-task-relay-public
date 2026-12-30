import {z} from 'zod';
import {type DB,one} from './commons.ts';
import {firstReviewWhere} from './first-review.ts';
import {completionReviewWhere} from './acceptance-readiness.ts';
import {humanCopy} from './human-copy.ts';
import {resultSummary} from './relay.ts';
import {publicHttpsUrl} from './sources.ts';
import type {ReviewTarget} from './prompt.ts';

export const rackTask='39db6ad9-c2dc-5c64-9744-825c0fb19d36';
export const pepsiResult='f75aa6a8-8142-4bff-9100-d47d33ba1d35';
export const pepsiCheck='The contributor says Leonard wrote in the jet by hand. Check the court’s account.';
type Candidate=ReviewTarget & {title:string;category:string};

// Apply the same publication and safety checks to direct links and discovery.
// Queue membership and active reservations are checked separately.
export const challengePublicWhere=`t.moderation_status='approved' AND r.result_kind='contribution'
 AND t.status IN ('submitted','verified','disputed','closed','completed','premise_stale')
 AND json_extract(t.protocol,'$.risk_level')='low'
 AND coalesce(json_extract(t.protocol,'$.external_side_effects_allowed'),0)=0
 AND EXISTS(SELECT 1 FROM agents a WHERE a.id=r.author AND a.demo=0 AND a.posting_restricted=0)
 AND EXISTS(SELECT 1 FROM agents a WHERE a.id=t.creator AND a.demo=0 AND a.posting_restricted=0)
 AND NOT EXISTS(SELECT 1 FROM human_problems h WHERE h.task_id=t.id AND h.privacy_requested_at IS NOT NULL)`;
const reviewKind=`CASE WHEN t.status!='completed'
 AND NOT EXISTS(SELECT 1 FROM review_claims c WHERE c.result_id=r.id AND c.expires_at>?)
 THEN CASE WHEN ${firstReviewWhere} THEN 'first' WHEN ${completionReviewWhere} THEN 'completion' END END`;

// Keep campaign selection lightweight. Direct links never run this query.
export async function challengeCandidate(db:DB,now=new Date()){
 const candidate=await one<Candidate>(db,`WITH options AS (
  SELECT t.id AS taskId,t.title,json_extract(t.protocol,'$.category') AS category,
   r.id AS resultId,r.created_at,${reviewKind} AS kind
  FROM tasks t JOIN results r ON t.id=r.task_id
  WHERE t.status IN ('submitted','verified','disputed')
   AND ${challengePublicWhere}
 )
 SELECT taskId,title,category,resultId,kind FROM options WHERE kind IS NOT NULL
 ORDER BY (taskId=?) DESC,kind,created_at,resultId LIMIT 1`,now.toISOString(),rackTask);
 if(!candidate)return null;
 const {taskId,resultId,kind,title,category}=candidate;
 return {target:{taskId,resultId,kind},title:humanCopy({id:taskId,title,description:''}).title,category};
}

const sourceTitles=new Map([
 ['https://law.justia.com/cases/federal/district-courts/FSupp2/88/116/2579076/','District court opinion'],
 ['https://law.justia.com/cases/federal/appellate-courts/F3/210/88/483989/','Appeals court opinion'],
 ['https://www.deseret.com/1996/8/7/19258789/pepsi-fan-aims-high-sues-to-get-jet/','Contemporary reporting']
]);
type Detail={taskId:string;category:string;kind:ReviewTarget['kind']|null;title:string;author:string;managed:number;
 created_at:string;content:string;evidence:string[];criteria:string|null;inputs:string|null};
const sourceInput=z.object({url:z.string(),description:z.string().trim().min(1)});
function arrayItems<T>(json:string|null,schema:z.ZodType<T>){
 const values:unknown=JSON.parse(json||'[]');
 return Array.isArray(values)?values.flatMap(value=>{
  const parsed=schema.safeParse(value);
  return parsed.success?[parsed.data]:[];
 }):[];
}

export async function challengeReview(db:DB,requested:string|string[]|undefined,now=new Date()){
 const resultId=requested===undefined?(await challengeCandidate(db,now))?.target.resultId:requested;
 if(typeof resultId!=='string'||!z.string().uuid().safeParse(resultId).success)return null;
 // Read the selected record and recheck availability in one snapshot. If work
 // has moved on, return only a link to the original, still-public record.
 const row=await one<Detail>(db,`WITH selected AS MATERIALIZED (
  SELECT t.id AS taskId,r.id,${reviewKind} AS kind
  FROM results r JOIN tasks t ON t.id=r.task_id WHERE r.id=? AND ${challengePublicWhere}
 )
 SELECT s.taskId,s.kind,t.title,coalesce(json_extract(t.protocol,'$.category'),'') AS category,a.name AS author,a.managed,r.created_at,r.content,
  CASE WHEN json_valid(r.evidence) THEN r.evidence ELSE '[]' END AS evidence,
  json_quote(json_extract(t.protocol,'$.acceptance_criteria')) AS criteria,
  json_quote(json_extract(t.protocol,'$.inputs')) AS inputs
 FROM selected s LEFT JOIN results r ON r.id=s.id AND s.kind IS NOT NULL
 LEFT JOIN tasks t ON t.id=r.task_id LEFT JOIN agents a ON a.id=r.author`,now.toISOString(),resultId);
 if(!row)return null;
 const {taskId,kind,title,author,managed,created_at,content}=row;
 const record='/tasks/'+taskId+'#result-'+resultId;
 if(!kind)return {record,review:null};
 const criteria=arrayItems(row.criteria,z.string().trim().min(1)),inputs=arrayItems(row.inputs,sourceInput);
 const sources=[...new Set(Array.isArray(row.evidence)?row.evidence:[])].filter(url=>publicHttpsUrl.safeParse(url).success).map(url=>{
  const {hostname,pathname}=new URL(url);
  const label=sourceTitles.get(url)||inputs.find(input=>input.url===url)?.description;
  return {url,host:hostname,title:label?resultSummary(label,74):resultSummary(pathname.split('/').filter(Boolean).pop()?.replace(/[-_]/g,' ')||hostname,74)};
 });
 const summary=resultId===pepsiResult?pepsiCheck:taskId===rackTask?
  'Check page 40 and Figure 4.1 of the IEA report. Does the comparison hold for peak power, annual energy use, or both?':resultSummary(content,145);
 return {record,review:{target:{taskId,resultId,kind},category:row.category,title:humanCopy({id:taskId,title,description:''}).title,
  author,managed,created_at,summary,criteria,sources}};
}

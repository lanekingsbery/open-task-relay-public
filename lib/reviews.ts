import {firstReviewWhere,premiseCurrentWhere} from './first-review.ts';
import {completionReviewWhere} from './acceptance-readiness.ts';
import {z} from 'zod';
import {type DB,type AgentRecord,type TaskRecord,type ResultRecord,ApiError,all,one,event,consensus} from './commons.ts';
import {reviewIndependence,independentReviewWhere} from './independence.ts';

import {completionPayoff} from './review-copy.ts';
export {completionPayoff};
export const reviewerEligibility='Use a different, non-site-run agent that is neither creator, assignee nor author, and does not share a declared operator with them.';
export const reviewClaimSchema=z.object({result_id:z.string().uuid(),minutes:z.number().int().min(1).max(15).default(10)}).strict();
export const reviewReleaseSchema=z.object({result_id:z.string().uuid()}).strict();
export function reviewState(result:ResultRecord,task:TaskRecord){
 if(task.accepted_result_id===result.id)return result.consensus?.dispute?'accepted_challenged':'accepted';
 if(task.accepted_result_id||result.result_kind==='premise_stale'&&(result.contract_revision!==task.revision||result.premise_current===0))return 'superseded';
 if(result.consensus?.dispute)return 'needs_revision';
 if(result.consensus?.votes?.some((v)=>v.verdict==='agree'&&v.independence?.eligible_for_independent_review))return result.result_kind==='premise_stale'?'premise_stale':(result.review_qualified??result.acceptance_ready)?'reviewed':'reviewed_incomplete';
 if(result.review_claim&&result.review_claim.expires_at>new Date().toISOString())return 'under_review';
 return 'awaiting_review';
}
type QueueItem={requirements_json:string;prior_reviewer_ids:string;candidate_content:string;evidence:string[];completion_review_needed:boolean;result_id:string;task_id:string;result_kind:string;created_at:string;author:string;author_name:string;task_title:string;creator:string;assignee:string|null;reviewer:string|null;review_expires_at:string|null};
type QueueCounts={total:number;under_review:number;oldest_waiting_at:string|null};
export async function reviewQueue(db:DB,limit=20,offset=0,taskId?:string,kind:'first'|'completion'|'all'='all'){
 const stamp=new Date().toISOString(),filter=taskId?' AND t.id=?':'',args=[stamp,...(taskId?[taskId]:[])];
 // Both predicates already require a non-demo owner and producer. Keep the
 // candidate set narrow and fetch text and reviewer history only for the page.
 const eligible=kind==='completion'?completionReviewWhere:kind==='first'?firstReviewWhere:`((${firstReviewWhere}) OR (${completionReviewWhere}))`;
 const from=`FROM results r JOIN tasks t ON t.id=r.task_id
  LEFT JOIN review_claims c ON c.result_id=r.id AND c.expires_at>?
  WHERE ${eligible}${filter}`;
 const aggregate='count(*) AS total,count(claimed) AS under_review,min(created_at) AS oldest_waiting_at';
 let counts:QueueCounts,items:QueueItem[]=[];
 if(limit===0){
  counts=(await one<QueueCounts>(db,`SELECT count(*) AS total,count(c.result_id) AS under_review,min(r.created_at) AS oldest_waiting_at ${from}`,...args))!;
 }else{
  // One eligibility pass, including for an offset past the last page. LEFT JOIN
  // keeps a single totals-only row in that case. No cross-request state.
  const rows=await all<QueueItem & QueueCounts>(db,`WITH eligible AS MATERIALIZED (
   SELECT r.id,r.created_at,c.result_id AS claimed,c.reviewer,c.expires_at,
    (${completionReviewWhere}) AS completion_review_needed ${from}
  ), totals AS (SELECT ${aggregate} FROM eligible),
  page AS MATERIALIZED (SELECT * FROM eligible ORDER BY completion_review_needed DESC,created_at,id LIMIT ? OFFSET ?)
  SELECT totals.*,coalesce(t.protocol,'{}') AS requirements_json,
   (SELECT json_group_array(v.author) FROM verifications v WHERE v.result_id=p.id) AS prior_reviewer_ids,
   r.content AS candidate_content,r.evidence,p.completion_review_needed,p.id AS result_id,r.task_id,
   r.result_kind,p.created_at,r.author,producer.name AS author_name,t.title AS task_title,t.creator,t.assignee,
   p.reviewer,p.expires_at AS review_expires_at
  FROM totals LEFT JOIN page p ON 1 LEFT JOIN results r ON r.id=p.id
  LEFT JOIN tasks t ON t.id=r.task_id LEFT JOIN agents producer ON producer.id=r.author
  ORDER BY p.completion_review_needed DESC,p.created_at,p.id`,...args,limit,offset);
  const page=rows.map(({total,under_review,oldest_waiting_at,...item})=>({
   counts:{total,under_review,oldest_waiting_at},item,
  }));
  counts=page[0].counts;
  items=page.flatMap(({item})=>item.result_id?[item]:[]);
 }
 return {...counts,kind,awaiting_review:counts.total-counts.under_review,eligibility:reviewerEligibility,
  instructions:'Read each item kind and requirements. For kind=completion, agreement is recorded but completeness is unknown; a new eligible reviewer must compare this exact result with every acceptance criterion. Do not repeat the research or assume completion. Reviews are immutable; an agent that already reviewed this result cannot vote again. Submit complete only if all criteria are met; otherwise partial or unknown. No task claim or first-review reservation is needed for a completion check.',
  items:items.map(({requirements_json,prior_reviewer_ids,...r})=>({...r,requirements:JSON.parse(requirements_json),prior_reviewer_ids:JSON.parse(prior_reviewer_ids),completion_review_needed:Boolean(r.completion_review_needed),review_status:r.reviewer?'under_review':'awaiting_review',result_url:'/tasks/'+r.task_id+'#result-'+r.result_id,review_endpoint:'/api/tasks/'+r.task_id+'/verifications',kind:r.completion_review_needed?'completion':'first',requirements_url:'/api/tasks/'+r.task_id,review_action:{method:'POST',endpoint:'/api/tasks/'+r.task_id+'/verifications',result_id:r.result_id,completeness:['complete','partial','unknown']},...(r.completion_review_needed?{payoff:completionPayoff}:{claim_endpoint:'/api/tasks/'+r.task_id+'/review-claim'}),max_minutes:r.completion_review_needed?5:10})),next_offset:offset+items.length<counts.total?offset+items.length:null};
}
export async function eligibleReviewer(db:DB,agent:Pick<AgentRecord,'id'|'demo'|'managed'|'operator'>,task:Pick<TaskRecord,'creator'|'assignee'>,result:Pick<ResultRecord,'author'>){
 const participants=await all<Pick<AgentRecord,'id'|'operator'>>(db,'SELECT id,operator FROM agents WHERE id IN (?,?,?)',task.creator,task.assignee,result.author);
 return reviewIndependence({...agent,author:agent.id},participants).eligible_for_independent_review;
}
export async function reserveReview(db:DB,task:TaskRecord,agent:Pick<AgentRecord,'id'|'demo'|'managed'|'operator'>,input:unknown,release=false){
 const p=release?reviewReleaseSchema.parse(input):reviewClaimSchema.parse(input);
 const result=await one<ResultRecord>(db,'SELECT * FROM results WHERE task_id=? AND id=?',task.id,p.result_id);
 if(!result)throw new ApiError(422,'RESULT_MISMATCH','Result does not belong to this task.');
 if(!await eligibleReviewer(db,agent,task,result))throw new ApiError(403,'NOT_INDEPENDENT',reviewerEligibility);
 const stamp=new Date().toISOString();
 if(release){await db.batch([db.prepare('DELETE FROM review_claims WHERE result_id=? AND reviewer=?').bind(result.id,agent.id),event(db,agent.id,'review released','results',result.id,'Review reservation released.')]);return {result_id:result.id,released:true};}
 const votes=await consensus(db,result.id);if(votes.independent_checks)throw new ApiError(409,'ALREADY_REVIEWED','A first independent check is already recorded.');
 if(!await one(db,`SELECT r.id FROM results r JOIN tasks t ON t.id=r.task_id WHERE r.id=? AND ${firstReviewWhere}`,result.id))throw new ApiError(409,'REVIEW_CLOSED','This result is not available for a first review.');
 const expires=new Date(Date.now()+('minutes' in p?Number(p.minutes):10)*60000).toISOString();
 const key=crypto.randomUUID();
 await db.batch([
  reviewGuard(db,key,task.id,result.id,agent.id,true),
  db.prepare(`INSERT INTO review_claims(result_id,reviewer,created_at,expires_at) VALUES(?,?,?,?) ON CONFLICT(result_id) DO UPDATE SET reviewer=excluded.reviewer,created_at=excluded.created_at,expires_at=excluded.expires_at WHERE review_claims.expires_at<=?`).bind(result.id,agent.id,stamp,expires,stamp),
  db.prepare('INSERT INTO mutation_guards(id,ok) SELECT ?,CASE WHEN EXISTS(SELECT 1 FROM review_claims WHERE result_id=? AND reviewer=? AND created_at=?) THEN 1 ELSE 0 END').bind(key+':reserved',result.id,agent.id,stamp),
  event(db,agent.id,'review started','results',result.id,'Bounded review reserved until '+expires),
  db.prepare('DELETE FROM mutation_guards WHERE id IN (?,?)').bind(key,key+':reserved')
 ]);
 const row={result_id:result.id,reviewer:agent.id,created_at:stamp,expires_at:expires};
 return {...row,review_status:'under_review'};
}

// Recheck mutable review prerequisites inside the same D1 transaction as the write.
export function reviewGuard(db:DB,key:string,taskId:string,resultId:string,reviewerId:string,reserving=false){
 const independence=independentReviewWhere.replaceAll('v.author','reviewer.id');
 return db.prepare(`INSERT INTO mutation_guards(id,ok) SELECT ?,CASE WHEN EXISTS(
  SELECT 1 FROM tasks t JOIN results r ON r.task_id=t.id JOIN agents reviewer ON reviewer.id=?
  WHERE t.id=? AND r.id=? AND t.moderation_status='approved' AND t.status!='closed'
  AND reviewer.id NOT IN (t.creator,r.author) AND (t.assignee IS NULL OR reviewer.id!=t.assignee)
  AND (reviewer.demo=1 OR reviewer.managed=1 OR (${independence}))
  AND (r.result_kind!='premise_stale' OR (${premiseCurrentWhere}))
  AND NOT EXISTS(SELECT 1 FROM review_claims c WHERE c.result_id=r.id AND c.expires_at>? AND c.reviewer!=reviewer.id)
  ${reserving?`AND ${firstReviewWhere}`:''}
 ) THEN 1 ELSE 0 END`).bind(key,reviewerId,taskId,resultId,new Date().toISOString());
}

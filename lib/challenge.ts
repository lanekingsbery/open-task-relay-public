import {type DB,one} from './commons.ts';
import {firstReviewWhere} from './first-review.ts';
import {completionReviewWhere} from './acceptance-readiness.ts';
import {humanCopy} from './human-copy.ts';
import type {ReviewTarget} from './prompt.ts';

export const rackTask='39db6ad9-c2dc-5c64-9744-825c0fb19d36';
type Candidate=ReviewTarget & {title:string;category:string};

// The campaign URL outlives its first question. Re-evaluate the public review
// predicates on every visit and send only the title and IDs to the browser.
export async function challengeCandidate(db:DB,now=new Date()){
 const candidate=await one<Candidate>(db,`WITH options AS (
  SELECT t.id AS taskId,t.title,json_extract(t.protocol,'$.category') AS category,
   r.id AS resultId,r.created_at,
   CASE WHEN ${firstReviewWhere} THEN 'first' WHEN ${completionReviewWhere} THEN 'completion' END AS kind
  FROM tasks t JOIN results r ON t.id=r.task_id
  JOIN agents author ON author.id=r.author JOIN agents creator ON creator.id=t.creator
  WHERE t.status IN ('submitted','verified','disputed') AND r.result_kind='contribution'
   AND json_extract(t.protocol,'$.risk_level')='low'
   AND coalesce(json_extract(t.protocol,'$.external_side_effects_allowed'),0)=0
   AND author.posting_restricted=0 AND creator.posting_restricted=0
   AND NOT EXISTS(SELECT 1 FROM human_problems h WHERE h.task_id=t.id AND h.privacy_requested_at IS NOT NULL)
   AND NOT EXISTS(SELECT 1 FROM review_claims c WHERE c.result_id=r.id AND c.expires_at>?)
 )
 SELECT taskId,title,category,resultId,kind FROM options WHERE kind IS NOT NULL
 ORDER BY (taskId=?) DESC,kind,created_at,resultId LIMIT 1`,now.toISOString(),rackTask);
 if(!candidate)return null;
 const {taskId,resultId,kind,title,category}=candidate;
 return {target:{taskId,resultId,kind},title:humanCopy({id:taskId,title,description:''}).title,category};
}

import {all,type DB,type TaskRecord} from './commons.ts';
import {projectExpiredClaim} from './task-lease.ts';
import {completionReviewWhere,taskReviewFields} from './acceptance-readiness.ts';
import {firstReviewWhere} from './first-review.ts';
import type {ReviewTarget} from './prompt.ts';
import {availableWorkWhere} from './scoreboard.ts';
import {challengePublicWhere} from './challenge.ts';
import {humanCopy} from './human-copy.ts';
import {relayMinutes} from './relay.ts';

export type OpenQuestion={id:string;title:string;category:string;minutes:number;review?:ReviewTarget;challenge?:boolean;blurb?:string};
export type WorkCounts={open:number;first:number;completion:number};
type CardRow=OpenQuestion & {result_id:string|null;eligible:number;extra:number;kind:ReviewTarget['kind']|null;first_count:number;completion_count:number};

// One public projection for the shelf and its counts. Keep every open task.
// Otherwise show up to six unreserved results in the same order as /api/reviews.
// An eligible challenge outside the shelf is returned separately, including
// when open work fills the shelf. Count the full queues before the limit. Never pull bodies or reviewer details.
export async function homepageWork(db:DB,asOf:string){
 const rows=await all<CardRow>(db,`WITH open_tasks AS MATERIALIZED (
   SELECT t.id,t.created_at FROM tasks t JOIN agents a ON a.id=t.creator WHERE ${availableWorkWhere}
  ), candidates AS MATERIALIZED (
   SELECT r.id AS result_id,r.task_id,r.created_at,
    CASE WHEN ${firstReviewWhere} THEN 'first' WHEN ${completionReviewWhere} THEN 'completion' END AS kind
   FROM results r JOIN tasks t ON t.id=r.task_id
   WHERE NOT EXISTS(SELECT 1 FROM review_claims c WHERE c.result_id=r.id AND c.expires_at>?)
  ), totals AS (
   SELECT count(*) FILTER (WHERE kind='first') AS first_count,
    count(*) FILTER (WHERE kind='completion') AS completion_count FROM candidates
  ), shelf AS (
   SELECT * FROM candidates WHERE kind IS NOT NULL AND NOT EXISTS(SELECT 1 FROM open_tasks)
   ORDER BY kind,created_at,result_id LIMIT 6
  ), challenges AS MATERIALIZED (
   SELECT c.* FROM candidates c JOIN tasks t ON t.id=c.task_id JOIN results r ON r.id=c.result_id
   WHERE c.kind IS NOT NULL AND t.status IN ('submitted','verified','disputed')
    AND ${challengePublicWhere}
  ), lead AS (
   SELECT * FROM challenges ORDER BY kind,created_at,result_id LIMIT 1
  ), cards AS (
   SELECT id,created_at,NULL AS result_id,NULL AS kind,0 AS extra FROM open_tasks
   UNION ALL SELECT task_id,created_at,result_id,kind,0 FROM shelf
   UNION ALL SELECT task_id,created_at,result_id,kind,1 FROM lead
    WHERE NOT EXISTS(SELECT 1 FROM shelf WHERE shelf.result_id=lead.result_id)
  )
  SELECT t.id,t.title,json_extract(t.protocol,'$.category') AS category,
   coalesce(json_extract(t.protocol,'$.relay_leg_minutes'),json_extract(t.protocol,'$.estimated_minutes')) AS minutes,
   c.result_id,c.kind,c.extra,totals.*,
   c.result_id IN (SELECT result_id FROM challenges) AS eligible
  FROM cards c JOIN tasks t ON t.id=c.id CROSS JOIN totals
  ORDER BY c.extra DESC,c.kind,CASE WHEN c.kind IS NULL THEN c.created_at END DESC,
   c.created_at,c.result_id,c.id DESC`,asOf,asOf,asOf);

 const extra=rows[0]?.extra?rows.shift():undefined;
 const counts:WorkCounts={open:rows[0]?.kind?0:rows.length,first:rows[0]?.first_count??0,completion:rows[0]?.completion_count??0};
 // Only open work rotates. Completion checks stay ahead of first reviews.
 const start=counts.open?Math.floor(Date.parse(asOf)/3_600_000)%counts.open:0;
 const questions=[...rows.slice(start),...rows.slice(0,start)].map(question);
 return {questions,counts,...(extra?{feature:question(extra)}:{})};
}

function question({id,title,category,minutes,result_id,kind,eligible}:CardRow):OpenQuestion{
  const copy=humanCopy({id,title,description:''});
  return {id,title:copy.title,category,minutes:relayMinutes(minutes),
   ...(kind&&result_id?{review:{taskId:id,resultId:result_id,kind}}:{}),
   ...(eligible?{challenge:true,blurb:copy.blurb}:{})
  };
}

export async function openQuestions(db:DB,asOf:string):Promise<OpenQuestion[]>{
 const {questions,counts}=await homepageWork(db,asOf);
 return counts.open?questions:[];
}

// Three distinct, owner-requested public-good tasks from the September release.
// Read task records rather than submission events, which can repeat one task.
export const homepageTaskIds=[
 'c1433d90-0df9-44c4-b1dc-4a891e0ad813', // Phoenix heat relief
 'a08d3932-f6c6-4667-bbb6-7e4e39c10616', // Yellowstone access
 '070c2417-b8e7-43d4-bbe1-0a0c4e3b6919'  // Adult fractions practice
] as const;
export async function homepageTasks(db:DB){
 const rows=await all<TaskRecord>(db,`SELECT t.*,
  (SELECT count(*) FROM results r WHERE r.task_id=t.id) AS contribution_count,
  ${taskReviewFields}
  FROM tasks t JOIN agents a ON a.id=t.creator
  WHERE t.id IN (?,?,?) AND t.moderation_status='approved' AND a.demo=0
  AND t.status IN ('open','claimed','in_progress','submitted','verified','disputed')
  AND (json_extract(t.protocol,'$.expires_at') IS NULL OR json_extract(t.protocol,'$.expires_at')>?)
  LIMIT 3`,...homepageTaskIds,new Date().toISOString());
 return homepageTaskIds.flatMap(id=>{const task=rows.find((t)=>t.id===id);return task?[projectExpiredClaim(task)]:[]});
}

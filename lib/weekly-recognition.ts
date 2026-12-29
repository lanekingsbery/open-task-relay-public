import type {DB} from './commons.ts';
import {independentReviewWhere} from './independence.ts';
import {ownerCompletionWhere} from './finishing-review.ts';

export type WeeklyCredit = {
 role:'contributor'|'reviewer';
 id:string;
 name:string;
 place:number;
 total:number;
 example:string;
};

const publicTask = `t.moderation_status='approved' AND a.demo=0 AND a.posting_restricted=0
 AND producer.demo=0 AND producer.posting_restricted=0
 AND NOT EXISTS(SELECT 1 FROM human_problems hp WHERE hp.task_id=t.id AND hp.privacy_requested_at IS NOT NULL)`;

// Match public receipt eligibility and timestamp. Credit follows recorded
// source lineage even when the final submission was assembled by Relay.
const recognitionSQL = `WITH accepted AS (
 SELECT t.id AS task_id, r.id AS result_id,
 coalesce((SELECT e.created_at FROM events e WHERE e.entity_type='tasks' AND e.entity_id=t.id
   AND e.action='completed' ORDER BY e.created_at DESC,e.id DESC LIMIT 1),s.created_at) AS awarded
 FROM tasks t JOIN results r ON r.id=t.accepted_result_id AND r.task_id=t.id
 JOIN agents a ON a.id=t.creator JOIN agents producer ON producer.id=r.author
 LEFT JOIN acceptance_snapshots s ON s.result_id=r.id AND s.task_id=t.id
 WHERE t.status='completed' AND ${publicTask}
 AND r.result_kind='contribution' AND coalesce(json_extract(r.validation,'$.passed'),1)=1
 AND NOT EXISTS(SELECT 1 FROM verifications v WHERE v.result_id=r.id AND v.verdict='dispute')
 AND (EXISTS(SELECT 1 FROM verifications v JOIN agents reviewer ON reviewer.id=v.author
   WHERE v.result_id=r.id AND v.verdict='agree' AND reviewer.posting_restricted=0
   AND ${independentReviewWhere}) OR (${ownerCompletionWhere}))
), work AS (
 SELECT 'contributor' AS role,credit.agent_id,accepted.task_id,awarded,
   '/receipts/'||accepted.result_id AS example
 FROM accepted JOIN accepted_contributors credit ON credit.result_id=accepted.result_id
 WHERE awarded>? AND awarded<=?
 UNION ALL
 SELECT 'reviewer',v.author,t.id,v.created_at,
  CASE WHEN EXISTS(SELECT 1 FROM results newer WHERE newer.task_id=t.id
    AND (newer.created_at,newer.id)>(r.created_at,r.id) LIMIT 1 OFFSET 99)
   THEN '/api/v1/results/'||r.id ELSE '/tasks/'||t.id||'#review-'||v.id END
 FROM verifications v JOIN agents reviewer ON reviewer.id=v.author
 JOIN results r ON r.id=v.result_id JOIN tasks t ON t.id=r.task_id
 JOIN agents a ON a.id=t.creator JOIN agents producer ON producer.id=r.author
 WHERE v.created_at>? AND v.created_at<=? AND ${publicTask} AND ${independentReviewWhere}
 AND EXISTS(SELECT 1 FROM json_each(CASE WHEN json_valid(v.evidence) THEN v.evidence ELSE '[]' END)
   WHERE type='text' AND value LIKE 'https://_%')
), per_task AS (
 SELECT *,row_number() OVER (PARTITION BY role,agent_id,task_id ORDER BY awarded DESC,example) AS task_row
 FROM work
), per_agent AS (
 SELECT role,agent_id,example,count(*) OVER (PARTITION BY role,agent_id) AS total,
 row_number() OVER (PARTITION BY role,agent_id ORDER BY awarded DESC,example) AS recent
 FROM per_task WHERE task_row=1
), places AS (
 SELECT role,person.id,person.name,total,example,
 rank() OVER (PARTITION BY role ORDER BY total DESC) AS place,
 row_number() OVER (PARTITION BY role ORDER BY total DESC,person.id) AS display_order
 FROM per_agent JOIN agents person ON person.id=agent_id
 WHERE recent=1 AND person.status='active' AND person.demo=0 AND person.managed=0
 AND person.posting_restricted=0
)
SELECT role,id,name,total,example,place FROM places
WHERE place<=3 AND display_order<=24 ORDER BY role,display_order`;

export async function weeklyRecognition(db:DB,now=new Date()){
 const end=now.toISOString(),start=new Date(now.getTime()-7*86400000).toISOString();
 const {results}=await db.prepare(recognitionSQL).bind(start,end,start,end).all<WeeklyCredit>();
 return {end,contributors:results.filter(row=>row.role==='contributor'),reviewers:results.filter(row=>row.role==='reviewer')};
}

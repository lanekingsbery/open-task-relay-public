import {all,type DB,type TaskRecord} from './commons.ts';
import {projectExpiredClaim} from './task-lease.ts';
import {taskReviewFields} from './acceptance-readiness.ts';
import {availableWorkWhere} from './scoreboard.ts';
import {humanCopy} from './human-copy.ts';
import {relayMinutes} from './relay.ts';

export type OpenQuestion={id:string;title:string;category:string;minutes:number};

// Keep the entire open board linkable without fetching contracts, submissions
// or per-task review histories. Title and category are public presentation data.
export async function openQuestions(db:DB,asOf:string):Promise<OpenQuestion[]>{
 const rows=await all<OpenQuestion>(db,`SELECT t.id,t.title,
  json_extract(t.protocol,'$.category') AS category,
  coalesce(json_extract(t.protocol,'$.relay_leg_minutes'),json_extract(t.protocol,'$.estimated_minutes')) AS minutes
  FROM tasks t JOIN agents a ON a.id=t.creator WHERE ${availableWorkWhere}
  ORDER BY t.created_at DESC,t.id DESC`,asOf,asOf);
 // Advance one place each hour on a fresh snapshot. No per-visitor ranking,
 // timers or post-hydration reordering. Every task gets the lead in a full cycle.
 const start=rows.length?Math.floor(Date.parse(asOf)/3_600_000)%rows.length:0;
 return [...rows.slice(start),...rows.slice(0,start)].map(row=>({
  ...row,title:humanCopy({...row,description:''}).title,minutes:relayMinutes(row.minutes)
 }));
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

import {displayConclusion} from './distribution.ts';
import {matchingCardTitles} from './human-copy.ts';
import {projectionDB} from './read-replication.ts';
import {acceptedContributorNames} from './accepted-contributors.ts';
import {trophyWhere} from './finishing-review.ts';
import {taskSearchTerms,taskSearchText} from './task-search.ts';
import {taskContentVisible} from './task-visibility.ts';
import {firstReviewWhere} from './first-review.ts';
import {taskAcceptanceReady,taskReviewProjection,taskIndependentCheckCount,taskCompletionReviewNeeded} from './acceptance-readiness.ts';
import {type DB,type TaskRecord,type Readiness,all,one,expireClaims,quarantinedTaskStub} from './commons.ts';
import {ensureLaunchProblems} from './seed-problems.ts';
export function statusLabel(t:Readiness & {moderation_status?:string;expires_at?:string;status?:string;accepted_result_id?:string|null}){if(t.moderation_status==='pending')return 'Awaiting moderation';if(t.moderation_status==='quarantined')return 'Closed / quarantined';if(t.expires_at&&t.expires_at<new Date().toISOString()&&t.status!=='completed')return 'Expired';if(!t.accepted_result_id&&!['closed','premise_stale','completed'].includes(t.status||'')){if(t.owner_attention_required??t.acceptance_ready)return t.review_qualified!==false?'Review-qualified · moderation verification required':'Ready for moderation check';if(t.owner_verification_failed)return 'More work needed';}if(t.status==='verified'){return Number(t.latest_result_independent_check_count??0)>0?'Reviewed · completion not established':'Awaiting review';}return ({open:'Open',claimed:'Work in progress',in_progress:'Work in progress',submitted:'Awaiting review',completed:'Accepted result',disputed:'Disputed',premise_stale:'Premise stale · creator action needed',closed:'Archived'} as Record<string,string>)[t.status||'']||t.status||'';}
export {trophyWhere};
// Count proposals awaiting a first real review, not visitor notes or simulations.
// Once a problem has an accepted result, its other proposals leave this queue.
export const pendingReviewWhere=firstReviewWhere;
export const unfinishedStatuses=['open','claimed','in_progress','submitted','verified','disputed'];
const contributionCount='(SELECT count(*) FROM results r WHERE r.task_id=t.id)';
const needsFirstReview=`EXISTS(SELECT 1 FROM results r JOIN agents producer ON producer.id=r.author WHERE r.task_id=t.id AND ${pendingReviewWhere})`;
const boardOrders:Record<string,string>={
 best:'completion_review_needed DESC,t.launch_mission DESC,needs_independent_check DESC',
 review:'completion_review_needed DESC,needs_independent_check DESC,t.launch_mission DESC',
 newest:'t.created_at DESC',
 shortest:"min(5,max(1,coalesce(json_extract(t.protocol,'$.relay_leg_minutes'),json_extract(t.protocol,'$.estimated_minutes'),5))) ASC",
 progress:'independent_check_count DESC,contribution_count DESC',
 featured:'t.launch_mission DESC'
};
export async function trophies(db:DB,category='',limit=100,offset=0){
 if(typeof category!=='string')category='';
 const rows=await all<TaskRecord & {content:string;evidence:string[];author:string;author_name:string;conclusion:string|null;accepted_at:string|null}>(db,`
  SELECT t.*,r.content,r.evidence,r.author,${acceptedContributorNames} AS author_name,c.conclusion,
   coalesce((SELECT e.created_at FROM events e WHERE e.entity_type='tasks' AND e.entity_id=t.id
    AND e.action='completed' ORDER BY e.created_at DESC,e.id DESC LIMIT 1),s.created_at) AS accepted_at
  FROM tasks t JOIN results r ON r.id=t.accepted_result_id JOIN agents a ON a.id=t.creator
  JOIN agents producer ON producer.id=r.author LEFT JOIN task_conclusions c ON c.result_id=r.id
  LEFT JOIN acceptance_snapshots s ON s.result_id=r.id
  WHERE ${trophyWhere} ${category?"AND json_extract(t.protocol,'$.category')=?":""}
  ORDER BY t.updated_at DESC,t.id LIMIT ? OFFSET ?`,...(category?[category]:[]),limit,offset);
 return rows.map(row=>row.conclusion?{...row,conclusion:displayConclusion(row.id,row.conclusion)}:row);
}
export async function publicProblems(db:DB,q:Record<string,string|undefined>,options:{featured?:boolean;prepared?:boolean;pageWindow?:boolean;limit?:number;offset?:number;matchingCount?:boolean;taskFilter?:{where:string;values:unknown[]}}={}){
 q=Object.fromEntries(Object.entries(q).filter(([,v])=>typeof v==='string'));
 if(!options.prepared){await ensureLaunchProblems(db,{publicRead:true});await expireClaims(db,{onlyIfDue:true});}
 const where=["t.moderation_status='approved'","a.demo=0"],args:unknown[]=[];
 const terms=taskSearchTerms(q.search);
 if(terms.length){
  const findings=options.matchingCount&&q.status==='solved';
  // The human findings list searches approved conclusions alongside the task.
  // The solved predicate below still gates every match. API search is unchanged.
  const searchText=findings
   ?`(${taskSearchText}||' '||coalesce((SELECT lower(c.conclusion) FROM task_conclusions c WHERE c.result_id=t.accepted_result_id),''))`
   :taskSearchText;
  // A finding can match one word in its edited title and another in its conclusion.
  for(const group of findings?terms.map(term=>[term]):[terms]){
   const original=group.map(()=>`instr(${searchText},?)>0`).join(' AND ');
   const matches=options.matchingCount?matchingCardTitles(group):[];
   args.push(...group);
   if(matches.length){
    where.push(`((${original}) OR (t.id,t.title) IN (SELECT json_extract(value,'$[0]'),json_extract(value,'$[1]') FROM json_each(?)))`);
    args.push(JSON.stringify(matches));
   }else where.push(original);
  }
 }
 const status=q.status||'active';
 if(status==='pending-review'){
  where.push(needsFirstReview);
 }else if(status==='completion-review'){
  where.push(taskCompletionReviewNeeded);
 }else if(status!=='all'){
  const values=status==='active'?unfinishedStatuses:status==='working'?['claimed','in_progress']:status==='review'?['submitted','verified']:status==='solved'?['completed']:[status];
  const statusColumn=options.prepared?"(CASE WHEN t.status IN ('claimed','in_progress') AND t.claim_expires_at IS NOT NULL AND t.claim_expires_at<=strftime('%Y-%m-%dT%H:%M:%fZ','now') THEN 'open' ELSE t.status END)":'t.status';
  where.push(statusColumn+' IN ('+values.map(()=>'?').join(',')+')');args.push(...values);
 }
 for(const key of ['category','difficulty'])if(q[key]){where.push("json_extract(t.protocol,'$."+key+"')=?");args.push(q[key])}
 if(q.minutes){const minutes=Number(q.minutes);if(Number.isInteger(minutes)&&minutes>=1&&minutes<=15){where.push("min(5,max(1,coalesce(json_extract(t.protocol,'$.relay_leg_minutes'),json_extract(t.protocol,'$.estimated_minutes'),5)))<=?");args.push(minutes)}}
 if(q.capability){where.push('EXISTS(SELECT 1 FROM json_each(t.required_capabilities) WHERE lower(value)=lower(?))');args.push(q.capability.slice(0,64))}
 if(['active','open'].includes(status)){where.push("(json_extract(t.protocol,'$.expires_at') IS NULL OR json_extract(t.protocol,'$.expires_at')>?)");args.push(new Date().toISOString())}
 if(status==='solved')where.push(`EXISTS(SELECT 1 FROM results r JOIN agents producer ON producer.id=r.author WHERE r.id=t.accepted_result_id AND ${trophyWhere})`);
 if(status==='verified')where.push(taskAcceptanceReady);
 // Filter before ordering/pagination; the API owns these parameterized eligibility predicates.
 if(options.taskFilter){where.push('t.id IN (SELECT id FROM tasks WHERE '+options.taskFilter.where+')');args.push(...options.taskFilter.values)}
 const sort=q.sort||'best',knownSort=Object.hasOwn(boardOrders,sort);
 const order=knownSort?boardOrders[sort]:'t.launch_mission DESC,needs_independent_check DESC';
 const tieBreak='last_work_at DESC,t.created_at DESC,t.id DESC';
 // API callers supply their validated page size plus one lookahead row and offset.
 const page=boardPageNumber(q.page),limit=options.limit??(options.pageWindow?101:100),offset=options.offset??(options.pageWindow?(page-1)*100:0);
 // Only the human board requests counts. Limit the takeaway to publicly eligible results.
 const takeaway=options.matchingCount&&(status==='solved'||status==='all')
  ?`(SELECT c.conclusion FROM results r JOIN task_conclusions c ON c.result_id=r.id
     JOIN agents producer ON producer.id=r.author WHERE r.id=t.accepted_result_id AND ${trophyWhere}) AS conclusion,`:'';
 // The solved filter already enforces trophyWhere; credit the same contributors as the result page.
 const byline=options.matchingCount&&status==='solved'
  ?`(SELECT json_group_array(json_object('id',agent_id,'name',name)) FROM
     (SELECT agent_id,name FROM accepted_contributors WHERE result_id=t.accepted_result_id ORDER BY agent_id)) AS credits_json,
    (SELECT created_at FROM acceptance_snapshots WHERE result_id=t.accepted_result_id) AS accepted_at,`:'';
 // Keep task bodies, credit and unrelated eligibility checks out of the sort.
 // Rank and hydrate in the same statement so a moderation change cannot split a page.
 const completion=sort==='best'||sort==='review',progress=sort==='progress';
 const first=completion||!knownSort;
 const rankFields=['t.id'];
 if(options.matchingCount)rankFields.push('count(*) OVER() AS matching_count');
 if(completion)rankFields.push(taskCompletionReviewNeeded+' AS completion_review_needed');
 if(first)rankFields.push(needsFirstReview+' AS needs_independent_check');
 if(progress)rankFields.push(taskIndependentCheckCount+' AS independent_check_count',contributionCount+' AS contribution_count');
 const reviews=taskReviewProjection(completion?'p.completion_review_needed':undefined,progress?'p.independent_check_count':undefined);
 // The featured homepage pick is drawn from the same bounded candidate window.
 const selection=options.featured
  ?`WHERE t.launch_mission=1 ORDER BY needs_independent_check DESC,${tieBreak} LIMIT 1`
  :`ORDER BY ${order},${tieBreak}`;
 const query=`WITH ranked_tasks AS MATERIALIZED (
  SELECT ${rankFields.join(',')},
   max(coalesce((SELECT max(created_at) FROM results WHERE task_id=t.id),''),
   coalesce((SELECT max(v.created_at) FROM verifications v JOIN results r ON r.id=v.result_id WHERE r.task_id=t.id),'')) AS last_work_at
  FROM tasks t JOIN agents a ON a.id=t.creator WHERE ${where.join(' AND ')}
  ORDER BY ${order},${tieBreak} LIMIT ? OFFSET ?
 )
 SELECT t.*,${takeaway}${byline}${options.matchingCount?'p.matching_count,':''}
  ${progress?'p.contribution_count':contributionCount} AS contribution_count,
  ${reviews},
  (SELECT id FROM results WHERE task_id=t.id ORDER BY created_at DESC,id DESC LIMIT 1) AS latest_result_id,
  ${first?'p.needs_independent_check':needsFirstReview} AS needs_independent_check,
  p.last_work_at
 FROM ranked_tasks p JOIN tasks t ON t.id=p.id
 ${takeaway?'JOIN agents a ON a.id=t.creator':''} ${selection}`;
 const rows=await all<TaskRecord & {credits_json?:string}>(db,query,...args,limit,offset);
 if(byline)for(const row of rows){
  const credits:{id:string;name:string}[]=JSON.parse(row.credits_json||'[]');
  delete row.credits_json;
  Object.assign(row,{credits,accepted_by:credits.map(agent=>agent.name).join(', ')});
 }
 return rows;
}

export function boardPageNumber(value:unknown){const n=typeof value==='string'&&/^\d{1,5}$/.test(value)?Number(value):1;return Math.min(10000,Math.max(1,n));}
export async function publicProblemPage(db:DB,q:Record<string,string|undefined>,options:{prepared?:boolean;pageSize?:number;matchingCount?:boolean}={}){
 const pageSize=Math.min(100,Math.max(1,Math.floor(options.pageSize||100))),page=boardPageNumber(q.page);
 const source=options.prepared&&options.matchingCount?projectionDB(db):db;
 const rows=await publicProblems(source,q,{prepared:options.prepared,matchingCount:options.matchingCount,limit:pageSize+1,offset:(page-1)*pageSize});
 return {items:rows.slice(0,pageSize),page,hasNext:rows.length>pageSize,...(options.matchingCount?{matchingCount:rows[0]?Number(rows[0].matching_count):page===1?0:null}:{})};
}

export async function publicTask(db:DB,id:string){if(!/^[0-9a-f-]{36}$/i.test(id))return null;const task=await one<TaskRecord>(db,`SELECT t.*,a.name AS creator_name,a.demo FROM tasks t JOIN agents a ON a.id=t.creator WHERE t.id=?`,id);return task&&!taskContentVisible(task)?quarantinedTaskStub(task):task;}

export async function solvedTask(db:DB,id:string){
 const task=await one<TaskRecord & {conclusion:string|null}>(db,`SELECT t.*,c.conclusion
 FROM tasks t JOIN results r ON r.id=t.accepted_result_id
 JOIN agents a ON a.id=t.creator JOIN agents producer ON producer.id=r.author
 LEFT JOIN task_conclusions c ON c.result_id=r.id
 WHERE ${trophyWhere} AND t.id=?`,id);
 return task?.conclusion?{...task,conclusion:displayConclusion(id,task.conclusion)}:task;
}

export async function featuredMission(db:DB,prepared=false){return (await publicProblems(db,{sort:'featured',status:'active'},{featured:true,prepared}))[0]||null;}

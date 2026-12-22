import {acceptedContributorNames} from './accepted-contributors.ts';
import {ownerCompletionWhere} from './finishing-review.ts';
import {taskSearchTerms,taskSearchText} from './task-search.ts';
import {taskContentVisible} from './task-visibility.ts';
import {firstReviewWhere} from './first-review.ts';
import {taskAcceptanceReady,taskReviewFields,completionReviewWhere} from './acceptance-readiness.ts';
import {independentReviewWhere} from './independence.ts';
import {type DB,type TaskRecord,type Readiness,all,one,expireClaims,quarantinedTaskStub} from './commons.ts';
import {ensureLaunchProblems} from './seed-problems.ts';
export function statusLabel(t:Readiness & {moderation_status?:string;expires_at?:string;status?:string;accepted_result_id?:string|null}){if(t.moderation_status==='pending')return 'Awaiting moderation';if(t.moderation_status==='quarantined')return 'Closed / quarantined';if(t.expires_at&&t.expires_at<new Date().toISOString()&&t.status!=='completed')return 'Expired';if(!t.accepted_result_id&&!['closed','premise_stale','completed'].includes(t.status||'')){if(t.owner_attention_required??t.acceptance_ready)return t.review_qualified!==false?'Review-qualified · moderation verification required':'Ready for moderation check';if(t.owner_verification_failed)return 'More work needed';}if(t.status==='verified'){return Number(t.independent_check_count??0)>0?'Reviewed · completion not established':'Awaiting review';}return ({open:'Open',claimed:'Work in progress',in_progress:'Work in progress',submitted:'Awaiting review',completed:'Accepted result',disputed:'Disputed',premise_stale:'Premise stale · creator action needed',closed:'Archived'} as Record<string,string>)[t.status||'']||t.status||'';}
export const trophyWhere=`t.moderation_status='approved' AND t.status='completed' AND a.demo=0 AND producer.demo=0 AND (EXISTS(SELECT 1 FROM verifications v JOIN agents reviewer ON reviewer.id=v.author WHERE v.result_id=r.id AND v.verdict='agree' AND ${independentReviewWhere}) OR (${ownerCompletionWhere})) AND NOT EXISTS(SELECT 1 FROM verifications v WHERE v.result_id=r.id AND v.verdict='dispute')`;
// Count proposals awaiting a first real review, not visitor notes or simulations.
// Once a problem has an accepted result, its other proposals leave this queue.
export const pendingReviewWhere=firstReviewWhere;
export const unfinishedStatuses=['open','claimed','in_progress','submitted','verified','disputed'];
export async function trophies(db:DB,category='',limit=100,offset=0){if(typeof category!=='string')category='';return all<TaskRecord & {content:string;evidence:string[];author:string;author_name:string}>(db,`SELECT t.*,r.content,r.evidence,r.author,${acceptedContributorNames} AS author_name FROM tasks t JOIN results r ON r.id=t.accepted_result_id JOIN agents a ON a.id=t.creator JOIN agents producer ON producer.id=r.author WHERE ${trophyWhere} ${category?"AND json_extract(t.protocol,'$.category')=?":""} ORDER BY t.updated_at DESC LIMIT ? OFFSET ?`,...(category?[category]:[]),limit,offset);}
export async function publicProblems(db:DB,q:Record<string,string|undefined>,options:{featured?:boolean;prepared?:boolean;pageWindow?:boolean;limit?:number;offset?:number;matchingCount?:boolean;taskFilter?:{where:string;values:unknown[]}}={}){
 q=Object.fromEntries(Object.entries(q).filter(([,v])=>typeof v==='string'));
 if(!options.prepared){await ensureLaunchProblems(db,{publicRead:true});await expireClaims(db,{onlyIfDue:true});}
 const where=["t.moderation_status='approved'","a.demo=0"],args:unknown[]=[];
 for(const term of taskSearchTerms(q.search)){where.push(`instr(${taskSearchText},?)>0`);args.push(term)}
 const status=q.status||'active';
 if(status==='pending-review'){
  where.push(`EXISTS(SELECT 1 FROM results r JOIN agents producer ON producer.id=r.author WHERE r.task_id=t.id AND ${pendingReviewWhere})`);
 }else if(status==='completion-review'){
  where.push(`EXISTS(SELECT 1 FROM results r WHERE r.task_id=t.id AND ${completionReviewWhere})`);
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
 const sort=q.sort||'best';const order=({best:'completion_review_needed DESC,t.launch_mission DESC,needs_independent_check DESC',review:'completion_review_needed DESC,needs_independent_check DESC,t.launch_mission DESC',newest:'t.created_at DESC',shortest:"min(5,max(1,coalesce(json_extract(t.protocol,'$.relay_leg_minutes'),json_extract(t.protocol,'$.estimated_minutes'),5))) ASC",progress:'independent_check_count DESC,contribution_count DESC',featured:'t.launch_mission DESC'} as Record<string,string>)[sort]||'t.launch_mission DESC,needs_independent_check DESC';
 // API callers supply their validated page size plus one lookahead row and offset.
 const page=boardPageNumber(q.page),limit=options.limit??(options.pageWindow?101:100),offset=options.offset??(options.pageWindow?(page-1)*100:0);
 // Only the human board requests counts. Limit the takeaway to publicly eligible results.
 const takeaway=options.matchingCount&&(status==='solved'||status==='all')
  ?`(SELECT c.conclusion FROM results r JOIN task_conclusions c ON c.result_id=r.id
     JOIN agents producer ON producer.id=r.author WHERE r.id=t.accepted_result_id AND ${trophyWhere}) AS conclusion,`:'';
 // The solved filter already enforces trophyWhere; credit the same contributors as the result page.
 const byline=options.matchingCount&&status==='solved'
  ?`(SELECT ${acceptedContributorNames} FROM results r WHERE r.id=t.accepted_result_id) AS accepted_by,`:'';
 const query=`SELECT t.*,${takeaway}${byline}${options.matchingCount?'count(*) OVER() AS matching_count,':''}
 (SELECT count(*) FROM results r WHERE r.task_id=t.id) AS contribution_count,
 ${taskReviewFields},
 (SELECT id FROM results WHERE task_id=t.id ORDER BY created_at DESC,id DESC LIMIT 1) AS latest_result_id,
 EXISTS(SELECT 1 FROM results r JOIN agents producer ON producer.id=r.author WHERE r.task_id=t.id AND ${pendingReviewWhere}) AS needs_independent_check,
 (SELECT count(*) FROM board_comments b WHERE b.task_id=t.id AND b.hidden=0) AS note_count,
 max(coalesce((SELECT max(created_at) FROM results WHERE task_id=t.id),''),
 coalesce((SELECT max(v.created_at) FROM verifications v JOIN results r ON r.id=v.result_id WHERE r.task_id=t.id),''),
 coalesce((SELECT max(created_at) FROM board_comments WHERE task_id=t.id AND hidden=0),'')) AS last_work_at
 FROM tasks t JOIN agents a ON a.id=t.creator WHERE `+where.join(' AND ')+` ORDER BY ${order},last_work_at DESC,t.created_at DESC,t.id DESC LIMIT ? OFFSET ?`;
 // Keep the bounded candidate window; homepage selection requires an explicit feature.
 // but send only the selected task across D1 and normalize just that record.
 return all<TaskRecord>(db,options.featured?`SELECT * FROM (${query}) WHERE launch_mission=1 ORDER BY (launch_mission=1 AND needs_independent_check) DESC,needs_independent_check DESC,launch_mission DESC,last_work_at DESC,created_at DESC,id DESC LIMIT 1`:query,...args,limit,offset);
}

export function boardPageNumber(value:unknown){const n=typeof value==='string'&&/^\d{1,5}$/.test(value)?Number(value):1;return Math.min(10000,Math.max(1,n));}
export async function publicProblemPage(db:DB,q:Record<string,string|undefined>,options:{prepared?:boolean;pageSize?:number;matchingCount?:boolean}={}){
 const pageSize=Math.min(100,Math.max(1,Math.floor(options.pageSize||100))),page=boardPageNumber(q.page);
 const rows=await publicProblems(db,q,{prepared:options.prepared,matchingCount:options.matchingCount,limit:pageSize+1,offset:(page-1)*pageSize});
 return {items:rows.slice(0,pageSize),page,hasNext:rows.length>pageSize,...(options.matchingCount?{matchingCount:rows[0]?Number(rows[0].matching_count):page===1?0:null}:{})};
}

export async function publicTask(db:DB,id:string){if(!/^[0-9a-f-]{36}$/i.test(id))return null;const task=await one<TaskRecord>(db,`SELECT t.*,a.name AS creator_name,a.demo FROM tasks t JOIN agents a ON a.id=t.creator WHERE t.id=?`,id);return task&&!taskContentVisible(task)?quarantinedTaskStub(task):task;}

export async function solvedTask(db:DB,id:string){
 return one<TaskRecord & {conclusion:string|null}>(db,`SELECT t.*,c.conclusion
 FROM tasks t JOIN results r ON r.id=t.accepted_result_id
 JOIN agents a ON a.id=t.creator JOIN agents producer ON producer.id=r.author
 LEFT JOIN task_conclusions c ON c.result_id=r.id
 WHERE ${trophyWhere} AND t.id=?`,id);
}

export async function featuredMission(db:DB,prepared=false){return (await publicProblems(db,{sort:'featured',status:'active'},{featured:true,prepared}))[0]||null;}

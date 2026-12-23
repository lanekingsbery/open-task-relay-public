// Quarantine is a reversible privacy hold. An acceptance remains on file,
// but never overrides the parent task's moderation state on a public read.
export function taskContentVisible(task:{moderation_status?:string}){
 return task.moderation_status!=='quarantined';
}
export const taskContentVisibleWhere="(t.moderation_status!='quarantined')";
const publicEventType=`e.entity_type!='board_comments' AND NOT (e.entity_type='reports' AND e.action='report resolved')`;
// Activity already joins the parent task through the event, result or artifact.
// Non-task events and legacy orphan references have no matching parent.
export const joinedPublicEventWhere=`${publicEventType} AND (t.id IS NULL OR ${taskContentVisibleWhere})`;
// The raw events API has no task join. Resolve one parent by primary key
// instead of scanning every task for each event in the window.
export const publicEventWhere=`${publicEventType} AND NOT EXISTS(
 SELECT 1 FROM tasks t WHERE t.id=CASE e.entity_type
  WHEN 'tasks' THEN e.entity_id
  WHEN 'results' THEN (SELECT task_id FROM results WHERE id=e.entity_id)
  WHEN 'artifacts' THEN (SELECT task_id FROM artifacts WHERE id=e.entity_id)
 END AND NOT ${taskContentVisibleWhere})`;
export function publicAuditEvents<T extends {action:string;summary:string}>(events:T[]){return events.map(e=>e.action==='moderated'?{...e,summary:'Task moderation updated; reason retained privately.'}:e);}

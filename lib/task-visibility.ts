// Quarantine is a reversible privacy hold. An acceptance remains on file,
// but never overrides the parent task's moderation state on a public read.
export function taskContentVisible(task:{moderation_status?:string}){
 return task.moderation_status!=='quarantined';
}
export const taskContentVisibleWhere="(t.moderation_status!='quarantined')";
// Events can reference a task indirectly through its contributions or artifacts.
export const publicEventWhere=`NOT (e.entity_type='reports' AND e.action='report resolved') AND NOT EXISTS(SELECT 1 FROM tasks t WHERE NOT ${taskContentVisibleWhere} AND (
 (e.entity_type='tasks' AND e.entity_id=t.id)
 OR (e.entity_type='results' AND e.entity_id IN (SELECT id FROM results WHERE task_id=t.id))
 OR (e.entity_type='artifacts' AND e.entity_id IN (SELECT id FROM artifacts WHERE task_id=t.id))
 OR (e.entity_type='board_comments' AND e.entity_id IN (SELECT id FROM board_comments WHERE task_id=t.id))))`;
export function publicAuditEvents<T extends {action:string;summary:string}>(events:T[]){return events.map(e=>e.action==='moderated'?{...e,summary:'Task moderation updated; reason retained privately.'}:e);}

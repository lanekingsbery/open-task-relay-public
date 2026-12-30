import {noLaterContribution,noLaterResult,premiseCurrentWhere} from './first-review.ts';
import {ownerCheckAvailableWhere,ownerCheckReadyWhere} from './finishing-review.ts';
import {independentReviewWhere} from './independence.ts';

// These predicates evaluate recorded assertions and structural gates, never content.
// Aliases: r = result, t = task. Unknown legacy assessments never imply completion.
export const qualifyingReviewWhere=`v.verdict='agree' AND v.completeness='complete' AND ${independentReviewWhere}`;
export const completeReviewWhere=`EXISTS(SELECT 1 FROM verifications v JOIN agents reviewer ON reviewer.id=v.author
 WHERE v.result_id=r.id AND ${qualifyingReviewWhere})
 AND NOT EXISTS(SELECT 1 FROM verifications v JOIN agents reviewer ON reviewer.id=v.author
 WHERE v.result_id=r.id AND v.completeness='partial' AND ${independentReviewWhere})`;
export const resultAcceptanceWhere=`r.result_kind='contribution'
 AND coalesce(json_extract(r.validation,'$.passed'),1)=1
 AND ${completeReviewWhere}
 AND NOT EXISTS(SELECT 1 FROM verifications v WHERE v.result_id=r.id AND v.verdict='dispute')`;
const taskReviewOpenWhere=`t.moderation_status='approved' AND t.accepted_result_id IS NULL
 AND t.status NOT IN ('closed','premise_stale','completed')
 AND (json_extract(t.protocol,'$.expires_at') IS NULL OR json_extract(t.protocol,'$.expires_at')>strftime('%Y-%m-%dT%H:%M:%fZ','now'))
 AND NOT EXISTS(SELECT 1 FROM tasks child WHERE child.parent_id=t.id AND child.status!='completed')`;
export const reviewQualifiedWhere=`${taskReviewOpenWhere} AND ${resultAcceptanceWhere}
 AND ${noLaterContribution}`;
// Review IDs remain in the concurrency token and recorded judgment for audit.
// They are not the hold scope: only a new result, contract revision, or explicit
// owner reopening can release a substantive failure hold.
export const ownerReviewState=`json_array(coalesce(json_extract(t.protocol,'$.revision'),1),
 (SELECT json_group_array(id) FROM (SELECT v.id FROM verifications v JOIN agents reviewer ON reviewer.id=v.author
 WHERE v.result_id=r.id AND ${qualifyingReviewWhere} ORDER BY v.id)))`;
export const ownerVerificationFailedWhere=`coalesce((SELECT ov.outcome FROM owner_verifications ov
 WHERE ov.result_id=r.id AND json_extract(ov.review_state,'$[0]')=coalesce(json_extract(t.protocol,'$.revision'),1) ORDER BY ov.id DESC LIMIT 1),'')='failed'`;
// Recorded required gaps take precedence over a generic completion-check handoff.
// Existing assemblies retain their stored history; discovery reads this exact linkage.
export const finishingRequiredWorkWhere=`f.status='complete' AND f.task_id=t.id
 AND f.state_key=(SELECT current.state_key FROM relay_finishing current WHERE current.task_id=t.id AND current.status='complete' ORDER BY current.created_at DESC,current.state_key DESC LIMIT 1)
 AND (f.candidate_id=r.id OR (f.candidate_id IS NULL AND r.id IN (SELECT value FROM json_each(f.source_result_ids))))
 AND (json_array_length(json_extract(f.decision_json,'$.missing'))>0 OR json_extract(f.decision_json,'$.outcome')='further_work'
 OR json_extract(f.decision_json,'$.next_action_kind')='contribution'
 OR (json_extract(f.decision_json,'$.next_action_kind') IS NULL
 AND json_extract(f.decision_json,'$.outcome')='candidate' AND json_extract(f.decision_json,'$.owner_ready')=0))`;
// A later explicit contribution handoff can correct the recorded next step.
// Keep the finishing gaps and every historical decision; this affects guidance
// only, never completion eligibility or acceptance predicates.
// An old saved release could replay after a source-expectation edit. Recognize
// only an exact replay of the same decision with no intervening work, and read
// its preceding explicit handoff. Keep both records and the stored protocol.
const finishingNextAction=`coalesce((SELECT json_extract(current.after_protocol,'$.next_action')
 FROM relay_finishing baseline JOIN task_handoffs original ON original.id='finish:'||baseline.state_key
 JOIN task_handoffs current ON current.task_id=original.task_id
 WHERE baseline.task_id=f.task_id AND baseline.status='complete' AND baseline.source_version=f.source_version
 AND baseline.decision_json=f.decision_json AND baseline.source_result_ids=f.source_result_ids AND baseline.candidate_id IS f.candidate_id
 AND current.task_id=t.id AND current.id NOT LIKE 'finish:%'
 AND coalesce(json_extract(current.after_protocol,'$.revision'),1)=coalesce(json_extract(original.after_protocol,'$.revision'),1)
 AND (current.after_protocol=t.protocol OR EXISTS(SELECT 1 FROM task_handoffs replay
  WHERE replay.id='finish:'||f.state_key AND replay.task_id=t.id AND replay.before_protocol=current.after_protocol AND replay.after_protocol=t.protocol
  AND original.id!=replay.id
  AND NOT EXISTS(SELECT 1 FROM results newer WHERE newer.task_id=t.id AND newer.created_at>strftime('%Y-%m-%dT%H:%M:%fZ',baseline.created_at/1000.0,'unixepoch'))
  AND NOT EXISTS(SELECT 1 FROM verifications newer JOIN results checked ON checked.id=newer.result_id WHERE checked.task_id=t.id AND newer.created_at>strftime('%Y-%m-%dT%H:%M:%fZ',baseline.created_at/1000.0,'unixepoch'))
  AND NOT EXISTS(SELECT 1 FROM owner_verifications newer JOIN results checked ON checked.id=newer.result_id WHERE checked.task_id=t.id AND newer.created_at>strftime('%Y-%m-%dT%H:%M:%fZ',baseline.created_at/1000.0,'unixepoch'))))
 AND coalesce(json_extract(current.after_protocol,'$.handoff_revision'),0)>coalesce(json_extract(original.after_protocol,'$.handoff_revision'),0)
 AND json_extract(current.after_protocol,'$.next_action_kind')='contribution'
 AND json_extract(current.after_protocol,'$.next_action_result_id')=r.id
 ORDER BY coalesce(json_extract(current.after_protocol,'$.handoff_revision'),0) DESC,current.id DESC LIMIT 1),json_extract(f.decision_json,'$.next_action'))`;
const finishingWorkFields=`EXISTS(SELECT 1 FROM relay_finishing f WHERE ${finishingRequiredWorkWhere}) AS finishing_work_needed,
 (SELECT ${finishingNextAction} FROM relay_finishing f WHERE ${finishingRequiredWorkWhere} ORDER BY f.created_at DESC,f.state_key DESC LIMIT 1) AS finishing_next_action,
 (SELECT json_extract(f.decision_json,'$.missing') FROM relay_finishing f WHERE ${finishingRequiredWorkWhere} ORDER BY f.created_at DESC,f.state_key DESC LIMIT 1) AS finishing_missing`;
// Discovery only: a new eligible reviewer can establish completeness on the latest
// candidate. Never override an immutable partial review, dispute, or moderation hold.
export const completionReviewWhere=`${taskReviewOpenWhere}
 AND r.result_kind='contribution' AND coalesce(json_extract(r.validation,'$.passed'),1)=1
 AND EXISTS(SELECT 1 FROM agents producer WHERE producer.id=r.author AND producer.demo=0)
 AND EXISTS(SELECT 1 FROM agents owner WHERE owner.id=t.creator AND owner.demo=0)
 AND ${noLaterResult}
 AND EXISTS(SELECT 1 FROM verifications v JOIN agents reviewer ON reviewer.id=v.author
  WHERE v.result_id=r.id AND v.verdict='agree' AND v.completeness='unknown' AND ${independentReviewWhere})
 AND NOT EXISTS(SELECT 1 FROM verifications v JOIN agents reviewer ON reviewer.id=v.author
  WHERE v.result_id=r.id AND v.completeness IN ('complete','partial') AND ${independentReviewWhere})
 AND NOT EXISTS(SELECT 1 FROM verifications v WHERE v.result_id=r.id AND v.verdict='dispute')
 AND NOT (${ownerVerificationFailedWhere})
 AND NOT (t.status IN ('claimed','in_progress') AND t.claim_expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now'))
 AND NOT EXISTS(SELECT 1 FROM review_claims c WHERE c.result_id=r.id AND c.expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now'))
 AND NOT EXISTS(SELECT 1 FROM relay_finishing f WHERE ${finishingRequiredWorkWhere})
 AND NOT (coalesce(json_extract(t.protocol,'$.next_action_kind'),'')='contribution' AND coalesce(json_extract(t.protocol,'$.next_action_result_id'),'')=r.id)`;
// Compatibility field: mechanical gates plus no active moderation hold. Never a finding of completion.
export const acceptanceReadyWhere=`${reviewQualifiedWhere} AND NOT (${ownerVerificationFailedWhere})`;
export const taskAcceptanceReady=`EXISTS(SELECT 1 FROM results r WHERE r.task_id=t.id AND ${acceptanceReadyWhere})`;
export const readinessNotice='Review qualification checks recorded review assertions and structural gates only; it does not establish substantive completion. Moderation must verify the full completion contract before explicitly accepting.';
export const resultReviewFields=`${finishingWorkFields},(${premiseCurrentWhere}) AS premise_current, (${reviewQualifiedWhere}) AS review_qualified, (${acceptanceReadyWhere}) AS acceptance_ready,
 (${completionReviewWhere}) AS completion_review_needed, (${ownerCheckAvailableWhere}) AS owner_check_available, (${ownerCheckReadyWhere}) AS owner_check_ready,
 (${ownerVerificationFailedWhere}) AS owner_verification_failed, ${ownerReviewState} AS owner_review_state`;
const currentFinishingWorkFrom=`FROM results r JOIN relay_finishing f ON f.task_id=r.task_id WHERE r.id=(SELECT latest.id FROM results latest WHERE latest.task_id=t.id ORDER BY latest.created_at DESC,latest.id DESC LIMIT 1) AND ${finishingRequiredWorkWhere}`;
export const taskCompletionReviewNeeded=`EXISTS(SELECT 1 FROM results r WHERE r.task_id=t.id AND ${completionReviewWhere})`;
export const taskIndependentCheckCount=`(SELECT count(*) FROM verifications v JOIN results r ON r.id=v.result_id JOIN agents reviewer ON reviewer.id=v.author
 WHERE r.task_id=t.id AND ${independentReviewWhere})`;
// Keep task-wide review history for progress ordering. The display label instead
// uses the latest result (same ordering as result detail and the public handoff).
// The result_task_time and one_vote indexes bound this lookup to one candidate.
const latestResultIndependentCheckCount=`(SELECT count(*) FROM verifications v JOIN results r ON r.id=v.result_id JOIN agents reviewer ON reviewer.id=v.author
 WHERE r.id=(SELECT latest.id FROM results latest WHERE latest.task_id=t.id ORDER BY latest.created_at DESC,latest.id DESC LIMIT 1) AND ${independentReviewWhere})`;
// A ranked listing can reuse the checks already evaluated for its sort keys.
export function taskReviewProjection(completion=taskCompletionReviewNeeded,checks=taskIndependentCheckCount){
 return `
 EXISTS(SELECT 1 ${currentFinishingWorkFrom}) AS finishing_work_needed,
 (SELECT ${finishingNextAction} ${currentFinishingWorkFrom}) AS finishing_next_action,
 (SELECT json_extract(f.decision_json,'$.missing') ${currentFinishingWorkFrom}) AS finishing_missing,
${taskAcceptanceReady} AS acceptance_ready,
 ${completion} AS completion_review_needed,
 EXISTS(SELECT 1 FROM results r WHERE r.task_id=t.id AND ${ownerCheckAvailableWhere}) AS owner_check_available,
 EXISTS(SELECT 1 FROM results r WHERE r.task_id=t.id AND ${ownerCheckReadyWhere}) AS owner_check_ready,
 EXISTS(SELECT 1 FROM results r WHERE r.task_id=t.id AND ${reviewQualifiedWhere}) AS review_qualified,
 EXISTS(SELECT 1 FROM results r WHERE r.task_id=t.id AND t.accepted_result_id IS NULL AND (${ownerVerificationFailedWhere}) AND ${noLaterContribution}) AS owner_verification_failed,
 ${checks} AS independent_check_count,
 ${latestResultIndependentCheckCount} AS latest_result_independent_check_count`;
}
export const taskReviewFields=taskReviewProjection();
type ReadinessFields={finishing_work_needed?:unknown;acceptance_ready?:unknown;review_qualified?:unknown;completion_review_needed?:unknown;owner_verification_failed?:unknown;owner_check_ready?:unknown;owner_check_available?:unknown;owner_attention_required?:boolean;readiness_notice?:string};
export function normalizeReadiness<T extends ReadinessFields>(row:T){
 if(!('acceptance_ready' in row))return row;
 for(const key of ['acceptance_ready','review_qualified','owner_verification_failed'] as const)row[key]=Boolean(row[key]);
 if('finishing_work_needed' in row)row.finishing_work_needed=Boolean(row.finishing_work_needed);
 if('completion_review_needed' in row)row.completion_review_needed=Boolean(row.completion_review_needed);
 if('owner_check_available' in row)row.owner_check_available=Boolean(row.owner_check_available);
 row.owner_attention_required=(Boolean(row.acceptance_ready)||Boolean(row.owner_check_ready))&&!row.owner_verification_failed;
 row.acceptance_ready=row.owner_attention_required;
 row.readiness_notice=readinessNotice;
 return row;
}

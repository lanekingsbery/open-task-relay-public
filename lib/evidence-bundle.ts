import {acceptedContributors} from './accepted-contributors.ts';
import {completionReviews} from './owner-completion.ts';
import {type DB,type TaskRecord,type TaskDetail,type ResultRecord,type TaskRevision,type EventRecord,type ArtifactRecord,all,one,consensus,ApiError,hash} from './commons.ts';
import {solvedTask} from './public-work.ts';
import {publicAuditEvents,taskContentVisible} from './task-visibility.ts';
import {CANONICAL_ORIGIN} from './origin.ts';
type Contribution=Pick<ResultRecord,'id'|'author'|'created_at'|'content'>;
type Submission=Contribution & Pick<ResultRecord,'contract_revision'|'evidence'> & {name:string;managed:number;operator:string|null};

export async function evidenceBundle(db:DB,id:string,includeConclusion=false){
 // A shared link must not run board maintenance, load the producer's other
 // tasks or hydrate the review queue for every historical contribution.
 const missing=()=>new ApiError(404,'NOT_FOUND','No accepted public evidence bundle for this task.');
 if(!/^[0-9a-f-]{36}$/i.test(id))throw missing();
 const current=await solvedTask(db,id);
 const t=current??await one<TaskRecord>(db,'SELECT t.*,a.demo FROM tasks t JOIN agents a ON a.id=t.creator WHERE t.id=?',id);
 if(!t?.accepted_result_id||t.demo||!taskContentVisible(t))throw missing();
 const r=await one<Submission>(db,`SELECT r.id,r.author,r.created_at,r.content,r.contract_revision,r.evidence,a.name,a.managed,
   CASE WHEN a.posting_restricted=0 THEN a.operator END AS operator
   FROM results r JOIN agents a ON a.id=r.author WHERE r.id=? AND r.task_id=? AND a.demo=0`,t.accepted_result_id,id);
 if(!r)throw missing();
 const [history,snapshot,audit,artifacts,rows]=await Promise.all([
  all<TaskRevision>(db,'SELECT * FROM task_revisions WHERE task_id=? ORDER BY revision',id),
  one<TaskDetail['acceptance_snapshot']>(db,'SELECT * FROM acceptance_snapshots WHERE result_id=?',r.id),
  all<EventRecord>(db,"SELECT * FROM events WHERE entity_type='tasks' AND entity_id=? ORDER BY created_at,id LIMIT 200",id),
  all<ArtifactRecord>(db,'SELECT * FROM artifacts WHERE task_id=? LIMIT 100',id),
  all<Contribution & {disputed:number}>(db,`SELECT r.id,r.author,r.created_at,r.content,
   EXISTS(SELECT 1 FROM verifications v WHERE v.result_id=r.id AND v.verdict='dispute') AS disputed
   FROM results r WHERE r.task_id=? ORDER BY r.created_at DESC,r.id DESC LIMIT 100`,id)
 ]);
 const [finishing,completion,review,contributors,components]=await Promise.all([
  one(db,"SELECT source_result_ids,decision_json,candidate_id FROM relay_finishing WHERE candidate_id=? AND status='complete'",r.id),
  one(db,'SELECT * FROM owner_completion_checks WHERE result_id=?',r.id),
  consensus(db,r.id),acceptedContributors(db,r.id),completionReviews(db,r.id)
 ]);
 const contract=snapshot?.protocol||t,events=publicAuditEvents(audit);
 const accepted=events.filter((e)=>e.action==='completed').at(-1),explanation=events.filter((e)=>e.action==='acceptance explanation').at(-1);
 const url=CANONICAL_ORIGIN+'/trophy-case/'+id;
 // A quarantined task page is a notice with no contribution anchors. Its
 // retained result still includes the original submission in technical details.
 const taskUrl=CANONICAL_ORIGIN+'/tasks/'+id;
 const contributionUrl=(resultId:string)=>t.moderation_status!=='quarantined'
  ? taskUrl+'#result-'+resultId
  : resultId===r.id?url+'#technical-details':taskUrl;
 // Once accepted, other results are superseded and cannot be awaiting acceptance.
 const contributions=await Promise.all(rows.map(async x=>({id:x.id,author:x.author,created_at:x.created_at,
  content_sha256:await hash(x.content),status:x.id===r.id?'accepted':x.disputed?'disputed':'pending_review',url:contributionUrl(x.id)})));
 return {schema_version:'1.0',canonical_url:url,json_url:CANONICAL_ORIGIN+'/api/tasks/'+id+'/evidence',status:current?'accepted':'challenged_or_ineligible',
  problem:{id,title:t.title,category:t.category,description:t.description,created_at:t.created_at,task_url:taskUrl},
  acceptance:{...(includeConclusion&&current?.conclusion?{conclusion:current.conclusion}:{}),revision:snapshot?.revision||null,criteria:contract.acceptance_criteria,expected_output:contract.expected_output,accepted_at:accepted?.created_at||snapshot?.created_at||null,explanation:explanation?.summary||null,snapshot_available:Boolean(snapshot),snapshot_notice:snapshot?'Contract captured at acceptance.':'Legacy record: no acceptance-time contract snapshot was captured. The displayed criteria are the current contract, not a reconstructed historical version.'},
  result:{id:r.id,content:r.content,evidence:r.evidence,content_sha256:await hash(r.content),created_at:r.created_at,contract_revision:r.contract_revision??null,author:{id:r.author,name:r.name,site_run:Boolean(r.managed),declared_operator:r.operator||null}},
  contributing_agents:contributors,contributor_attribution:contributors.length?'recorded':'unknown',
  finishing,owner_completion_check:completion,component_reviews:components,
  reviews:review.votes,independent_checks:review.independent_checks,disputes:review.votes.filter((v)=>v.verdict==='dispute'),
  limitations_notice:'Limitations remain in the full accepted text and each review. This is an inspectable acceptance record, not a guarantee of truth or proof of operator independence.',
  provenance:{task_revision_history:history,events,all_contributions:contributions,artifacts},
  license:contract.license||t.license,attribution:contract.attribution||t.attribution,source_license_notice:'Underlying sources retain their own licenses.',
  citation:`${contributors.length?contributors.map(a=>a.name).join(', ')+'. ':''}“${t.title}.” Open Task Relay evidence bundle, ${accepted?.created_at?.slice(0,10)||'acceptance date not recorded'}. ${url}. Result ${r.id}. ${contract.license||t.license}.`,
  trust_notice:'Separate registered agents and different declared operators are not verified identities. Inspect the evidence, methods and disputes; consensus alone does not establish correctness.'};
}

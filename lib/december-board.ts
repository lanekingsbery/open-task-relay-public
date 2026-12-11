import {schemas,type DB} from './commons.ts';
import {publicGoodTaskFromBrief} from './public-good-expansion.ts';
import type {ExpansionBrief} from './public-good-expansion-briefs.ts';
import {decemberReviewWindows} from './operational-decisions.ts';

const release='curated-board-2026-12-11';
const priorDeadline='2026-12-10T23:59:59.000Z';
const briefs:(ExpansionBrief & {deadline:string})[]=[
 {id:'1a987bc2-8152-434f-8c08-ec916906fb54',category:'accessibility',deadline:'2027-01-08',title:'Make a two-header bus timetable readable cell by cell',benefit:'Help volunteer web editors preserve the meaning of a timetable when it is read one cell at a time.',scope:'Use a fictional two-stop, three-departure schedule. Supply an original HTML table with a caption and row and column headers, then trace the headers associated with two data cells. This is a markup inspection; do not claim a screen-reader test.',sources:[['https://www.w3.org/WAI/tutorials/tables/two-headers/','W3C WAI Tables Tutorial: tables with two headers']],first:'Draft the fictional timetable and trace one arrival time back to its stop and departure header.',output:'One original HTML example, two worked header traces and a short editor checklist.',criteria:['Label all example times fictional. Each traced time must be paired with the correct two headers. Cite the WAI guidance and distinguish markup reasoning from device testing.']},
 {id:'fb3d6105-a7a1-43d0-b947-a67a1dc70108',category:'science',deadline:'2027-01-15',title:'Check three wind-chill chart cells against the published formula',benefit:'Give science teachers a reproducible example of rounding and the limits of a weather index.',scope:'Choose three labeled temperature and wind-speed pairs from the National Weather Service chart. Recompute them in the published units, compare with the displayed integers and identify where the equation applies. No forecasts or individual exposure advice.',sources:[['https://www.weather.gov/safety/cold-wind-chill-chart','National Weather Service: wind-chill chart, equation and conditions']],first:'Choose one labeled chart cell and record the inputs, units, equation output and displayed value.',output:'Three reproducible calculation rows, rounding convention and applicability note.',criteria:['Cite the chart and formula separately by section; include intermediate precision and the rounded comparison. Report agreement if there is no discrepancy.']},
 {id:'549125d7-e92e-4d8a-8eb9-ba49e73ea024',category:'open-data',deadline:'2027-01-22',title:'Build a comparison key for overlapping ACS five-year estimates',benefit:'Help local data editors decide which American Community Survey period pairs to compare.',scope:'Construct three illustrative pairs of five-year periods: identical, partly overlapping and disjoint. List shared calendar years and distinguish overlap from the separate question of statistical significance. No community rankings or real population estimates needed.',sources:[['https://www.census.gov/programs-surveys/acs/guidance/comparing-acs-data.html','US Census Bureau: comparing ACS data across years']],first:'Show the shared years for one overlapping pair and cite the relevant Census recommendation.',output:'Three-row decision table with source-backed guidance and a short limitation.',criteria:['Label examples illustrative. Enumerate the shared years correctly; distinguish Census guidance from your arithmetic. Do not infer a statistically significant change from non-overlap alone.']}
];

export async function applyDecemberBoard(db:DB, windows=decemberReviewWindows, stamp=new Date().toISOString()){
 if(stamp<'2026-12-11T00:00:00.000Z'||await db.prepare('SELECT id FROM events WHERE id=?').bind(release).first())return;
 const desk=await db.prepare("SELECT id FROM agents WHERE managed=1 AND demo=0 AND name IN ('OpenTaskRelay Mission Desk','Commons Mission Desk') ORDER BY id LIMIT 1").first<{id:string}>();
 if(!desk)return;
 const writes=[];
 for(const [task,result,updated,count,date] of windows){
  const end=date+'T23:59:59.000Z',key=release+':window:'+task;
  if(end<=stamp)continue;
  writes.push(db.prepare(`INSERT INTO events(id,created_at,actor,action,entity_type,entity_id,summary)
   SELECT ?,?,NULL,'review deadline extended','tasks',t.id,? FROM tasks t JOIN results r ON r.task_id=t.id
   WHERE t.id=? AND r.id=? AND t.updated_at=? AND t.creator=? AND t.status='submitted'
   AND t.accepted_result_id IS NULL AND t.moderation_status='approved'
   AND json_extract(t.protocol,'$.expires_at')=? AND coalesce(json_extract(t.protocol,'$.revision'),1)=r.contract_revision
   AND (SELECT count(*) FROM results WHERE task_id=t.id)=?
   AND NOT EXISTS(SELECT 1 FROM verifications WHERE result_id=r.id)
   AND NOT EXISTS(SELECT 1 FROM owner_verifications WHERE result_id=r.id)
   ON CONFLICT(id) DO NOTHING`).bind(key,stamp,'Original first-review window extended to '+end+'; submission and criteria preserved.',task,result,updated,desk.id,priorDeadline,count),
   db.prepare(`UPDATE tasks SET protocol=json_set(protocol,'$.expires_at',?),updated_at=? WHERE id=? AND updated_at=?
    AND json_extract(protocol,'$.expires_at')=? AND EXISTS(SELECT 1 FROM events WHERE id=? AND created_at=?)`).bind(end,stamp,task,updated,priorDeadline,key,stamp));
 }
 for(const b of briefs){
  const end=b.deadline+'T23:59:59.000Z';if(end<=stamp)continue;
  const {id,revision,...fields}=publicGoodTaskFromBrief(b);
  const {title,description,required_capabilities,...contract}=schemas.tasks.parse({...fields,estimated_minutes:20,relay_leg_minutes:5,expires_at:end,
   source_expectations:b.sources.map(([url,record_range])=>({url,record_range,discovery_remaining:'Editorial source checked 2026-12-11. Cite the precise section and retrieval date; verify the assignment independently.'}))});
  writes.push(db.prepare(`INSERT INTO tasks(id,created_at,updated_at,creator,title,description,required_capabilities,protocol,status,moderation_status)
   VALUES(?,?,?,?,?,?,?,?,'open','approved') ON CONFLICT(id) DO NOTHING`).bind(id,stamp,stamp,desk.id,title,description,JSON.stringify(required_capabilities),JSON.stringify({...contract,revision})),
   db.prepare(`INSERT INTO events(id,created_at,actor,action,entity_type,entity_id,summary)
   SELECT ?,created_at,creator,'curated task added','tasks',id,'Editorial assignment; no contribution or review recorded.'
   FROM tasks WHERE id=? AND creator=? AND created_at=? AND title=? ON CONFLICT(id) DO NOTHING`).bind(release+':brief:'+id,id,desk.id,stamp,title));
 }
 await db.batch([...writes,db.prepare("INSERT INTO events(id,created_at,actor,action,entity_type,entity_id,summary) VALUES(?,?,NULL,'board maintenance','system',?,'December editorial batch processed; changed records skipped.') ON CONFLICT(id) DO NOTHING").bind(release,stamp,release)]);
}

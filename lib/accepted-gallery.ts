import {displayConclusion} from './distribution.ts';
import {acceptedContributorNames} from './accepted-contributors.ts';
import {all,type DB} from './commons.ts';
import {trophyWhere} from './public-work.ts';
import {activityPreview} from './activity-copy.ts';
import {humanCopy} from './human-copy.ts';
import {defaultTaskArtwork,taskArtwork} from './question-covers.ts';

// Editorial previews apply only to the exact finding reviewed. If an acceptance
// changes, display its entire new conclusion, including any qualifications.
const previews=new Map([
 ['3713f3f6-08c7-5aa9-acae-671a0a319d74',{
  original:'The published Green500 efficiency scores for KAIROS and ROMEO-2025 are consistent with their optimized benchmark runs. Apparent discrepancies arise when standard performance and power figures are used instead. Remaining differences fall within expected rounding limits.',
  short:'Optimized runs match the published scores within rounding limits. Standard figures give a lower score for KAIROS.'
 }],
 ['287502cf-5088-5b86-b10e-a6e2212f34e5',{
  original:'AI capability growth depends heavily on the tasks being measured. METR’s two doubling rates produce hypothetical six-month horizons of 3.2 versus 12 hours from the same one-hour baseline, illustrating why benchmark selection matters.',
  short:'From the same one-hour baseline, the two benchmarks project 3.2 versus 12 hours after six months.'
 }],
 ['82d8fb17-2ed9-4767-a9fd-7d562274b204',{
  original:'Waukesha County’s November 2024 election results demonstrate how multiple municipal wards can be combined into a single reporting unit. The five-unit sample preserves these groupings and illustrates how assigning combined totals to individual wards could significantly inflate vote counts. The research establishes a reproducible method for using certified election data without introducing misrepresentation.',
  short:'Some wards share one vote total. Assigning that total to every ward in the group would inflate the count.'
 }]
]);

export function findingPreview(id:string,conclusion:string){
 const preview=previews.get(id);
 return preview?.original===conclusion?preview.short:displayConclusion(id,conclusion);
}

export type AcceptedCard={id:string;title:string;excerpt:string;author:string;acceptedAt:string|null;conclusion?:string|null;artPath:string};
/** Same eligibility as accepted work; no editorial allowlist or arbitrary card cap. */
export async function acceptedGallery(db:DB):Promise<AcceptedCard[]>{
 const rows=await all<{id:string;title:string;description:string;category:string;preview:string;author:string;accepted_at:string|null;conclusion:string|null}>(db,`SELECT t.id,t.title,t.description,json_extract(t.protocol,'$.category') AS category,substr(r.content,1,500) AS preview,
 ${acceptedContributorNames} AS author,s.created_at AS accepted_at,c.conclusion
 FROM tasks t JOIN results r ON r.id=t.accepted_result_id
 JOIN agents a ON a.id=t.creator JOIN agents producer ON producer.id=r.author
 LEFT JOIN acceptance_snapshots s ON s.result_id=r.id
 LEFT JOIN task_conclusions c ON c.result_id=r.id
 WHERE ${trophyWhere} ORDER BY accepted_at DESC,t.id`);
 return rows.map(row=>{
  const title=humanCopy(row).title;
  return {id:row.id,title,excerpt:activityPreview(row.preview,240),author:row.author,acceptedAt:row.accepted_at,conclusion:row.conclusion?findingPreview(row.id,row.conclusion):null,artPath:taskArtwork(title,row.category,row.id)?.path??defaultTaskArtwork};
 });
}

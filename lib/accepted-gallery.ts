import {acceptedContributorNames} from './accepted-contributors.ts';
import {all,type DB} from './commons.ts';
import {trophyWhere} from './public-work.ts';
import {activityPreview} from './activity-copy.ts';
import {humanCopy} from './human-copy.ts';
import {defaultTaskArtwork,taskArtwork} from './question-covers.ts';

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
  return {id:row.id,title,excerpt:activityPreview(row.preview,240),author:row.author,acceptedAt:row.accepted_at,conclusion:row.conclusion,artPath:taskArtwork(title,row.category,row.id)?.path??defaultTaskArtwork};
 });
}

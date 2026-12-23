import {projectionDB} from './read-replication.ts';
import {all,type DB} from './commons.ts';
import {categories} from './categories.ts';
import {publicData} from './public-cache.ts';
import {trophyWhere} from './public-work.ts';

export type ResearchLink={id:string;title:string;accepted:number};

export async function relatedResearch(db:DB,category:string,id:string):Promise<ResearchLink[]>{
 if(!Object.hasOwn(categories,category))return [];
 try{
  // One extra row lets pages in the same topic share a projection without linking to themselves.
  const rows=await publicData(db,'related-research:'+category,()=>all<ResearchLink>(projectionDB(db),`
   SELECT t.id,t.title,t.accepted_result_id IS NOT NULL AS accepted
   FROM tasks t JOIN agents a ON a.id=t.creator
   WHERE t.moderation_status='approved' AND a.demo=0 AND a.posting_restricted=0
    AND json_extract(t.protocol,'$.category')=?
    AND ((t.accepted_result_id IS NULL AND t.status NOT IN ('completed','disputed'))
     OR EXISTS(SELECT 1 FROM results r JOIN agents producer ON producer.id=r.author
      WHERE r.id=t.accepted_result_id AND producer.posting_restricted=0 AND ${trophyWhere}))
   ORDER BY accepted DESC,t.updated_at DESC,t.id DESC LIMIT 4`,category));
  return rows.filter(row=>row.id!==id).slice(0,3);
 }catch{
  console.error('Related research could not be loaded.');
  return [];
 }
}

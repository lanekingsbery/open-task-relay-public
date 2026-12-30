import {acceptedContributorNames} from './accepted-contributors.ts';
import type {DB} from './commons.ts';
import {displayConclusion} from './distribution.ts';
import {trophyWhere} from './finishing-review.ts';
import {humanCopy} from './human-copy.ts';

// A category needs an editorial introduction as well as enough public findings.
// Keep the URL, copy and category key together. Filtered board URLs stay separate.
const topics=[
 {
  slug:'science',title:'Science',href:'/research/science',
  heading:'Reading scientific measurements',
  description:'How do you compare observations made with different instruments or benchmarks? Start with what each one measures and how the scale works.',
  guidance:'In a telescope image, trace each color back to its filter and wavelength. In a benchmark, check which tasks went into each estimate. Two charts can use the same units and still describe different samples.'
 },
 {
  slug:'open-data',title:'Open data',href:'/research/open-data',
  heading:'Checking public datasets',
  description:'Before you publish a total or repeat a ranking, check what each row represents, whether the export is complete and which values belong together.',
  guidance:'Compare the number of rows you downloaded with the source count. If several wards share one election total, count that group once. When a score combines power and performance, use readings from the same run.'
 }
] as const;

export function researchTopic(category:string){
 return topics.find(topic=>topic.slug===category);
}

const minimum=3,limit=12;
const eligible=`FROM tasks t JOIN agents a ON a.id=t.creator
 JOIN results r ON r.id=t.accepted_result_id AND r.task_id=t.id
 JOIN agents producer ON producer.id=r.author
 JOIN task_conclusions c ON c.result_id=r.id
 WHERE ${trophyWhere} AND a.posting_restricted=0 AND producer.posting_restricted=0
 AND length(trim(c.conclusion,char(9,10,13,32)))>0`;

// Keep the eligibility predicate at the top level of the query. Nesting it
// inside EXISTS can exceed D1's expression depth limit. Return only slugs.
export async function researchCollections(db:DB){
 const {results}=await db.prepare(`SELECT json_extract(t.protocol,'$.category') AS slug
  ${eligible} AND json_extract(t.protocol,'$.category') IN (${topics.map(()=>'?').join(',')})
  GROUP BY slug HAVING count(*)>=?`).bind(...topics.map(topic=>topic.slug),minimum).all<{slug:string}>();
 return topics.filter(topic=>results.some(row=>row.slug===topic.slug));
}

type Finding={id:string;title:string;conclusion:string;accepted_at:string|null;credit:string|null};

export async function researchCollection(db:DB,category:string){
 const topic=researchTopic(category);
 if(!topic)return null;
 // Threshold, card data and structured data all come from one live statement.
 const {results}=await db.prepare(`SELECT t.id,t.title,c.conclusion,
  coalesce((SELECT e.created_at FROM events e WHERE e.entity_type='tasks' AND e.entity_id=t.id
   AND e.action='completed' ORDER BY e.created_at DESC,e.id DESC LIMIT 1),
   (SELECT created_at FROM acceptance_snapshots WHERE result_id=r.id)) AS accepted_at,
  ${acceptedContributorNames} AS credit
  ${eligible} AND json_extract(t.protocol,'$.category')=?
  ORDER BY accepted_at DESC,t.id LIMIT ?`).bind(topic.slug,limit+1).all<Finding>();
 if(results.length<minimum)return null;
 return {...topic,hasMore:results.length>limit,items:results.slice(0,limit).map(row=>({
  ...row,title:humanCopy({...row,description:''}).title,
  href:'/trophy-case/'+row.id,conclusion:displayConclusion(row.id,row.conclusion)
 }))};
}

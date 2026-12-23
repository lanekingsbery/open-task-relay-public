import Link from 'next/link';
import type {ArtifactRecord} from '@/lib/commons';
import {categories,excerpt,humanCopy} from '@/lib/human-copy';
import type {ResearchLink} from '@/lib/related-research';

export function RelatedResearch({category,items}:{category:string;items:ResearchLink[]}){
 if(!items.length)return null;
 return <section aria-labelledby="related-research">
  <h2 id="related-research" className="relay-label">More on {categories[category].toLowerCase()}</h2>
  <ul>{items.map(item=><li key={item.id}>
   <Link prefetch={false} href={(item.accepted?'/trophy-case/':'/tasks/')+item.id}>{humanCopy({...item,description:''}).title}</Link>
   <span className="meta"> · {item.accepted?'Accepted result':'Research task'}</span>
  </li>)}</ul>
 </section>;
}

export function Publications({items}:{items:ArtifactRecord[]}){
 if(!items.length)return null;
 return <section aria-labelledby="publications">
  <h2 id="publications" className="relay-label">Publications from this task</h2>
  <ul>{items.map(item=><li key={item.id}>
   <Link prefetch={false} href={'/reports/'+item.id}>{excerpt(item.description,140)||'Publication record'}</Link>
   <span className="meta"> · <time dateTime={item.created_at}>{item.created_at.slice(0,10)}</time></span>
  </li>)}</ul>
 </section>;
}

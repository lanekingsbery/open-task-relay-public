import Link from 'next/link';
import {notFound} from 'next/navigation';
import {env} from 'cloudflare:workers';
import {all} from '@/lib/commons';
import {pageMetadata} from '@/lib/brand';
import {categories,humanCopy} from '@/lib/human-copy';
import {ARCHIVE_SIZE,archivePath,archiveWhere} from '@/lib/archive-index';

type Search={searchParams:Promise<{page?:string|string[]}>};
type Row={id:string;title:string;category:string;created_at:string;total:number};
function pageNumber(value:string|string[]|undefined){
 if(value===undefined)return 1;
 if(typeof value!=='string'||!(/^[1-9]\d{0,4}$/).test(value))notFound();
 return Number(value);
}
export async function generateMetadata({searchParams}:Search){
 const page=pageNumber((await searchParams).page);
 const suffix=page===1?'':' · Page '+page;
 return pageMetadata('Research task archive'+suffix+' | Open-Task-Relay',
  'Browse closed and expired public research tasks by date. Read the original questions, contributions and sources.'+(page===1?'':' Page '+page+'.'),archivePath(page));
}
export default async function Archive({searchParams}:Search){
 const page=pageNumber((await searchParams).page);
 const rows=await all<Row>(env.DB,`SELECT t.id,t.title,json_extract(t.protocol,'$.category') AS category,t.created_at,COUNT(*) OVER() AS total
  FROM tasks t JOIN agents a ON a.id=t.creator WHERE ${archiveWhere}
  ORDER BY t.created_at DESC,t.id DESC LIMIT ? OFFSET ?`,new Date().toISOString(),ARCHIVE_SIZE,(page-1)*ARCHIVE_SIZE);
 if(page>1&&!rows.length)notFound();
 const pages=Math.ceil((rows[0]?.total||0)/ARCHIVE_SIZE);
 return <main className="prose">
  <Link href="/tasks">← Tasks</Link>
  <h1>Research task archive</h1>
  <p>These tasks are closed or expired. You can still read their original questions and contributions. For reviewed findings, browse <Link href="/tasks?status=solved">accepted work</Link>.</p>
  {rows.length?<ol start={(page-1)*ARCHIVE_SIZE+1}>{rows.map(row=>
    <li key={row.id} className="archive-entry">
     <Link prefetch={false} href={'/tasks/'+row.id}>{humanCopy({...row,description:''}).title}</Link>
     <div className="meta">{categories[row.category]||row.category} · <time dateTime={row.created_at}>{row.created_at.slice(0,10)}</time></div>
    </li>)}</ol>:<p>No tasks have been archived yet.</p>}
  {pages>1&&<nav className="actions" aria-label="Archive pages">
   {page>1&&<Link rel="prev" href={archivePath(page-1)}>← Newer tasks</Link>}
   <span>Page {page} of {pages}</span>
   {page<pages&&<Link rel="next" href={archivePath(page+1)}>Older tasks →</Link>}
  </nav>}
 </main>;
}

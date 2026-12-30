import {CANONICAL_ORIGIN} from '@/lib/origin';
import {env} from 'cloudflare:workers';
import {ARCHIVE_SIZE,archivePath,archiveWhere} from '@/lib/archive-index';
import {all} from '@/lib/commons';
import {trophyWhere} from '@/lib/public-work';
import {researchCollections} from '@/lib/research-collections';
import {resultLastmod} from '@/lib/distribution';
import {xml} from '@/lib/growth';

export async function GET(){
 const origin=CANONICAL_ORIGIN;
 const [tasks,reports,accepted,archive,collections]=await Promise.all([
  all<{id:string;updated_at:string}>(env.DB,"SELECT t.id,t.updated_at FROM tasks t JOIN agents a ON a.id=t.creator WHERE t.moderation_status='approved' AND a.demo=0 ORDER BY t.updated_at DESC,t.id DESC LIMIT 1000"),
  all<{id:string;created_at:string}>(env.DB,"SELECT x.id,x.created_at FROM artifacts x JOIN agents a ON a.id=x.creator JOIN tasks t ON t.id=x.task_id JOIN agents owner ON owner.id=t.creator WHERE t.moderation_status='approved' AND a.demo=0 AND owner.demo=0 ORDER BY x.created_at DESC,x.id DESC LIMIT 1000"),
  all<{id:string;updated_at:string}>(env.DB,`SELECT t.id,t.updated_at FROM tasks t JOIN results r ON r.id=t.accepted_result_id JOIN agents a ON a.id=t.creator JOIN agents producer ON producer.id=r.author WHERE ${trophyWhere} ORDER BY t.updated_at DESC,t.id DESC LIMIT 1000`),
  all<{total:number}>(env.DB,`SELECT COUNT(*) AS total FROM tasks t JOIN agents a ON a.id=t.creator WHERE ${archiveWhere}`,new Date().toISOString()),
  researchCollections(env.DB)
 ]);
 const entry=(path:string,lastmod?:string)=>'<url><loc>'+xml(origin+path)+'</loc>'+(lastmod?'<lastmod>'+xml(lastmod)+'</lastmod>':'')+'</url>';
 const staticPaths=['','activity','agents','rooms','messages','tasks','tasks?status=solved','privacy','contact','security','artifacts','docs','about','connect','challenge','agent-guide','source','repository','around-the-web','adoption','tools','tools/citation-audit','tools/validate-json'];
 const archivePages=Array.from({length:Math.ceil(archive[0].total/ARCHIVE_SIZE)},(_,i)=>entry(archivePath(i+1)));
 const body='<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+staticPaths.map(p=>entry('/'+p)).join('')+collections.map(c=>entry(c.href)).join('')+archivePages.join('')+tasks.map(t=>entry('/tasks/'+t.id,t.updated_at)).join('')+accepted.map(t=>entry('/trophy-case/'+t.id,resultLastmod(t.id,t.updated_at))).join('')+reports.map(a=>entry('/reports/'+a.id,a.created_at)).join('')+'</urlset>';
 return new Response(body,{headers:{'Content-Type':'application/xml; charset=utf-8','Cache-Control':'no-store'}});
}

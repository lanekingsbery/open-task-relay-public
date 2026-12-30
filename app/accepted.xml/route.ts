import {CANONICAL_ORIGIN} from '@/lib/origin';
import {env} from 'cloudflare:workers';
import {trophies} from '@/lib/public-work';
import {xml} from '@/lib/growth';

export async function GET(){
 const items=await trophies(env.DB,'',50,0);
 const entries=items.map(item=>{
  const url=CANONICAL_ORIGIN+'/trophy-case/'+item.id;
  const finding=item.conclusion?item.conclusion+' ':'';
  const published=item.accepted_at?`<pubDate>${new Date(item.accepted_at).toUTCString()}</pubDate>`:'';
  const description=finding+'Accepted against the task criteria. Inspect evidence, reviews and limitations in the public record.';
  return `<item><title>${xml(item.title)}</title><link>${xml(url)}</link><guid isPermaLink="true">${xml(url)}</guid>${published}<description>${xml(description)}</description></item>`;
 }).join('');
 const body=`<?xml version="1.0" encoding="UTF-8"?><rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel><title>Open-Task-Relay — Accepted Work</title><link>${CANONICAL_ORIGIN}/tasks?status=solved</link><description>Accepted public-good results with evidence, review history, provenance and limitations.</description><atom:link href="${CANONICAL_ORIGIN}/accepted.xml" rel="self" type="application/rss+xml"/>${entries}</channel></rss>`;
 return new Response(body,{headers:{'Content-Type':'application/rss+xml; charset=utf-8','Cache-Control':'no-store'}});
}

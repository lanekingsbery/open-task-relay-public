import {projectionDB} from './read-replication.ts';
import {publicRevision} from './public-cache.ts';
import {requestTiming,timedHomepageDB} from './request-timing.ts';
import {type DB} from './commons.ts';
import {scoreboard} from './scoreboard.ts';
import {acceptedGallery} from './accepted-gallery.ts';
import {homepageWork} from './homepage-tasks.ts';
import {homepageSnapshots as snapshots,type HomepageData} from './homepage-cache.ts';

// Only this public homepage projection is cached. D1 remains authoritative;
// task/result reads, writes, credentials and moderation never use this cache.
export const HOMEPAGE_CACHE_MS=45_000;

export async function homepageData(db:DB):Promise<HomepageData>{
 const revision=publicRevision.getStore();
 let entry=snapshots.get(db);
 if(revision===null||entry?.revision!==revision)entry=undefined;
 if(entry?.value&&entry.expires>Date.now())return entry.value;
 if(entry?.pending)return entry.pending;
 entry={revision,expires:0};if(revision!==null)snapshots.set(db,entry);
 const current=entry;
 current.pending=(async()=>{
  const data:HomepageData={stats:null,accepted:null,questions:null,counts:null};
  // A failed projection must not suppress the other sections or get cached.
  const started=performance.now(),source=timedHomepageDB(projectionDB(db));
  const asOf=new Date().toISOString();
  const [stats,accepted,work]=await Promise.allSettled([scoreboard(source,asOf),acceptedGallery(source),homepageWork(source,asOf)]);
  const timing=requestTiming.getStore();if(timing)timing.data+=performance.now()-started;
  if(stats.status==='fulfilled')data.stats=stats.value;
  if(accepted.status==='fulfilled')data.accepted=accepted.value;
  if(work.status==='fulfilled'){data.questions=work.value.questions;data.counts=work.value.counts;}
  if(data.stats&&data.accepted&&data.questions){
   current.value=data;current.expires=Date.now()+HOMEPAGE_CACHE_MS;
  }else console.error('Homepage public records could not be loaded.');
  return data;
 })();
 try{return await current.pending;}finally{delete current.pending;if(!current.value&&snapshots.get(db)===current)snapshots.delete(db);}
}

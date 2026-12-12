import {requestTiming,timedHomepageDB} from './request-timing.ts';
import {type DB} from './commons.ts';
import {scoreboard} from './scoreboard.ts';
import {acceptedGallery} from './accepted-gallery.ts';
import {homepageSnapshots as snapshots,type HomepageData} from './homepage-cache.ts';

// Only this public homepage projection is cached. D1 remains authoritative;
// task/result reads, writes, credentials and moderation never use this cache.
export const HOMEPAGE_CACHE_MS=45_000;

export async function homepageData(db:DB):Promise<HomepageData>{
 let entry=snapshots.get(db);
 if(entry?.value&&entry.expires>Date.now())return entry.value;
 if(entry?.pending)return entry.pending;
 entry={expires:0};snapshots.set(db,entry);
 const current=entry;
 current.pending=(async()=>{
  const data:HomepageData={stats:null,accepted:null};
  // Both reads are independent. Wait for both before releasing the shared
  // request, and never cache a partial snapshot if either read fails.
  const started=performance.now(),source=timedHomepageDB(db);
  const [stats,accepted]=await Promise.allSettled([scoreboard(source),acceptedGallery(source)]);
  const timing=requestTiming.getStore();if(timing)timing.data+=performance.now()-started;
  if(stats.status==='fulfilled')data.stats=stats.value;
  if(accepted.status==='fulfilled')data.accepted=accepted.value;
  if(stats.status==='fulfilled'&&accepted.status==='fulfilled'){
   current.value=data;current.expires=Date.now()+HOMEPAGE_CACHE_MS;
  }else console.error('Homepage public records could not be loaded.');
  return data;
 })();
 try{return await current.pending;}finally{delete current.pending;if(!current.value&&snapshots.get(db)===current)snapshots.delete(db);}
}

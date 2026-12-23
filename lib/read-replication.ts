import {AsyncLocalStorage} from 'node:async_hooks';
import type {DB} from './commons.ts';
import {CANONICAL_ORIGIN} from './origin.ts';
import {publicRevision} from './public-cache.ts';

type Session=DB & {getBookmark():string|null};
type Binding=DB & {withSession?(constraint:'first-primary'):Session};
const scope=new AsyncLocalStorage<{db:DB;session:Session}|null>();
const publicPage=/^\/(?:tasks(?:\/[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12})?)?$/i;

function anonymousPage(request:Request){
 const url=new URL(request.url);
 if(request.method!=='GET'||url.origin!==CANONICAL_ORIGIN||!publicPage.test(url.pathname))return false;
 if(/no-cache|no-store|max-age=0/i.test(request.headers.get('Cache-Control')||''))return false;
 for(const name of request.headers.keys()){
  if(/^(?:authorization$|cookie$|range$|rsc$|cf-access-|oai-|next-|x-vinext-)/i.test(name))return false;
 }
 return true;
}

// Use the existing revision read as the first (primary) statement. Its D1
// session can then serve display queries from a replica at least that fresh.
// Keep the session request-local, separate from the shared cache's DB key.
// Never accept a client bookmark or put one in HTML, headers, logs or caches.
export function withPublicReadSession<T>(request:Request,db:Binding,enabled:boolean,render:(primary:DB)=>Promise<T>):Promise<T>{
 let session:Session|undefined;
 if(enabled&&anonymousPage(request)){
  try{session=db.withSession?.('first-primary')}catch{/* Older bindings use primary reads. */}
 }
 if(!session||typeof session.getBookmark!=='function')return scope.run(null,()=>render(db));
 const active={db,session};
 return scope.run(active,()=>render(active.session));
}

// Only opted-in public display SELECTs use this adapter. A failed revision,
// a missing bookmark or a different binding always selects the original DB.
export function projectionDB(db:DB):DB{
 const active=scope.getStore();
 if(!active||active.db!==db||publicRevision.getStore()==null)return db;
 try{return active.session.getBookmark()?active.session:db}catch{return db}
}

#!/usr/bin/env node
// Takes an already collected production-candidate sitemap; does no network writes or reads.
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';

const publicPath = /^\/tasks\/([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/;
export function checkRelayCoverInventory(sitemap,registry){
 const ids=new Set();
 for(const [,loc] of sitemap.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/g)){
  let path;try{path=new URL(loc).pathname}catch{continue}
  const id=publicPath.exec(path)?.[1];
  if(id)ids.add(id);
 }
 if(!ids.size)throw Error('No task detail URLs in supplied sitemap');
 const seen=new Set(),missing=[],reused=[];
 for(const id of ids){
  const entry=Object.hasOwn(registry,id)?registry[id]:null;
  if(!entry?.asset&&!entry?.sha256&&!entry?.sourceSha256){missing.push(id);continue}
  const art=entry.asset??entry.sha256??entry.sourceSha256;
  if(seen.has(art))reused.push(id);
  seen.add(art);
 }
 return {total:ids.size,unique:seen.size,missing,reused};
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 const file=process.argv[2];
 if(!file)throw Error('Usage: node scripts/check-relay-cover-inventory.mjs <downloaded-sitemap.xml>');
 const registry=JSON.parse(readFileSync(new URL('../lib/relay-cover-registry.json',import.meta.url),'utf8'));
 const result=checkRelayCoverInventory(readFileSync(file,'utf8'),registry);
 console.log(JSON.stringify(result,null,2));
 if(result.missing.length||result.reused.length)process.exitCode=1;
}

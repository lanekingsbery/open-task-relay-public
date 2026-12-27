import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import sharp from 'sharp';
import {questionShareSize} from '../lib/question-art.mjs';
import covers from '../lib/relay-cover-registry.json' with {type:'json'};

const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const validId=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const validDigest=/^[0-9a-f]{64}$/;
const sourceRoot=resolve(import.meta.dirname,'../artwork/relay-covers');
const limit=350_000;

/** Compile exact source-export-validated vectors into social-safe raster assets. */
export async function buildRelayCovers(brand){
 const dir=resolve(brand,'relay-covers');
 await mkdir(dir,{recursive:true});
 const known=new Set(Object.values(covers).map(item=>item.sha256).filter(Boolean));
 const compiled=Object.entries(covers).filter(([,item])=>item.sourceSha256);
 for(let i=0;i<compiled.length;i+=4){
  await Promise.all(compiled.slice(i,i+4).map(async ([id,{sourceSha256}])=>{
   if(!validId.test(id)||!validDigest.test(sourceSha256))throw new Error('Invalid compiled cover entry');
   const stem=id+'.'+sourceSha256.slice(0,12), vector=await readFile(resolve(sourceRoot,stem+'.svg'));
   if(vector.length>48_000||digest(vector)!==sourceSha256)throw new Error('Unreviewed relay vector '+id);
   const jpg=await sharp(vector,{limitInputPixels:1200*630}).resize(questionShareSize).flatten({background:'#192d3a'}).jpeg({quality:82,mozjpeg:true}).toBuffer();
   const {width,height,format,exif,iptc,xmp}=await sharp(jpg).metadata(), hash=digest(jpg);
   if(format!=='jpeg'||width!==1200||height!==630||jpg.length>limit||exif||iptc||xmp||known.has(hash))
    throw new Error('Invalid or reused built relay artwork '+id);
   known.add(hash);
   await writeFile(resolve(dir,stem+'.jpg'),jpg,{flag:'wx'});
  }));
 }
 console.log('Built '+compiled.length+' distinct relay cover JPEGs.');
}

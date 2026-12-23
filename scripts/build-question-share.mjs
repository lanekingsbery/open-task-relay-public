import {mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import sharp from 'sharp';
import {questionArtSheets,questionShareFile,questionShareSize} from '../lib/question-art.mjs';

// Make one real image per tile for crawlers. Only trusted files from the build are read.
export async function buildQuestionShareCards(brand){
 await mkdir(resolve(brand,'task-share'),{recursive:true});
 for(const [sheet,{file,columns,rows}] of Object.entries(questionArtSheets)){
  const source=resolve(brand,file);
  const {width,height}=await sharp(source).metadata();
  if(!width||!height||width<columns*3||height<rows*3)throw new Error('Invalid question art sheet: '+file);
  for(let index=0;index<columns*rows;index++){
   const column=index%columns,row=Math.floor(index/columns);
   const left=Math.round(column*width/columns),top=Math.round(row*height/rows);
   // Trim the tile edges so adjacent cells don't show in the social image.
   const tile={left:left+1,top:top+1,width:Math.round((column+1)*width/columns)-left-2,
    height:Math.round((row+1)*height/rows)-top-2};
   await sharp(source).extract(tile).resize({...questionShareSize,fit:'cover',position:'centre'})
     .jpeg({quality:78,mozjpeg:true}).toFile(resolve(brand,questionShareFile(sheet,index)));
  }
 }
}

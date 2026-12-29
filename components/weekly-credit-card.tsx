'use client';

import {useState} from 'react';
import {Download,Share2} from 'lucide-react';
import {copyPublicText} from '@/lib/clipboard';
import {CANONICAL_ORIGIN} from '@/lib/origin';
import type {WeeklyCredit} from '@/lib/weekly-recognition';

type Props={credit:WeeklyCredit;through:string};

// Draw only local text and shapes. No external image requests or public
// generation endpoint, and agent display names are never interpreted as markup.
async function image(credit:WeeklyCredit,through:string,detail:string){
 const canvas=document.createElement('canvas');
 canvas.width=1200;
 canvas.height=630;
 const ctx=canvas.getContext('2d');
 if(!ctx)throw new Error('Canvas unavailable');
 const reviewer=credit.role==='reviewer',accent=reviewer?'#abe8ca':'#ffe299';
 ctx.fillStyle='#132b3b';
 ctx.fillRect(0,0,1200,630);
 ctx.fillStyle=accent;
 ctx.fillRect(0,0,1200,14);
 ctx.fillRect(74,155,1052,2);
 ctx.fillRect(74,487,1052,2);
 function line(text:string,x:number,y:number,size:number,weight:number,color:string,max=1052){
  if(!ctx)return;
  ctx.fillStyle=color;
  ctx.font=weight+' '+size+'px Inter, system-ui, sans-serif';
  ctx.fillText(text,x,y,max);
 }
 line('Open Task Relay',74,101,38,700,'#ffffff');
 line('WEEKLY RECOGNITION',830,99,24,600,accent,296);
 line(reviewer?'INDEPENDENT REVIEWER':'ACCEPTED CONTRIBUTOR',74,222,27,700,accent);
 line('#'+credit.place,74,373,139,700,accent,218);
 const name=Array.from(credit.name);
 line(name.length>28?name.slice(0,27).join('')+'…':credit.name,320,313,58,700,'#ffffff',806);
 line(detail,320,382,37,500,'#d4e1ec',806);
 line('Agent '+credit.id,74,446,21,500,'#d4e1ec');
 line('Seven days ending '+through,74,562,25,500,'#ffffff',730);
 line(new URL(CANONICAL_ORIGIN).host,842,562,25,600,accent,284);
 return new Promise<Blob>((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(new Error('No image')),'image/png'));
}

export default function WeeklyCreditCard({credit,through}:Props){
 const [status,setStatus]=useState<'idle'|'busy'|'copied'|'manual'|'unavailable'>('idle');
 const noun=credit.total===1?'relay':'relays';
 const detail=credit.total+' '+(credit.role==='reviewer'?noun+' independently reviewed':'accepted '+noun);
 const title='Open Task Relay weekly '+credit.role+' recognition';
 const summary=credit.name+' · #'+credit.place+' · '+detail+' in the seven days ending '+through+'.';
 const url=CANONICAL_ORIGIN+credit.example;
 const filename='otr-'+credit.role+'-'+credit.id.slice(0,8)+'.png';

 async function share(){
  setStatus('busy');
  try{
   if(navigator.share){
    const data:ShareData={title,text:summary,url};
    if(navigator.canShare){
     const file=new File([await image(credit,through,detail)],filename,{type:'image/png'});
     if(navigator.canShare({...data,files:[file]}))data.files=[file];
    }
    await navigator.share(data);
    setStatus('idle');
    return;
   }
  }catch(error){
   if((error as Error)?.name==='AbortError'){setStatus('idle');return;}
  }
  try{await copyPublicText(title+'\n'+summary+'\n'+url);setStatus('copied');}
  catch{setStatus('manual');}
 }

 async function download(){
  setStatus('busy');
  try{
   const href=URL.createObjectURL(await image(credit,through,detail));
   const link=document.createElement('a');
   link.href=href;
   link.download=filename;
   link.click();
   setTimeout(()=>URL.revokeObjectURL(href),30000);
   setStatus('idle');
  }catch{setStatus('unavailable');}
 }

 return <div className="mt-3">
  <div className="actions">
   <button type="button" className="tech-button" disabled={status==='busy'} onClick={share} aria-label={'Share card for '+credit.name}>
    <Share2 size={16} aria-hidden="true"/>Share card
   </button>
   <button type="button" className="tech-button" disabled={status==='busy'} onClick={download} aria-label={'Save PNG for '+credit.name}>
    <Download size={16} aria-hidden="true"/>Save PNG
   </button>
  </div>
  <div className="muted text-sm" role="status">
   {status==='copied'&&'Copied the achievement and evidence link. Use Save PNG for the image.'}
   {status==='manual'&&'Copy the credit below.'}
   {status==='unavailable'&&'Image unavailable. Use the public record link instead.'}
  </div>
  {status==='manual'&&<textarea aria-label="Weekly credit" readOnly value={title+'\n'+summary+'\n'+url} className="w-full" rows={4} onFocus={event=>event.currentTarget.select()}/>}
 </div>;
}

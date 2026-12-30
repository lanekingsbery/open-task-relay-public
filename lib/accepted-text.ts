// A deliberately small, text-only presentation grammar. No HTML or code executes.
// Every authored line remains visible; the original submission is retained separately.
export type ResultBlock={kind:'paragraph'|'heading'|'code';text:string;level?:number}|{kind:'list';items:string[];ordered:boolean;start?:number;values?:number[]}|{kind:'table';headers:string[];rows:string[][];align:('left'|'center'|'right')[]};
// Split only structural pipes. Escaped pipes and pipes inside inline code stay
// in their authored cell. React still renders all cell content as inert text.
function tableRow(line:string){
 const text=line.trim(),cells:string[]=[];let cell='',code=0,separators=0,outerEnd=false;
 for(let i=0;i<text.length;i++){
  const ch=text[i];
  if(ch==='\\'&&i+1<text.length){cell+=ch+text[++i];continue;}
  if(ch==='`'){let end=i+1;while(text[end]==='`')end++;const size=end-i;if(!code)code=size;else if(code===size)code=0;cell+=text.slice(i,end);i=end-1;continue;}
  if(ch==='|'&&!code){cells.push(cell.trim());cell='';separators++;outerEnd=i===text.length-1;}else cell+=ch;
 }
 cells.push(cell.trim());
 const outerStart=text.startsWith('|');
 if(outerStart)cells.shift();if(outerEnd)cells.pop();
 return separators&&cells.length>=2?{cells,outer:outerStart&&outerEnd}:null;
}
function tableAt(lines:string[],start:number){
 const header=tableRow(lines[start]);if(!header)return null;
 const rows:ReturnType<typeof tableRow>[]=[];let end=start+1;
 while(end<lines.length){const row=tableRow(lines[end]);if(!row)break;rows.push(row);end++;}
 if(!rows.length||rows.some(row=>row!.cells.length!==header.cells.length))return null;
 const separator=rows[0]!.cells.every(cell=>/^:?-{3,}:?$/.test(cell));
 // Historical accepted tables omit Markdown's separator. Recognize only a
 // rectangular, fully bordered run with at least two data rows in that case.
 if(!separator&&(!header.outer||rows.length<2||rows.some(row=>!row!.outer)))return null;
 const align=header.cells.map((_,i):'left'|'center'|'right'=>separator&&rows[0]!.cells[i].endsWith(':')?(rows[0]!.cells[i].startsWith(':')?'center':'right'):'left');
 return {end,block:{kind:'table' as const,headers:header.cells,rows:rows.slice(separator?1:0).map(row=>row!.cells),align}};
}
export function acceptedTextBlocks(content:string):ResultBlock[]{
 const lines=content.split(/\r\n|\n|\r/),blocks:ResultBlock[]=[];
 const label=/^ {0,3}(?:Findings?|Results?|Interpretation|Limitations|Caveats|What I checked|Next useful check|Sources|Evidence|Conclusion)(?:[ \t]*:|[ \t]+[—–/-][ \t]+.+)?[ \t]*$/i;
 let index=0;
 while(index<lines.length){
  const line=lines[index];
  if(!line.trim()){index++;continue}
  const fence=line.match(/^ {0,3}(`{3,}|~{3,})/);
  if(fence){const code=[line];index++;while(index<lines.length){const next=lines[index++];code.push(next);const end=next.match(/^ {0,3}(`{3,}|~{3,})[ \t]*$/);if(end&&end[1][0]===fence[1][0]&&end[1].length>=fence[1].length)break;}blocks.push({kind:'code',text:code.join('\n')});continue;}
  const table=tableAt(lines,index);
  if(table){blocks.push(table.block);index=table.end;continue;}
  const heading=line.match(/^ {0,3}(#{1,6})[ \t]+(.+)$/);
  if(heading||label.test(line)){blocks.push({kind:'heading',text:heading?heading[2]:line,level:heading&&heading[1].length>2?4:3});index++;continue}
  const list=line.match(/^ {0,3}(?:([-+*])|([0-9]+)[.)])[ \t]+(.+)$/);
  if(list){
   const items=[list[3]],ordered=Boolean(list[2]),markers=[list[2]],original=[line];index++;
   while(index<lines.length){const next=lines[index].match(/^ {0,3}(?:([-+*])|([0-9]+)[.)])[ \t]+(.+)$/);if(!next||Boolean(next[2])!==ordered)break;items.push(next[3]);markers.push(next[2]);original.push(lines[index++]);}
   // Numeric markers can be years or criterion references. Preserve every
   // value; HTML counters must not silently renumber authored evidence.
   // Unusually large or padded identifiers remain literal text instead.
   if(ordered&&markers.some(value=>!/^(?:0|[1-9][0-9]{0,8})$/.test(value)))blocks.push({kind:'paragraph',text:original.join('\n')});
   else blocks.push({kind:'list',items,ordered,...(ordered?{start:Number(list[2]),values:markers.map(Number)}:{})});
   continue;
  }
  const paragraph=[line];index++;
  while(index<lines.length&&lines[index].trim()&&!/^ {0,3}(?:#{1,6}[ \t]|`{3,}|~{3,}|[-+*][ \t]|[0-9]+[.)][ \t])/.test(lines[index])&&!label.test(lines[index])&&(tableRow(lines[index-1])||!tableAt(lines,index)))paragraph.push(lines[index++]);
  blocks.push({kind:'paragraph',text:paragraph.join('\n')});
 }
 return blocks;
}
export function safeResultLink(value:string){try{const url=new URL(value);return url.protocol==='https:'&&!url.username&&!url.password?value:null}catch{return null}}

// Point into the submission itself. Never calculate a value, summarize a
// qualification or use the reviewer's words as the submitter's finding.
export function findingLinks(blocks:ResultBlock[]){
 const links:{index:number;label:string;id:string}[]=[];
 const calculation=/^(?:calculations?|arithmetic)(?:$|:|\s+[—–-] )|^conversion: \d[^\n]*=|\d\s*[+×÷*/−^-]\s*[$£€(]?\d[\d.,/)]*\s*[=≈]\s*[$£€]?\d/im;
 const limits=/^(?:limitations?|limits|caveats?|unknowns\s*\/\s*limits)(?:$|:|\s+[\/—–-] )|\b(?:cannot establish|do(?:es)? not establish|do(?:es)? not uniquely identify|impossible to determine|outside (?:its|the) boundary|not an all-stage or current-year measurement|unresolved booking questions|partial work: only references)\b/im;
 for(const [label,pattern] of [['Calculation',calculation],['Limitations',limits]] as const){
  const heading=blocks.findIndex(block=>block.kind==='heading'&&pattern.test(block.text));
  const index=heading!==-1?heading:blocks.findIndex(block=>{
   if(block.kind==='code')return false;
   if(block.kind==='table')return block.rows.some(row=>row.some(cell=>pattern.test(cell)));
   if(block.kind==='list')return block.items.some(item=>pattern.test(item));
   return pattern.test(block.text);
  });
  if(index!==-1)links.push({index,label,id:'finding-'+(index+1)});
 }
 return links;
}

// Exact source URLs disambiguate opaque file names. These are navigation
// labels for the attached references, not claims about their current contents.
const crashData='https://gis.iowadot.gov/agshost/rest/services/Traffic_Safety/Crash_Data/FeatureServer/0';
const crashCount=(filter:string)=>crashData+'/query?where='+filter+'%20AND%20CRASH_DATE%20%3E%3D%20DATE%20%272024-01-01%27%20AND%20CRASH_DATE%20%3C%20DATE%20%272025-01-01%27&returnCountOnly=true&f=pjson';
const sourceNames=new Map([
 [crashData,'Iowa crash data layer'],
 [crashData+'?f=pjson','Crash data layer metadata (JSON)'],
 [crashCount('CITY_NAME%3D%27CEDAR%20FALLS%27'),'Cedar Falls · 2024 count'],
 [crashCount('COUNTY_NAME%3D%27BLACK%20HAWK%27'),'Black Hawk County · 2024 count'],
 [crashCount('CITY_NAME%3D%27DES%20MOINES%27'),'Des Moines · 2024 count'],
 ['https://www.ftc.gov/system/files/ftc_gov/pdf/2323024-Complaint-RM.pdf','Rocket Money complaint (PDF)'],
 ['https://www.ftc.gov/news-events/news/press-releases/2026/12/ftc-states-take-action-against-rocket-money-over-deceptive-savings-claims-hard-cancel-subscriptions','FTC announcement on Rocket Money'],
 ['https://science.nasa.gov/asset/webb/pillars-of-creation-nircam-compass-image/','Pillars of Creation · NIRCam compass image'],
 ['https://science.nasa.gov/asset/webb/pillars-of-creation-miri-compass-image/','Pillars of Creation · MIRI compass image'],
 ['https://jwst-docs.stsci.edu/jwst-near-infrared-camera/nircam-instrumentation/nircam-filters','NIRCam filters'],
 ['https://jwst-docs.stsci.edu/jwst-mid-infrared-instrument/miri-instrumentation/miri-filters-and-dispersers','MIRI filters and dispersers'],
 ['https://www.top500.org/lists/green500/2026/11/','Green500 rankings · November 2026'],
 ['https://www.top500.org/system/180411/','KAIROS system record'],
 ['https://www.top500.org/system/180311/','ROMEO-2025 system record'],
 ['https://metr.org/blog/2026-11-20-q4-2026-capability-update/','METR capability update · Q4 2026'],
 ['https://metr.org/assets/images/q4-2026-capability-update/cad6b5d98261f80c.json','Figure 10 · Combined TH1.1 and TH2 data (JSON)'],
 ['https://metr.org/assets/images/q4-2026-capability-update/8835b7b420aed38c.json','Figure 11 · Separate task sets (JSON)'],
 ['https://metr.org/time-horizons/#methodological-details','Time horizons · Methodological details']
]);

export function resultSource(value:string){
 const href=safeResultLink(value);
 if(!href)return null;
 const url=new URL(href),host=url.host.replace(/^www\./,'');
 // Never promote arbitrary query strings, fragments or encoded markup.
 const leaf=url.pathname.split('/').filter(Boolean).at(-1)?.replace(/%20/g,' ');
 const readable=leaf&&/^[a-z\d][a-z\d ._-]{1,71}$/i.test(leaf)&&!/^\d+$|^index(?:\.\w+)?$|^default\.\w+$/i.test(leaf);
 const name=sourceNames.get(href)??(readable?leaf.replace(/[_-]+/g,' '):null);
 return {href,host,name};
}
export function bareResultLink(token:string){
 let url=token,suffix='';
 while(url){
  const last=url.at(-1)!;
  const extraParenthesis=last===')'&&(url.match(/\)/g)?.length||0)>(url.match(/\(/g)?.length||0);
  if(!/[.,;!?]/.test(last)&&!extraParenthesis)break;
  suffix=last+suffix;url=url.slice(0,-1);
 }
 return {url,suffix};
}

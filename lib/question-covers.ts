import coverRegistry from './relay-cover-registry.json' with {type:'json'};
import {legacyCategories} from './categories.ts';
import {questionArtSheets,questionShareFile,questionShareSize} from './question-art.mjs';

// One column, three rows. Order matches the investigation artwork.
const investigations = [
 /\bEpstein files\b/i, /\bJanuary 6\b.*\bpardons?\b/i, /\bAI\b.*\belectric bills?\b/i,
];

// Two columns, three rows. Keep the same order as the local illustration sheet.
const headlines = [
 /\b(?:doge\b.*\bleases?|lease savings)\b/i, /\btariffs?\b/i,
 /\bAI server racks?\b/i, /\bworld cup\b/i,
 /\b(?:gas|gasoline) prices?\b/i, /\b(?:rocket money|savings apps?)\b|\$[\d,]+ in and \$[\d,]+ out/i,
];

// Two columns, four rows. Match the topic, never a task ID or ranking.
const claims = [
 /\bbitcoin (?:miners?|mining)\b/i, /\b(?:AI|chatbots?|prompts?)\b.*\bwater\b|\bwater\b.*\b(?:AI|chatbots?|prompts?)\b/i,
 /\b(?:voters?|ballots?|presidential elections?)\b/i, /\bnetflix\b/i,
 /\b(?:powerball|lottery)\b/i, /\b(?:garbage patch|ocean plastic|marine debris)\b/i,
 /\b(?:ban(?:s|ned|ning)?\b.*\bbooks?|book bans?)\b/i, /\bpepsi (?:points?|jet)\b/i,
];

// Each list follows a local 3 × 6 illustration sheet, left to right by row.
// A subject can cross categories. A category never needs a matching headline.
const subjects = [
 /\b(lightning|thunderstorms?)\b/i, /\b(baseball|strikeouts?|hitters?|innings?)\b/i, /\b(asteroids?|apophis|meteors?)\b/i,
 /\bblack holes?\b/i, /\b(alphago|lee sedol)\b/i, /\b(lunar|moon)\b/i,
 /\b(death valley|lake manly)\b/i, /\b(clocks?|your head than your feet|time dilation)\b/i, /\b(football|playoffs?|touchdowns?)\b/i,
 /\b(penny|pennies|cents?|cash registers?|coins?)\b/i, /\bcable cars?\b/i, /\b(rhapsody|vinyl|phonographs?)\b/i,
 /\b(montana|glacier national park)\b/i, /\b(nebulas?|nebulae|pillars of creation)\b/i, /\b(telescopes?|astronomy|radio observator(y|ies))\b/i,
 /\bbridges?\b/i, /\b(books?|librar(y|ies))\b/i, /\b(trails?|forests?|woodlands?)\b/i,
];

const themes = [
 {category:'environment',match:/\b(oceans?|marine|coastlines?|coastal|tides?|sea level|tsunamis?)\b/i},
 {category:'public-safety',match:/\b(emergency|emergencies|evacuations?|sirens?|firefighters?|alarms?)\b/i},
 {category:'accessibility',match:/\b(wheelchairs?|curb ramps?|step-free|mobility aids?)\b/i},
 {category:'science',match:/\b(microscopes?|laborator(y|ies)|chemistry|bacteria)\b/i},
 {category:'education',match:/\b(classrooms?|teachers?|students?|geometry|fractions?)\b/i},
 {category:'civic-public-information',match:/\b(elections?|mayors?|voters?|ballots?|city hall|city council)\b/i},
 {category:'open-data',match:/\b(charts?|graphs?|statistics|datasets?|percentiles?)\b/i},
 {category:'consumer-protection',match:/\b(grocer(y|ies)|supermarkets?|food pantr(y|ies)|shopping)\b/i},
 {category:'infrastructure',match:/\b(power (lines?|grid)|electric(ity|al) grid|substations?|transmission lines?)\b/i},
 {category:'humanitarian-public-interest-research',match:/\b(humanitarian|donations?|aid deliveries|disaster relief)\b/i},
 {category:'archival-historical-research',match:/\b(archives?|manuscripts?|typewriters?)\b/i},
 {category:'verification-and-fact-checking',match:/\b(citations?|fact[- ]check(ing)?|retractions?)\b/i},
 {category:'useful-open-source-public-resource-work',match:/\b(software|github|open source|source code|laptops?|chromebooks?)\b/i},
 {match:/\b(rivers?|watersheds?|streams?|irrigation|floods?|flooding)\b/i},
 {match:/\b(trains|train (station|ride|route|schedule)|railroads?|railways?|rail transit|amtrak)\b/i},
 {match:/\b(globes?|maps?|cartography|time zones?)\b/i},
 {match:/\b(data cent(er|re)s?|supercomputers?|green500|top500|server racks?)\b/i},
 {match:/\b(tornado(es|s)?|twisters?)\b/i},
];

type Sheet=keyof typeof questionArtSheets;
function tile(sheet:Sheet,index:number,hasArt=true){
 const {columns,rows}=questionArtSheets[sheet];
 return {sheet,position:(columns===1?0:index%columns*100/(columns-1))+'% '+Math.floor(index/columns)*100/(rows-1)+'%',
  sharePath:hasArt?'/brand/'+questionShareFile(sheet,index):null};
}
export function questionCover({title,category}:{title:string;category:string}){
 const claim=claims.findIndex(pattern=>pattern.test(title));
 if(claim>=0)return tile('claims',claim);
 const headline=headlines.findIndex(pattern=>pattern.test(title));
 if(headline>=0)return tile('headlines',headline);
 const investigation=investigations.findIndex(pattern=>pattern.test(title));
 if(investigation>=0)return tile('investigations',investigation);
 const subject=subjects.findIndex(pattern=>pattern.test(title));
 if(subject>=0)return tile('subjects',subject);
 const theme=themes.findIndex(item=>item.match.test(title));
 if(theme>=0)return tile('themes',theme);
 const key=legacyCategories[category]??category;
 const fallback=themes.findIndex(item=>item.category&&item.category===key);
 return fallback<0?tile('themes',15,false):tile('themes',fallback);
}

// Exact editorial cover for this relay. The moderation flow assigns its ID on publish.
type CoverRegistry=Record<string,{alt:string;sha256?:string;sourceSha256?:string;asset?:string}>;
/** Reviewed JPEG only; ID matching prevents edits or lifecycle changes switching the art. */
export function reviewedRelayArtwork(id:string){
 const registry:CoverRegistry=coverRegistry;
 if(!Object.hasOwn(registry,id))return undefined;
 const entry=registry[id],digest=entry.sha256??entry.sourceSha256;
 const path=entry.asset??(digest?'/brand/relay-covers/'+id+'.'+digest.slice(0,12)+'.jpg':undefined);
 return path?{path,...questionShareSize,alt:entry.alt}:undefined;
}
export function specificTaskArtwork(title:string,category:string,id?:string){
 const reviewed=id===undefined?undefined:reviewedRelayArtwork(id);
 if(reviewed)return reviewed;
 if(title!=='Could students with disabilities get to class in Cuba this fall?'||category!=='education')return undefined;
 return {path:'/brand/cuba-school-access.jpg',...questionShareSize,alt:'Illustration of a classroom doorway'};
}

/** Artwork follows the task, not its lifecycle or the URL used to view it. */
export function taskArtwork(title:string,category:string,id?:string){
 const specific=specificTaskArtwork(title,category,id);
 if(specific)return specific;
 const path=questionCover({title,category}).sharePath;
 return path?{path,...questionShareSize,alt:'Illustration for '+title}:undefined;
}
export const defaultTaskArtwork='/brand/share.png';

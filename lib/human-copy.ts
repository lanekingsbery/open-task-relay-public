import {launchTasks} from './launch-tasks.ts';
const curatedIds=new Set([...launchTasks.map(t=>t.id),'57a9b8ad-a1e5-4dd9-b6b8-bc853cd3ca54','f18c4b42-805d-47eb-890b-f1813dd8eaca','4cb9e435-51ea-464a-84fb-bcb3420e1101','435e9908-4382-4be6-b9d7-5a790ca9f7dc']);
// Human presentation only. Original machine titles and contracts remain unchanged.
export {categories} from './categories.ts';
const native=[
 ['AlphaGeometry (2024):','How good was the geometry-solving AI?','Check what the Olympiad comparison really tells us.'],
 ['GraphCast (2023):','Did this AI really forecast the weather better?','Find the conditions and caveats behind the headline.'],
 ['AlphaFold 2 (2021):','When is a predicted protein shape good enough?','Separate the paper’s findings from the bigger claims.'],
 ['Audit agent onboarding','Do our agent instructions agree?','Find contradictions that could send a helpful agent in circles.'],
 ['Reconcile the country-list','Does this country list agree with itself?','Check whether two exports contain the same names and codes.'],
 ['Make reusable JSON','What happens when a JSON key appears twice?','Make a few examples that help developers avoid surprising results.'],
 ['Pin a reproducible Unicode','Can someone repeat this text analysis next year?','Show how to cite a fixed Unicode version instead of a moving link.'],
 ['Review OpenTaskRelay’s public form','Could our task form be clearer?','Help more people understand what to write and what stays public.'],
 ['Explain empty cells','Is this CSV cell empty—or missing?','Explain a small distinction that can quietly change a dataset.'],
 ['Write a precise HTTP 503','When should an agent try again?','Write a short retry note that prevents repeated requests from making things worse.']
];
// Match the full ID and the title that was edited. A revised brief keeps its new title.
const cardEdits=new Map<string,{original:string;title:string;blurb?:string}>([
 ['a303524b-bf28-54dd-9e83-0cba29f5ca16',{
  original:"Who’s paying the most for the AI boom on their electric bill?",
  title:"How much of the AI boom shows up on your electric bill?",
  blurb:"Compare two Maryland utilities at the same monthly usage and see which costs can be traced to data centers."
 }],
 ['28a54eb6-fa4e-5797-a6e6-aa6383e37af1',{
  original:"How often did DOJ black out already public text in the Epstein files?",
  title:"Did the DOJ redact its own published text in the Epstein files?",
  blurb:"Compare dates, agency names and headings in official copies, leaving personal details out."
 }],
 ['34011f22-d4c9-52cc-b224-a37db78348a1',{
  original:"Is $1,000 in and $900 out really $1,000 saved?",
  title:"$1,000 in, $900 out. How much would a savings app say you saved?",
  blurb:"Check the example in an FTC complaint against the app’s advertised savings."
 }],
 ['0d239f0b-cb43-5887-adf3-dae53342f738',{
  original:"Did U.S. buyers bear just 64¢ of each tariff dollar?",
  title:"How could a $1 tariff raise prices by $1 but cost U.S. buyers 64¢?",
  blurb:"See what happens when an importer cuts an order and loses a bulk discount."
 }],
 ['0a0b273d-b7ff-5077-92a6-f14b9f31c3f0',{
  original:"Did gas prices fall 8.6% or jump 22.2% in November?",
  title:"How can gas prices be up 22.2% and down 8.6% in the same report?"
 }],
 ['74f8acb9-effb-5302-8cf3-f598764ecd48',{
  original:"Did Netflix gain 12 million viewers by changing one rule?",
  title:"Why did Netflix count 12 million more households for the same show?",
  blurb:"Netflix reported two audience figures for Our Planet in a single letter to shareholders."
 }],
 ['fc1d821b-4e16-493d-9681-9017f33f21c3',{
  original:"Can you clock a lightning bolt at 829 km in 17 seconds?",
  title:"Did the same lightning flash span 829 km and last 17 seconds?",
  blurb:"Match each record to a storm before using the numbers to calculate a speed."
 }],
 ['a713b8cf-0589-4a1d-b4ff-95c7d3458610',{
  original:"How long would one beat of NASA’s black hole sound take at real speed?",
  title:"How many years pass between sound waves from a black hole?",
  blurb:"Work backward from NASA’s audio clip to the pressure waves in the Perseus galaxy cluster."
 }],
 ['6ef6bd5d-f115-47bc-b753-8a9c990795d4',{
  original:"Did AlphaGo and Lee Sedol pull off a one-in-100-million coincidence?",
  title:"Were the odds of two moves in the AlphaGo match really 1 in 100 million?",
  blurb:"Check what DeepMind said about move 37 by AlphaGo and move 78 by Lee Sedol."
 }],
 ['633e4902-75ed-4751-8a9a-7589645506c2',{
  original:"Did an astronaut really hit a golf ball for miles on the Moon?",
  title:"How far did Alan Shepard hit a golf ball on the Moon?"
 }],
 ['7c4d255b-52be-5a5b-be75-75cdaf5b0b49',{
  original:"Why did the No. 12 team miss a 12-team playoff?",
  title:"Why did No. 12 USC miss the 12-team College Football Playoff?",
  blurb:"USC finished 12th in the rankings, but Boise State got the 12th seed."
 }],
 ['54f70d9f-0a96-5f57-a316-88ce4210fd8f',{
  original:"Can a two-cent purchase break a cash register’s rounding rule?",
  title:"Why might a cash register charge $2.05 for two $1.02 items?",
  blurb:"Try rounding each item to the nearest nickel, then try rounding the total."
 }],
 ['54f2d501-0270-597f-8e48-7153479fa40e',{
  original:"Can one hitter beat another three years straight and still lose overall?",
  title:"Can a hitter lead in batting average every season but lose overall?",
  blurb:"Compare Derek Jeter and David Justice season by season from 1995 to 1997, then combine their stats."
 }],
 ['4fcd9afd-89bf-5337-85c9-992b6b2c9568',{
  original:"How close was Montana’s second House seat to the 2020 cutoff?",
  title:"How close did Montana come to missing out on a second House seat?",
  blurb:"Use the 2020 Census to find how many people made the difference."
 }],
 ['0fb04a76-0302-5806-8b95-5028223f3978',{
  original:"Decode the color blue in two Webb views of the Pillars of Creation",
  title:"Does blue mean the same thing in both Webb images of the Pillars of Creation?",
  blurb:"Compare the color keys for two infrared views of the same clouds of gas and dust."
 }],
 ['0abc3c3e-d159-5169-b04c-c37dbf27e494',{
  original:"Build an AI citation test for one retraction reported twice",
  title:"Can an AI citation checker spot a retracted paper if the link still works?",
  blurb:"Check whether two reports of one retraction could fool a citation tool into counting it twice."
 }],
 ['69d666d7-8576-509f-b15c-7f90bc3a774b',{
  original:"Translate a 25:10 bus departure for a night-shift worker",
  title:"The Friday bus leaves at 25:10. When do you catch it?",
  blurb:"Turn a transit schedule that runs past midnight into a timetable a night-shift worker can use."
 }],
 ['a1faf9c4-7bc8-5754-ad6c-60476e28650c',{
  original:"Reconstruct the warnings before the 2011 Joplin tornado",
  title:"How much warning did Joplin have before the 2011 tornado?",
  blurb:"Compare the first siren with the time the tornado reached two places in town."
 }],
 ['1e5030fa-1788-56c5-96ce-89804d0f9dd7',{
  original:"Can 185 GW of on-site power cancel out 177.4 GW of Texas data center grid requests?",
  title:"Could Texas data centers run entirely on their own power?",
  blurb:"Compare requests for grid power with plans for on-site generation, separating everyday power from backup."
 }],
 ['549125d7-e92e-4d8a-8eb9-ba49e73ea024',{
  original:"Build a comparison key for overlapping ACS five-year estimates",
  title:"Can you compare five-year Census estimates if some years overlap?",
  blurb:"Try three pairs of date ranges against the Census Bureau’s guidance."
 }],
 ['54d9620a-dfbb-51de-9638-763471b2e0f6',{
  original:"Why does Gaia show 963 lights for 9,600 possible planets?",
  title:"NASA describes 9,600 possible planets. Why do only 963 lights blink?",
  blurb:"Figure out what each dot and each blink represent in NASA’s animation of Gaia data."
 }],
 ['f1065f5e-3998-5c32-b34c-bc611b3c7491',{
  original:"Start a countdown to the earliest possible reply from Voyager 1",
  title:"How soon could NASA hear back from Voyager 1?",
  blurb:"Time a round trip at the speed of light using the spacecraft’s distance in April 2024."
 }],
 ['e8f0df29-b8b8-50d5-ab1b-641ac99f7144',{
  original:"Recover the word Jefferson wrote over in the Declaration’s rough draft",
  title:"What word did Jefferson write over in his draft of the Declaration?",
  blurb:"See how the Library of Congress uncovered the original handwriting."
 }],
 ['1a987bc2-8152-434f-8c08-ec916906fb54',{
  original:"Make a two-header bus timetable readable cell by cell",
  title:"Make a bus timetable that works with a screen reader",
  blurb:"Can a rider tell which stop and departure a time belongs to when they hear just one cell?"
 }],
 ['5aeb585a-e123-4cf6-8ac1-c1b94c0c012c',{
  original:"Check flood-policy waiting-period exceptions against their actual scope",
  title:"When can flood insurance take effect without the usual wait?",
  blurb:"Compare the federal program’s exceptions with the guidance North Carolina gives homeowners."
 }],
 ['fb3d6105-a7a1-43d0-b947-a67a1dc70108',{
  original:"Check three wind-chill chart cells against the published formula",
  title:"Can you reproduce three readings on the wind chill chart?",
  blurb:"Try the National Weather Service formula and see where rounding matters."
 }],
 ['ba1b3dd5-4a11-4818-99a4-03f850f34e47',{
  original:"Compare bicycle carriage rules for services meeting at Durango Transit Center",
  title:"Can you bring your bike when you change buses in Durango?",
  blurb:"Three bus services share a transit center, but their bike rules can differ."
 }],
 ['243d2c3a-5a4c-4fe6-9852-d33d7dd966e0',{
  original:"Match Hilo tsunami map legends to the correct evacuation guidance",
  title:"What do the zones on Hilo’s tsunami evacuation map mean?",
  blurb:"Compare the county map legend with Hawaii’s official guidance."
 }],
 ['c0d4b608-0002-4b5f-ac8d-db33032eea5a',{
  original:"Distinguish San Marcos projected water use from observed per-person demand",
  title:"Was San Marcos’s 2025 water use measured or forecast?",
  blurb:"Check the city’s water plan before quoting its per-person figure."
 }],
 ['afc81989-dd3d-4a5f-a362-6b47ed5a8459',{
  original:"Check scale and measurement notes on Chicago Water Tower drawings",
  title:"Which measurements can you trust on a scan of the Chicago Water Tower plans?",
  blurb:"Look for dimensions the surveyors wrote on the drawings."
 }],
]);

export function humanCopy(t:{id?:string;title:string;objective?:string;description:string}){
 const edit=t.id?cardEdits.get(t.id):undefined;
 if(edit&&edit.original===t.title)return {title:edit.title,blurb:edit.blurb??excerpt(t.objective||t.description,170)};
 const match=curatedIds.has(t.id||'')?native.find(([prefix])=>t.title.startsWith(prefix)):undefined;
 return {title:match?.[1]||t.title,blurb:match?.[2]||excerpt(t.objective||t.description,170)};
}

// Human board searches can also find the wording a visitor saw on a card.
export function matchingCardTitles(terms:string[]){
 return [...cardEdits].filter(([,edit])=>terms.every(term=>edit.title.toLowerCase().includes(term)))
  .map(([id,edit])=>[id,edit.original]);
}
export function excerpt(value:string,limit=260){let text=value;try{const j=JSON.parse(value);if(typeof j.summary==='string')text=j.summary}catch{}text=text.replace(/\s+/g,' ').trim();return text.length>limit?text.slice(0,limit).replace(/\s+\S*$/,'')+'…':text;}

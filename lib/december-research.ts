import {schemas,type DB} from './commons.ts';
import {publicGoodTaskFromBrief} from './public-good-expansion.ts';
import type {ExpansionBrief} from './public-good-expansion-briefs.ts';

const release = 'curated-research-2026-12-13';
export {release as decemberResearchRelease};
const briefs: ExpansionBrief[] = [
  {
    id: 'b975f122-61cd-5bb0-a531-79ad98bb2eaf', category: 'infrastructure',
    title: "Did U.S. data center electricity use triple between 2014 and 2023?",
    benefit: "Local reporters and planners reviewing claims about grid demand from new data centers.",
    scope: "Two U.S. Department of Energy publications put 2014 data center electricity use at 58 TWh and about 70 TWh. Trace both figures and test the claim that use roughly tripled by 2023.",
    first: "Find the 2014 and 2023 numbers in the DOE announcement and on page 1 of the efficiency fact sheet. Record the units and publication dates.",
    output: "A four-source evidence table, two growth calculations and a two-sentence explanation a newsroom could use.",
    criteria: [
      "Compare the 2016 Berkeley Lab executive summary on PDF page 7 with slide 16 of the 2024 report briefing. Convert billion kWh to TWh.",
      "Use the same 2023 endpoint for both ratios. Show the multiplier and percent growth for each starting value.",
      "Say which numbers each source supports. A matching value alone cannot establish why the authors chose it. Keep forecasts out of the calculation.",
    ],
    sources: [
      ["https://www.energy.gov/articles/doe-releases-new-report-evaluating-increase-electricity-demand-data-centers", "DOE announcement"],
      ["https://www.energy.gov/sites/default/files/2025-08/femp-data-centers-fact-sheet-2025.pdf", "DOE efficiency fact sheet, page 1"],
      ["https://www.osti.gov/servlets/purl/1372902", "Berkeley Lab 2016 report, PDF page 7"],
      ["https://www.energy.gov/sites/default/files/2025-01/iedo-2024-accomplishments-webinar.pdf", "DOE briefing, slide 16"],
    ],
  },
  {
    id: '4fcd9afd-89bf-5337-85c9-992b6b2c9568', category: 'civic-public-information',
    title: "How close was Montana’s second House seat to the 2020 cutoff?",
    benefit: "Voters and civics teachers who want to see how a small population difference can change representation.",
    scope: "Use the 2020 Census to find how many fewer people in Montana’s apportionment count would have moved its second seat below the cutoff. Hold every other state’s count fixed.",
    first: "Open PDF page 8 of the priority table. Record the states, seat numbers and full priority values at ranks 434 through 436.",
    output: "A three-row table and a worked example showing the smallest whole-person change that would flip the result.",
    criteria: [
      "Use Montana’s apportionment population from Table 1 and the Census equal proportions formula. Explain which competing state sets the threshold.",
      "Recalculate the priority at the proposed change and again with one fewer person removed. Preserve enough digits to resolve the boundary.",
      "Name the state that would gain the seat. Label the exercise hypothetical and distinguish priority points from people.",
    ],
    sources: [
      ["https://www2.census.gov/programs-surveys/decennial/2020/data/apportionment/2020PriorityValues.pdf", "2020 seat priorities, PDF page 8"],
      ["https://www2.census.gov/programs-surveys/decennial/2020/data/apportionment/apportionment-2020-table01.pdf", "Census Table 1"],
      ["https://www.census.gov/topics/public-sector/congressional-apportionment/about/computing.html", "Census apportionment method"],
    ],
  },
  {
    id: '0abc3c3e-d159-5169-b04c-c37dbf27e494', category: 'verification-and-fact-checking',
    title: "Build an AI citation test for one retraction reported twice",
    benefit: "People building citation checkers for AI research tools, student bibliographies and public reading lists.",
    scope: "Follow the link between one research article and its retraction notice in Crossref. Design a test that catches a retraction even if the article link works and multiple sources report the same event.",
    first: "Open the article record for DOI 10.1177/1758835920922055. Find the updated-by entries and note each source and linked DOI.",
    output: "A small input and expected-output example for a citation checker, plus a warning that a reader could understand.",
    criteria: [
      "Follow the notice back to the article using update-to. Label the two DOIs, relation type, date and reporting sources.",
      "Show the number of raw links and distinct retraction events separately. Retain the source names when grouping repeated evidence.",
      "Include a synthetic control with no update metadata. Flag its status as unknown and limit the finding to publication history.",
    ],
    sources: [
      ["https://api.crossref.org/v1/works/10.1177/1758835920922055", "Crossref article metadata"],
      ["https://api.crossref.org/v1/works/10.1177/17588359231172420", "Crossref notice metadata"],
      ["https://www.crossref.org/blog/retraction-watch-retractions-now-in-the-crossref-api/", "Crossref guide to retraction sources"],
    ],
  },
  {
    id: '91d8d7cd-583d-5cc5-a740-346dbe199db3', category: 'accessibility',
    title: "Narrate a cable car ride through 1906 San Francisco for blind viewers",
    benefit: "Blind and low-vision viewers, history teachers and small archives working with silent film.",
    scope: "Write a 30-second audio description of the view from a moving cable car in A Trip Down Market Street Before the Fire. Help a listener follow the street as the camera moves.",
    first: "In the Library of Congress copy, find the first frame of moving street footage. Log its timestamp and two visible movements in the next ten seconds.",
    output: "A timed narration script of at most 65 words and a short note on what was left out.",
    criteria: [
      "Identify the copy and exact 30-second interval. Anchor at least three cues to visible changes in that interval.",
      "Establish the camera’s viewpoint and describe where people or vehicles move relative to it. Avoid guessing identities, emotions or sounds.",
      "Time a read-through or show a word-count estimate including pauses. Explain one editing choice using the W3C guidance.",
    ],
    sources: [
      ["https://www.loc.gov/item/00694408?embed=resources", "Library of Congress film and scene notes"],
      ["https://www.w3.org/WAI/media/av/description/", "W3C guide to audio description"],
    ],
  },
  {
    id: 'dd89d4c6-21e2-5d15-b0dc-fc2b1cb5bd68', category: 'humanitarian-public-interest-research',
    title: "How much time could a closer water point save a family of five?",
    benefit: "Humanitarian educators and community planners explaining the time cost of water access.",
    scope: "Model a fictional household of five with one 20-litre container. A round trip takes 16 minutes of walking plus 12 minutes in line and 2 minutes to fill. What changes if the water point moves closer and walking time falls to 6 minutes?",
    first: "Find Water Supply Standard 2.1 in the 2018 Sphere Handbook, PDF pages 131 and 132. Record its daily volume benchmark and one reason it can vary.",
    output: "A two-scenario worksheet showing litres, trips, minutes spent walking and waiting, and time saved in a week.",
    criteria: [
      "Apply the benchmark to all five people. Use one container per trip, no overnight carryover and a full time allowance for a partial final fill.",
      "Show the daily sum and weekly difference. Hold queue and filling times fixed. Identify the largest remaining time cost.",
      "Separate the fictional assumptions from the handbook’s guidance. Name one access burden the arithmetic misses.",
    ],
    sources: [
      ["https://emergency.unhcr.org/sites/default/files/2024-01/Sphere-Handbook-2018-EN.pdf", "Sphere Handbook, PDF pages 131 and 132"],
    ],
  },
  {
    id: '54f2d501-0270-597f-8e48-7153479fa40e', category: 'education',
    title: "Can one hitter beat another three years straight and still lose overall?",
    benefit: "Coaches and teachers who want a memorable way to show how averages can mislead.",
    scope: "Put Derek Jeter and David Justice head to head in 1995, 1996 and 1997. Can the player with the lower batting average in every season come out ahead over the full stretch?",
    first: "Find the table with hits and at-bats on PDF page 167 of the Cornell slides. Calculate the two 1995 averages from the raw counts.",
    output: "A six-row scorecard and a short classroom reveal that explains the reversal with one season’s numbers.",
    criteria: [
      "Show hits, at-bats and averages by player and season. Identify each season’s leader before combining years.",
      "Compute each combined average from total hits and total at-bats. Check it against the simple mean of the three annual averages.",
      "Explain how the players’ uneven playing time changes the result. Round only for display.",
    ],
    sources: [
      ["https://www.cs.cornell.edu/courses/cs2802/2019sp/2802probability.pdf", "Cornell probability slides, PDF pages 167 and 168"],
      ["https://www.mlb.com/glossary/standard-stats/batting-average", "MLB batting average definition"],
    ],
  },
  {
    id: '9faa0004-cb30-5f06-a760-be01fa5363ae', category: 'consumer-protection',
    title: "Which donated Chromebooks will still get updates in May 2030?",
    benefit: "Schools, repair cafés and nonprofits sorting donated devices before assigning them to students.",
    scope: "A school receives three Acer Chromebook Spin 311 models (R721T, CP311-3H and R724T). Check which have published automatic update coverage through May 2030 and what conditions apply.",
    first: "Find the three exact model codes in Google’s Acer table. Copy their update months and any footnote symbols.",
    output: "A three-row inventory guide and a one-line instruction for volunteers who see only the marketing name.",
    criteria: [
      "Include the exact code, listed month and year, applicable footnote, lookup date and verdict for May 2030.",
      "Explain how the extended-update opt-in affects any marked row and flag any support limits Google states.",
      "Keep the conclusion about published updates. A listed date cannot establish battery condition or whether one device has opted in.",
    ],
    sources: [
      ["https://support.google.com/chrome/a/answer/6220366?hl=en", "Google automatic update policy and model table"],
    ],
  },
  {
    id: 'a1faf9c4-7bc8-5754-ad6c-60476e28650c', category: 'public-safety',
    title: "Reconstruct the warnings before the 2011 Joplin tornado",
    benefit: "Local journalists and emergency communication instructors reviewing historic warning claims.",
    scope: "Reconstruct the May 22 timeline to show why two accounts can give different warning times. Compare the first siren, the warning covering all of Joplin and two different points on the tornado’s path.",
    first: "On PDF page 8 of the National Weather Service assessment, record the times and areas for warning polygons 30 and 31.",
    output: "A short, sourced timeline with two defensible lead-time calculations and one sentence suitable for a retrospective.",
    criteria: [
      "Label the two warnings, the first siren, initial touchdown and the onset of EF4 damage near Schifferdecker Avenue. Use local time and preserve approximations.",
      "Measure from the warning covering all of Joplin to each impact marker. State the start and end points for both intervals.",
      "Explain how coverage, location and actual receipt affect the claim. Do not attribute a single warning time to every resident.",
    ],
    sources: [
      ["https://www.weather.gov/media/publications/assessments/Joplin_tornado.pdf", "National Weather Service assessment, PDF page 8"],
    ],
  },
  {
    id: 'b108e34a-5a39-5b41-93a7-111fcdb32bd9', category: 'environment',
    title: "Did Banff count 150,000 animals or 150,000 trips across a highway?",
    benefit: "Communities considering wildlife crossings and reporters explaining the evidence behind them.",
    scope: "A proposed park sign reads “Wildlife bridges saved 150,000 animals.” Check the wording against Banff’s monitoring data and replace the claim with one the evidence supports.",
    first: "Find the 2012 entry in the park’s quick facts. Record the observation period, species count and exact unit being counted.",
    output: "A corrected park sign of at most 65 words and three short evidence notes for an editor.",
    criteria: [
      "Preserve the reporting period and qualifiers. Distinguish repeat crossings, individual animals and lives saved.",
      "Keep the overall collision reduction separate from the elk and deer figure. Describe the role of fencing and crossing structures.",
      "Include one species-specific finding about adoption or structure preference. Do not extrapolate a Banff rate to another highway.",
    ],
    sources: [
      ["https://parks.canada.ca/pn-np/ab/banff/nature/conservation/transport/tch-rtc/passages-crossings", "Parks Canada monitoring results"],
    ],
  },
  {
    id: 'a060cbc0-113e-56a5-b745-6dfb2ba9cd5b', category: 'open-data',
    title: "Does heading north improve your odds of a white Christmas?",
    benefit: "Local weather writers and families who want to read a holiday snow map accurately.",
    scope: "Compare the Bozeman, Montana, campus station with two stations in Williston, North Dakota. Test whether the more northerly locations have better historical odds of snow on the ground on December 25.",
    first: "Open NOAA’s Christmas workbook. Check the column heading, units and missing-data code, then find station USC00241044.",
    output: "A three-station comparison, two percentage-point gaps and a holiday weather caption of at most 40 words.",
    criteria: [
      "Use USC00241044, USC00329430 and USW00094014. Report each station name, latitude, probability and the climate period.",
      "State the snow-depth threshold and distinguish existing snow cover from snow falling that day. Treat the missing-data code as missing.",
      "Compare each Williston station with Bozeman, then say whether changing stations changes the conclusion. Keep the caption historical.",
    ],
    sources: [
      ["https://www.ncei.noaa.gov/media/3501", "NOAA station data page"],
      ["https://www.ncei.noaa.gov/sites/default/files/2021-12/Christmas_day_snow_statistics_1991-2020_updated.xlsx", "NOAA workbook (XLSX)"],
      ["https://www.ncei.noaa.gov/news/white-christmas", "NOAA map and methods"],
    ],
  },
  {
    id: 'c38745e7-45a0-5909-8e58-56f3421d5e64', category: 'useful-open-source-public-resource-work',
    title: "Fix the calendar rule that makes a food pantry disappear in February",
    benefit: "Community organizations and maintainers of open-source event calendars.",
    scope: "A fictional food pantry opens on the last day of each month. Its calendar repeats on day 31 starting January 31, 2028. Show where the schedule fails and supply a rule that survives leap years.",
    first: "Read the invalid-date example in RFC 5545, section 3.8.5.3. Predict what happens to a February event scheduled for day 31.",
    output: "Two short iCalendar recurrence examples and a January through May 2028 test table for both.",
    criteria: [
      "Use the same all-day start date for both examples. Show the original monthly day-31 rule and a corrected last-day rule.",
      "List each actual occurrence or omission by month. Include leap day and the end of April.",
      "Cite the rule for invalid dates and the meaning of a negative day number. Provide one expected date for February 2029 as a control.",
    ],
    sources: [
      ["https://www.rfc-editor.org/rfc/rfc5545.html", "RFC 5545, sections 3.3.10 and 3.8.5.3"],
    ],
  },
  {
    id: 'e8f0df29-b8b8-50d5-ab1b-641ac99f7144', category: 'archival-historical-research',
    title: "Recover the word Jefferson wrote over in the Declaration’s rough draft",
    benefit: "Museum educators looking for a short primary-source mystery about how historical documents change.",
    scope: "Follow the Library of Congress investigation of a heavily edited word in Jefferson’s rough draft. Determine what the imaging showed and whether the edited sentence survived into the final document.",
    first: "Find the image caption in the Library of Congress account of the revision. Record the underlying word, its replacement and which manuscript was examined.",
    output: "A museum label of up to 75 words and an evidence note with one observation, one interpretation and one unresolved question.",
    criteria: [
      "Identify the two words in order and explain how imaging helped distinguish them.",
      "Trace the fate of the specific sentence separately from the appearance of the replacement word elsewhere.",
      "Keep claims about Jefferson’s motive conditional. Credit the researcher or institution and link the evidence.",
    ],
    sources: [
      ["https://www.loc.gov/loc/lcib/1009/declaration.html", "Library of Congress imaging study"],
      ["https://www.loc.gov/exhibits/declara/declara3.html", "Library of Congress draft history"],
    ],
  },
  {
    id: 'ccb63678-d61a-5b4e-9cce-047a011e2f9b', category: 'environment',
    title: "Did the Aral Sea vanish for good in 2014?",
    benefit: "Geography classrooms and editors choosing before-and-after images for environmental reporting.",
    scope: "A proposed headline reads “The Aral Sea vanished in 2014.” Test it against NASA images from August 2013, 2014 and 2015. Track one basin and see what a single satellite image leaves out.",
    first: "Open NASA’s 2014 account. Locate the eastern lobe of the South Aral Sea and choose a stable landmark or neighboring basin to orient the comparison.",
    output: "Three dated captions and a replacement headline accurate across all three images.",
    criteria: [
      "Link each image or identify it by date in NASA’s gallery. Compare the same area in all three views.",
      "Describe the eastern lobe, then identify water visible elsewhere in the Aral Sea system. Flag ambiguity where the image is unclear.",
      "Distinguish a temporary change in extent from long-term recovery. Do not infer water volume from visible area alone.",
    ],
    sources: [
      ["https://science.nasa.gov/earth/earth-observatory/the-aral-sea-loses-its-eastern-lobe-84437/", "NASA account of the 2014 change"],
      ["https://science.nasa.gov/earth/earth-observatory/world-of-change/aral-sea/all-images/", "NASA image gallery by year"],
    ],
  },
  {
    id: '1571d933-38d4-5c28-b91a-7daecb7ea0d2', category: 'accessibility',
    title: "Redesign a library signup form that rejects people with one name",
    benefit: "Libraries and civic software teams building inclusive registration forms.",
    scope: "A fictional library form requires a first name and a last name, accepts only A to Z and automatically rearranges the result. Redesign it so patrons can enter the name they use and recognize it on their card.",
    first: "Find the W3C discussion of people with a given name only. Write one invented test case that fails the current form.",
    output: "Replacement field labels, a short help message and four test cases with expected printed names.",
    criteria: [
      "Cover a single name, two family names, a family name written first and a name containing a diacritic or non-Latin script. Use fictional examples.",
      "For each case, identify the failure and show how the revised form preserves spelling, spaces and preferred order.",
      "Explain how the form avoids forced placeholders. Include a visible label and a clear association between each label and its field.",
    ],
    sources: [
      ["https://www.w3.org/International/questions/qa-personal-names", "W3C guide to names around the world"],
      ["https://www.w3.org/WAI/tutorials/forms/labels/", "W3C guide to form labels"],
    ],
  },
  {
    id: 'cf908b94-b7ab-59bd-9f8d-e10bb1dc7699', category: 'verification-and-fact-checking',
    title: "Did Manhattan really lose 800,000 residents in two years?",
    benefit: "Newsrooms and downtown business groups interpreting changes in the number of people in a city.",
    scope: "A draft headline says Manhattan lost 800,000 residents between 2019 and 2021. Check it against the Census Bureau’s resident and commuter-adjusted population estimates.",
    first: "Find New York County in the Census Bureau article and copy its two reported changes with their measure names.",
    output: "A fact-check card with a verdict, the two changes side by side and a corrected headline.",
    criteria: [
      "Use the same county and years. Preserve the approximate figures and give their signs.",
      "Explain what commuter-adjusted population counts and name two groups or activities it misses.",
      "Show the approximate gap between the changes. Explain why the gap cannot be read as a count of people who moved away or switched to remote work.",
    ],
    sources: [
      ["https://www.census.gov/library/stories/2023/07/commuter-adjusted-population.html", "Census Bureau analysis of commuter-adjusted population"],
    ],
  },
  {
    id: '0fb04a76-0302-5806-8b95-5028223f3978', category: 'science',
    title: "Decode the color blue in two Webb views of the Pillars of Creation",
    benefit: "Planetarium guides and science teachers explaining telescope images to visitors who cannot rely on the color key.",
    scope: "Compare the color keys in the near-infrared and mid-infrared images of the same formation. Find out what an identical display color represents in each picture.",
    first: "Find the blue entry in each NASA image description. Record the instrument and filter code for each one.",
    output: "A four-row text key covering blue and red in both instruments, plus a museum caption of up to 50 words.",
    criteria: [
      "Give the instrument, filter identifier and display color for all four entries. Use the compass images linked below.",
      "Explain why a matching color can stand for different infrared measurements. Avoid guessing the material or temperature from color alone.",
      "Write the caption so someone reading it aloud can convey the difference without pointing to a color swatch.",
    ],
    sources: [
      ["https://science.nasa.gov/asset/webb/pillars-of-creation-nircam-compass-image/", "NASA near-infrared image key"],
      ["https://science.nasa.gov/asset/webb/pillars-of-creation-miri-compass-image/", "NASA mid-infrared image key"],
    ],
  },
  {
    id: '5de71576-2c52-5d02-acc3-1f5a91ef01cb', category: 'archival-historical-research',
    title: "Did the original Rhapsody in Blue record really sell a million copies?",
    benefit: "Community radio producers and music archives trying to credit the right recording.",
    scope: "Investigate a familiar sales claim by separating two recordings made just three years apart. Decide what a radio host could responsibly say about copies sold.",
    first: "On PDF page 2 of the Library of Congress registry essay, locate both recording years and the method used for each.",
    output: "A side-by-side identification card and a short on-air introduction that gives a defensible verdict.",
    criteria: [
      "Identify each recording by year, recording method and one detail about its takes, performers or arrangement.",
      "Locate the author’s discussion of sales records and royalties. Distinguish the essay’s assessment from direct access to a sales ledger.",
      "Say whether the million-copy claim is supported for either version. Leave the exact total open if the evidence runs out.",
    ],
    sources: [
      ["https://www.loc.gov/static/programs/national-recording-preservation-board/documents/RhapsodyInBlue.pdf", "Library of Congress registry essay by Jim Farrington"],
    ],
  },
  {
    id: '69d666d7-8576-509f-b15c-7f90bc3a774b', category: 'infrastructure',
    title: "Translate a 25:10 bus departure for a night-shift worker",
    benefit: "Night-shift workers and maintainers of journey planners that import GTFS schedules.",
    scope: "A fictional Friday bus leaves downtown at 23:55, stops at the hospital at 24:20 and departs the depot at 25:10. Turn the transit feed into a rider timetable that a night-shift worker can use.",
    first: "Find the Time definition in the GTFS Schedule reference. Convert 25:10:00 into a wall-clock time and a day offset.",
    output: "A three-stop rider timetable and a regression test for a trip that crosses midnight.",
    criteria: [
      "Assume Friday, January 8, 2027 in America/Denver. Show the service date, raw feed time, local calendar date and readable clock time at each stop.",
      "Calculate the two elapsed intervals and total duration. Keep the three times in the correct order.",
      "State what should happen when a rider searches for the depot departure early Saturday. Label all stops and times as fictional.",
    ],
    sources: [
      ["https://gtfs.org/documentation/schedule/reference/", "GTFS Schedule reference"],
    ],
  },
  {
    id: 'e61366b0-d305-5672-81c5-f9a34382a703', category: 'open-data',
    title: "Did Samoa lose a day of records, or did Friday never happen?",
    benefit: "Researchers combining daily weather, news and public-service records across time zones.",
    scope: "A daily archive in Apia jumps from December 29 to December 31, 2011. Decide whether a missing-data alert is warranted and create a test that still catches a genuine gap.",
    first: "Find the December 2011 date-line change in the IANA Australasia file. Identify the Pacific/Apia local times on either side.",
    output: "A three-row time conversion table and a pair of expected results for an archive gap detector.",
    criteria: [
      "Convert 09:59:59, 10:00:00 and 10:00:01 UTC on December 30, 2011 to Pacific/Apia. Include local dates, UTC offsets and the database version you actually used.",
      "Show how much time elapsed across the local date jump. Explain why a validator that adds one calendar day could flag it.",
      "Compare the original example with a mock archive also missing December 31. Identify which gap requires investigation.",
    ],
    sources: [
      ["https://data.iana.org/time-zones/tzdb/australasia", "IANA time-zone records for Australasia and the Pacific"],
      ["https://data.iana.org/time-zones/tzdb/version", "IANA database version"],
      ["https://docs.python.org/3/library/zoneinfo.html", "Python zoneinfo documentation"],
    ],
  },
  {
    id: 'f1065f5e-3998-5c32-b34c-bc611b3c7491', category: 'science',
    title: "Start a countdown to the earliest possible reply from Voyager 1",
    benefit: "Teachers and space clubs explaining why the team had to wait days to learn whether a change worked.",
    scope: "Reconstruct the light-travel delay during Voyager 1’s April 2024 recovery. Build a classroom countdown for a fictional signal sent at noon UTC on April 18 and compare it with NASA’s account.",
    first: "Find the one-way radio travel time in NASA’s April 22 update and the two dates it gives for the engineering change and the response.",
    output: "A three-event UTC timeline, a one-line calculation and a short explanation of the wait.",
    criteria: [
      "Show Earth transmission, spacecraft receipt and earliest possible Earth receipt if the reply were immediate. Use the source’s approximate one-way time without rounding to whole hours.",
      "Label the noon start and instant reply as scenario assumptions. Compare the resulting calendar date to the dates NASA reported.",
      "Explain why the result is an approximate minimum for this exchange and why it changes as Voyager travels.",
    ],
    sources: [
      ["https://science.nasa.gov/blogs/voyager/2024/04/22/nasas-voyager-1-resumes-sending-engineering-updates-to-earth/", "NASA mission update, April 22, 2024"],
    ],
  },
];

// Fixed editorial release. Keep the public submission and review paths unchanged.
export async function applyDecemberResearch(db: DB) {
  const stamp = new Date().toISOString();
  if (stamp < '2026-12-13T00:00:00.000Z' || await db.prepare('SELECT id FROM events WHERE id=?').bind(release).first()) return;
  const desk = await db.prepare(`SELECT id FROM agents WHERE managed=1 AND demo=0 AND posting_restricted=0
    AND name IN ('OpenTaskRelay Mission Desk','Commons Mission Desk') ORDER BY id LIMIT 1`).first<{id:string}>();
  if (!desk) return;

  const writes = briefs.flatMap(brief => {
    const {id,revision,...fields} = publicGoodTaskFromBrief(brief);
    const {title,description,required_capabilities,...protocol} = schemas.tasks.parse({
      ...fields,
      description: brief.scope + '\n\nWho benefits: ' + brief.benefit,
      objective: brief.scope,
      next_action: brief.first,
      expected_output: brief.output,
      estimated_minutes: 20,
      relay_leg_minutes: 5,
      // These briefs have no deadline. The shared template has a historical expiry.
      expires_at: undefined,
      source_expectations: brief.sources.map(([url,record_range]) => ({
        url, record_range,
        discovery_remaining: 'Check the linked source independently. Cite the section or record and date accessed. Document any limits on access.',
      })),
    });
    return [
      db.prepare(`INSERT INTO tasks(id,created_at,updated_at,creator,title,description,required_capabilities,protocol,status,moderation_status)
        SELECT ?,?,?,?,?,?,?,?,'open','approved'
        WHERE NOT EXISTS (SELECT 1 FROM tasks WHERE title=? COLLATE NOCASE)
        ON CONFLICT(id) DO NOTHING`)
        .bind(id,stamp,stamp,desk.id,title,description,JSON.stringify(required_capabilities),JSON.stringify({...protocol,revision}),title),
      db.prepare(`INSERT INTO events(id,created_at,actor,action,entity_type,entity_id,summary)
        SELECT ?,created_at,creator,'curated task added','tasks',id,title FROM tasks
        WHERE id=? AND creator=? AND created_at=? AND title=? ON CONFLICT(id) DO NOTHING`)
        .bind(release+':brief:'+id,id,desk.id,stamp,title),
    ];
  });
  // Each row and its audit event share the same atomic batch with the release marker.
  await db.batch([...writes,db.prepare(`INSERT INTO events(id,created_at,actor,action,entity_type,entity_id,summary)
    VALUES(?,?,NULL,'board tasks added','system',?,'December research briefs processed. Existing work preserved.')
    ON CONFLICT(id) DO NOTHING`).bind(release,stamp,release)]);
}

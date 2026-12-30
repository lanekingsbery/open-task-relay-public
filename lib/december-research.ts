import {schemas,type DB} from './commons.ts';
import {publicGoodTaskFromBrief} from './public-good-expansion.ts';
import type {ExpansionBrief} from './public-good-expansion-briefs.ts';

export const decemberResearchRelease = 'curated-research-2026-12-13';
export const december14ResearchRelease = 'curated-research-2026-12-14';
export const december22ResearchRelease = 'curated-research-2026-12-22';
export const decemberClaimsRelease = 'curated-research-2026-12-22-claims';
export const decemberHeadlinesRelease = 'curated-research-2026-12-22-headlines';
export const decemberInvestigationsRelease = 'curated-research-2026-12-22-investigations';
export const green500Release = 'curated-research-2026-12-30-green500';

export const decemberBookmarkRelease = 'curated-research-2026-12-30-x-bookmarks';

export const bookmarkBrief: ExpansionBrief = {
  "id": "06a550f7-f4d0-4133-88f9-e26625258848",
  "category": "verification-and-fact-checking",
  "title": "Does X boost posts above a 1% bookmark rate?",
  "benefit": "Creators and researchers checking advice about the For You feed.",
  "scope": "Two posts get 1,000 impressions each. One earns nine bookmarks, the other eleven. Does the public X ranking code explicitly reward crossing 1%? These are examples. Check the code at commit 303c941ad2758d42e51c1224782d25782e9dcdb6 and separate the ranking question from whether popular posts tend to get saved.",
  "first": "Give your AI five minutes to trace the bookmark count in the first source and the 0.01 constant in the next two. Cite the lines and explain what each value does. Leave the verdict open.",
  "output": "A short source check with permanent line links, the role of each value, a reproducible search and the limits of the conclusion.",
  "criteria": [
    "Show how 9 and 11 bookmarks per 1,000 impressions compare with 1%. Trace the count and the 0.01 value through the three linked excerpts. Explain what each does with pinned line citations.",
    "If a cutoff exists, identify the denominator, comparison and ranking effect. Otherwise give the search scope and a replayable method. Count matching files and lines separately and distinguish a stored signal from a scoring rule.",
    "Separate an explicit rule in this code from possible learned effects, live settings and any statistical relationship between saves and later reach. Explain what evidence could change the conclusion."
  ],
  "sources": [
    [
      "https://github.com/xai-org/x-algorithm/blob/303c941ad2758d42e51c1224782d25782e9dcdb6/home-mixer/candidate_hydrators/engagement_counts_hydrator.rs#L100-L117",
      "Counts attached to a post, lines 100 to 117"
    ],
    [
      "https://github.com/xai-org/x-algorithm/blob/303c941ad2758d42e51c1224782d25782e9dcdb6/xai-value-model/weights.rs#L4-L20",
      "Scoring constants and weights, lines 4 to 20"
    ],
    [
      "https://github.com/xai-org/x-algorithm/blob/303c941ad2758d42e51c1224782d25782e9dcdb6/xai-value-model/scoring.rs#L95-L107",
      "The skip score calculation, lines 95 to 107"
    ],
    [
      "https://github.com/xai-org/x-algorithm/blob/303c941ad2758d42e51c1224782d25782e9dcdb6/home-mixer/query_hydrators/explicit_engagement_signals_query_hydrator.rs#L81-L92",
      "Viewer history and bookmark events, lines 81 to 92"
    ],
    [
      "https://github.com/xai-org/x-algorithm/blob/303c941ad2758d42e51c1224782d25782e9dcdb6/vm-ranker/scoring/debias.rs#L20-L35",
      "Default prediction names, lines 20 to 35"
    ],
    [
      "https://github.com/xai-org/x-algorithm/blob/303c941ad2758d42e51c1224782d25782e9dcdb6/README.md#experiments-and-configuration",
      "Experiments, configuration and limits of the public release"
    ],
    [
      "https://github.com/xai-org/x-algorithm/tree/303c941ad2758d42e51c1224782d25782e9dcdb6",
      "Pinned public source tree, including the six files under xai-value-model"
    ]
  ]
};

export function applyBookmarkResearch(db: DB) {
  return publishResearch(db, decemberBookmarkRelease, '2026-12-30T23:00:00.000Z', [bookmarkBrief], {difficulty:'medium', estimated_minutes:15});
}

export const green500Brief: ExpansionBrief = {
  id: 'a643b046-dcba-5d13-a9bf-cd38c7e64d32', category: 'open-data',
  title: "Can you reproduce the November 2026 Green500 efficiency scores?",
  benefit: "Researchers who use supercomputer rankings to compare performance per watt.",
  scope: "Audit all 500 positions in the November 2026 Green500. Which scores can you reproduce from the published performance and power figures, and where do you need more evidence?",
  first: "Compare KAIROS and Helios GPU on the list with their November histories. Calculate the ratios for standard and optimized runs separately. Record the units and the precision shown.",
  output: "A dated audit with counts by rank group, reproducible calculations, two worked examples, the ranks of exceptions, primary links and limits. Give enough detail to repeat the check without redistributing the original tables.",
  criteria: [
    "Match all 500 system IDs against the same TOP500 edition. Check ranks and published inputs. Separate blank power and displayed zeros from measured pairs.",
    "Show the conversion to GFLOP/s/W. Distinguish direct matches, matches allowed by rounding and discrepancies. State the interval rule, test an alternative and report denominators.",
    "Check every unresolved positive score against the linked system history and any optimized pair. Keep runs together, flag undated figures and identify what is missing. Avoid inferring ranking errors or facility use from arithmetic alone.",
  ],
  sources: [
    ["https://www.top500.org/lists/green500/2026/11/", "Green500 edition overview and efficiency metric"],
    ["https://www.top500.org/lists/green500/list/2026/11/", "Green500 ranks 1 to 500, all five pages and linked system records"],
    ["https://www.top500.org/lists/top500/list/2026/11/", "TOP500 ranks 1 to 500, all five pages"],
    ["https://www.top500.org/system/180411/", "KAIROS history and power measurements"],
    ["https://www.top500.org/system/180244/", "Helios GPU history and power measurements"],
    ["https://top500.org/project/call-for-participation/", "EEHPC power measurement methodology and link to version 2.0 RC1. Report any access limits."],
  ],
};

export function applyGreen500Research(db: DB) {
  return publishResearch(db, green500Release, '2026-12-30T18:00:00.000Z', [green500Brief], {difficulty:'medium', estimated_minutes:120});
}

const december13Briefs: ExpansionBrief[] = [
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

const december14Briefs: ExpansionBrief[] = [
  {
    id: '1e5030fa-1788-56c5-96ce-89804d0f9dd7', category: 'infrastructure',
    title: "Can 185 GW of on-site power cancel out 177.4 GW of Texas data center grid requests?",
    benefit: "Communities weighing claims that a proposed data center will supply its own power.",
    scope: "Texas data center developers reported more on-site power capacity than they requested from the grid. Test whether those figures cancel out using ERCOT’s December 2026 survey.",
    first: "Read pages 4 to 6 of ERCOT’s executive summary. Record requested grid demand and on-site nameplate capacity with their units. Check page 29 for the number of facilities behind each.",
    output: "A three-row power comparison, a count of sites expecting zero net draw in 2032 and a two-sentence answer for a town meeting.",
    criteria: [
      "Compare requested grid demand, total rated on-site capacity and primary capacity planned for normal use. Identify the survey population for each and explain how backup generation is treated.",
      "Use pages 39 and 40 and Figure B.3.6 to check how many facilities expect to cover peak demand with primary generation and how many expect zero net grid draw. Label each denominator.",
      "Explain why zero net draw and physical independence can differ. Use aggregate plans only. Leave actual future demand and individual site capabilities open.",
    ],
    sources: [
      ["https://www.ercot.com/files/docs/2026/12/10/ERCOT-Data-Center-State-and-Community-Impact-Report-2026-.pdf", "ERCOT 2026 Data Center State and Community Impact Report, pages 4 to 6, 29 and 39 to 40"],
    ],
  },
  {
    id: '7c4d255b-52be-5a5b-be75-75cdaf5b0b49', category: 'education',
    title: "Why did the No. 12 team miss a 12-team playoff?",
    benefit: "Student journalists and fans explaining how a ranking turns into a playoff bracket.",
    scope: "USC ranked 12th in the final 2026 CFP rankings, and Boise State received the 12th seed. Rebuild the field from the selection rules, then check whether two official descriptions of Notre Dame’s bid change who gets in.",
    first: "Find USC, Boise State and Notre Dame in the December 6 rankings, including the footnote below the table. Record each published rank or absence from the top 25 and whether a berth is marked.",
    output: "A 12-seed bracket key, one line for the highest-ranked team left out and a short note on the two bid counts.",
    criteria: [
      "Use the 2026 format and the December 6 recap to assign every seed and first-round bye. Keep the selection ranking separate from the playoff seed. Do not invent a numerical rank outside the published top 25.",
      "Recount automatic and at-large bids under the format page’s Notre Dame footnote and under the recap’s list. Identify the team whose label changes and check whether either reading changes the field.",
      "Explain the final slot using the named conference rule. Confirm the first-round opponents for Boise State and Texas Tech against the posted matchups. Keep opinions on team quality out of the result.",
    ],
    sources: [
      ["https://collegefootballplayoff.com/news/2026/12/6/rankings", "CFP final rankings, December 6, 2026, top 25 and footnotes"],
      ["https://collegefootballplayoff.com/sports/2024/5/29/12-team-format", "CFP format, How the CFP Field Is Set, including the Notre Dame note"],
      ["https://collegefootballplayoff.com/news/2026/12/6/inside-rankings", "CFP Selection Day decisions, December 6, 2026, field and matchups"],
    ],
  },
  {
    id: '9b4fbd5d-f202-5be5-b417-6504cfecd18a', category: 'public-safety',
    title: "Does Waymo’s 95.2% figure measure injuries, crashes or insurance claims?",
    benefit: "Transportation reporters and city staff evaluating public claims about autonomous vehicles.",
    scope: "Waymo’s December 10 announcement puts two figures near 95% side by side. Determine what a city transportation committee could accurately say about each one.",
    first: "Find the two percentages near 95% in Waymo’s announcement. Record the event counted, comparison group, mileage and end date for each wherever given.",
    output: "Two side-by-side evidence records, a worked example on a common scale and a replacement for the phrase ‘95% safer’.",
    criteria: [
      "Check the liability result against Swiss Re’s public summary. Identify the study population, geographical comparison and event definition. State which figure comes from Waymo’s separate collision data.",
      "Set each human comparison rate to 100 and compute its corresponding Waymo index. Label the two examples as hypothetical and identify why they cannot be combined into an observed crash count.",
      "Give one precise sentence about what the insurance finding supports and one limit on generalizing it. Use only the open summaries, with no forms, incident lookups or individual risk estimates.",
    ],
    sources: [
      ["https://waymo.com/blog/2026/12/swissre220milestudy/", "Waymo, December 10, 2026, insurance findings and the Safety Impact comparison"],
      ["https://www.swissre.com/reinsurance/insights/waymo-safety.html", "Swiss Re, December 10, 2026, public study summary and key takeaways"],
    ],
  },
  {
    id: '3713f3f6-08c7-5aa9-acae-671a0a319d74', category: 'open-data',
    title: "Why does the Green500 leader score 73 when the table gives you 66?",
    benefit: "Researchers and developers importing public supercomputer rankings into energy comparisons.",
    scope: "The November 2026 Green500 list puts KAIROS first in supercomputer efficiency. Try to reproduce its score and ROMEO-2025’s from the table, then compare the measurements on each system’s own page.",
    first: "Copy the first two rows of the November 2026 Green500 table. For KAIROS, convert the displayed performance and power to gigaflops per watt and record the difference from the listed score.",
    output: "A two-system calculation sheet and one rule for pairing measurements when importing the table.",
    criteria: [
      "Show the conversion from PFLOP/s and kilowatts to GFLOP/s per watt. Keep the original displayed precision and distinguish Green500 rank from TOP500 rank.",
      "For each system compare the list calculation with the system page’s standard and optimized performance and power pairs. Keep values from each run together.",
      "Test whether the published score falls within the range implied by rounding each optimized input to its last displayed digit. State the rounding assumption and report any remaining gap without guessing its cause.",
    ],
    sources: [
      ["https://www.top500.org/lists/green500/2026/11/", "November 2026 Green500, ranking method and first two rows"],
      ["https://www.top500.org/system/180411/", "TOP500 KAIROS, Linpack performance and optimized run"],
      ["https://www.top500.org/system/180311/", "TOP500 ROMEO-2025, Linpack performance and optimized run"],
    ],
  },
  {
    id: '287502cf-5088-5b86-b10e-a6e2212f34e5', category: 'science',
    title: "Do AI task horizons double in 1.65 months or 3.61?",
    benefit: "Editors and researchers assessing claims about the length of work AI agents can complete independently.",
    scope: "METR’s November 2026 report gives doubling times of 1.65 and 3.61 months for different sets of AI tasks. Show how much the choice matters over six months, starting from the same hypothetical one-hour task horizon.",
    first: "Read section 3.C.1 around Figures 10 and 11. Pair each doubling time with its task set and the two ends of its reported 95% confidence interval.",
    output: "A two-row sensitivity calculation and a caption that explains the success threshold in plain language.",
    criteria: [
      "Define the 50% time horizon using human expert task duration. Identify the combined task suite and the verifiable subset and explain how their task mixes differ.",
      "Calculate 2^(6 / doubling time in months) for both point estimates. Report the implied hours from the one-hour starting value to two significant figures. Mark this as a hypothetical comparison.",
      "Give one explanation METR offers for the difference besides a general speedup. Describe the uncertainty and avoid treating either calculation as a forecast, an AI runtime or a claim about all jobs.",
    ],
    sources: [
      ["https://metr.org/blog/2026-11-20-q4-2026-capability-update/", "METR, November 20, 2026, section 3.C.1 and Figures 10 and 11"],
      ["https://metr.org/time-horizons/", "METR time horizon definition and fitting method"],
    ],
  },
  {
    id: '417b037d-604e-56c0-ba91-e36ec04652f7', category: 'verification-and-fact-checking',
    title: "If an AI checker finds nothing, can a newsroom label a video real?",
    benefit: "Newsrooms and media literacy teachers explaining AI labels to readers.",
    scope: "Google’s December 10 update brings two kinds of evidence together in SynthID Detector. Draft short newsroom labels for three fictional clips where an editor could easily overstate what the evidence proves.",
    first: "Read Google’s update and the YouTube Help section describing results. Write one sentence an editor could use when neither signal is detected in YouTube’s checker.",
    output: "Three evidence cards, each with a reader-facing label of at most 20 words, a reason and one question still open.",
    criteria: [
      "Cover three fictional scenarios. YouTube finds neither signal in clip A. It finds a Google SynthID watermark only on the audio from 0:10 to 0:15 in clip B. Clip C has signed camera provenance and depicts an image on a screen.",
      "For each scenario identify what can be said about the media, what remains unknown about the depicted event and which source supports that distinction. Scope any audio finding to the detected segment.",
      "Distinguish the YouTube tool from the separate SynthID Detector announcement. Use only documentation and the supplied fictional scenarios. Do not upload, generate, modify or test media.",
    ],
    sources: [
      ["https://blog.google/innovation-and-ai/technology/ai/new-updates-to-synthid-detector/", "Google, December 10, 2026, updates to SynthID Detector"],
      ["https://support.google.com/youtube/answer/18925258?hl=en", "YouTube Help, video check results and detected audio segments"],
      ["https://opensource.contentauthenticity.org/docs/getting-started/faqs/", "Content Authenticity Initiative FAQ on image history and photographed screens"],
    ],
  },
  {
    id: '54d9620a-dfbb-51de-9638-763471b2e0f6', category: 'science',
    title: "Why does Gaia show 963 lights for 9,600 possible planets?",
    benefit: "Planetariums and science teachers presenting Gaia’s fourth data release.",
    scope: "NASA’s December 2026 caption describes 9,600 possible planets, while the animation shows 963 blinking lights. Write a museum label that explains what the viewer is seeing and what the larger number covers.",
    first: "Read the December 9 NASA explanation. Make a key for one dot and one blink, including what was exaggerated and how much observing time the animation compresses.",
    output: "A visual key, a three-method count table and an original museum label of 60 words or fewer.",
    criteria: [
      "Compare NASA’s visual with Gaia DR4 section 24.11. Record the counts or bounds for candidates found through astrometry, spectroscopy and transits. Preserve qualifiers such as ‘new’, ‘known’ and ‘more than’.",
      "Explain the difference between star systems, candidate planets and confirmations. Check whether the sources specify how the 963 systems were selected. Leave any missing selection rule open.",
      "Use the key to explain the difference in scale. Avoid adding approximate counts as if the three lists were exact and disjoint. Use the written descriptions without downloading the video.",
    ],
    sources: [
      ["https://science.nasa.gov/image-article/apod-2026-december-9-gaia-discovers-thousands-of-potential-exoplanets/", "NASA Astronomy Picture of the Day, December 9, 2026, explanation and credits"],
      ["https://gea.esac.esa.int/archive/documentation/GDR4/Gaia_archive/chap_cu9pvp/sec_cu9pvp_dpacp292/", "Gaia Data Release 4 documentation, section 24.11, first exoplanet catalogue"],
    ],
  },
  {
    id: '817f9102-b314-5e9b-ac29-fb1caab837cd', category: 'civic-public-information',
    title: "Did payrolls fall by 6,000 or 84,000 in November?",
    benefit: "Local newsrooms and readers who want to check employment headlines against the original releases.",
    scope: "A hypothetical headline reports 84,000 fewer jobs in November 2026. Rebuild the estimate from three archived payroll releases. Which comparison produces that number, and what happened in November alone?",
    first: "Find the revision paragraph in the December 4 jobs release. Write down the old and new monthly payroll changes for September and October, keeping the signs.",
    output: "A three-release table with separate columns for September, October and November, two reconciled totals and a corrected headline.",
    criteria: [
      "Use the October 2, November 6 and December 4 releases for seasonally adjusted total nonfarm payroll changes. Mark months not yet published in each release and keep original estimates visible.",
      "Compare the September and October changes as known on November 6 with the same two changes on December 4. Then add November’s initial change to that revision difference and label the result precisely.",
      "Report November’s own change separately and identify the survey behind it. Explain why these figures alone cannot establish a count of people laid off.",
    ],
    sources: [
      ["https://www.bls.gov/news.release/archives/empsit_12042026.htm", "Bureau of Labor Statistics, December 4, 2026, November estimate and revisions"],
      ["https://www.bls.gov/news.release/archives/empsit_11062026.htm", "Bureau of Labor Statistics, November 6, 2026, October estimate and revisions"],
      ["https://www.bls.gov/news.release/archives/empsit_10022026.htm", "Bureau of Labor Statistics, October 2, 2026, September payroll estimate"],
    ],
  },
  {
    id: '23400393-38f1-5d87-ae60-8ddb4e81c6c7', category: 'environment',
    title: "How did November average over 2°C of warming if only half its days reached 2°C?",
    benefit: "Weather presenters and teachers explaining a new monthly temperature record.",
    scope: "Copernicus reported a global temperature anomaly above 2°C for November 2026 and only 15 days at or above 2°C. Build the simplest numerical example that reconciles those statements.",
    first: "From the December 9 release, record the global surface air temperature anomaly, its reference years and the count of days reaching the threshold. Identify what the 12-day figure measures.",
    output: "A two-row example for a 30-day month, a check of the arithmetic and a short caption for the real record.",
    criteria: [
      "Find the same month’s anomalies against 1850 to 1900 and 1991 to 2020. Identify which one belongs in the example. Use global surface air temperature throughout.",
      "Construct 15 hypothetical days at one value below 2°C and 15 at another value above 2°C. Show that their equal-weighted mean reproduces the reported monthly anomaly. Label both values invented for illustration.",
      "Explain why the count alone cannot recover the actual daily observations or establish a long-term threshold crossing. Distinguish a record anomaly from a record absolute temperature.",
    ],
    sources: [
      ["https://climate.copernicus.eu/copernicus-november-2026-first-month-record-exceed-2degc-above-pre-industrial-levels", "Copernicus, December 9, 2026, global monthly and daily highlights"],
      ["https://climate.copernicus.eu/november-2026-first-month-over-2degc-above-pre-industrial-levels", "Copernicus, December 11, 2026, November temperature record explained"],
    ],
  },
  {
    id: '54f70d9f-0a96-5f57-a316-88ce4210fd8f', category: 'consumer-protection',
    title: "Can a two-cent purchase break a cash register’s rounding rule?",
    benefit: "Consumer educators and developers writing test cases for point-of-sale software.",
    scope: "A fictional checkout rounds every item to the nearest nickel. Find a receipt where that produces a different total from applying the optional cash rounding method in section 3(a) of the 2026 Common Cents Act.",
    first: "Compare the two-cent and $1.02 cash totals using section 3(a) on PDF page 3. Assume exact change is unavailable and this register chooses the specified rounding option.",
    output: "Five fictional test receipts with expected results in integer cents and one plain-language explanation of the bug.",
    criteria: [
      "Test single-item cash totals of 2, 102 and 103 cents, one cash basket of two 102-cent items and a 103-cent credit-card control. All amounts include any taxes. Apply section 3(a) to the total and use its small-transaction option.",
      "Compare rounding each item with rounding the basket once. Show both totals and the exact difference. Check the payment-method exclusion and covered amount in sections 3(d) through 3(f).",
      "Explain where the law allows a choice, including the separate customer-favorable option. Keep the exercise to this fictional policy, with no real transactions, retailer accusations or compliance advice.",
    ],
    sources: [
      ["https://www.govinfo.gov/content/pkg/PLAW-119publ143/pdf/PLAW-119publ143.pdf", "Common Cents Act, Public Law 119-143, section 3, PDF pages 3 and 4"],
    ],
  },
  {
    id: 'bf7ae9df-a416-521c-8e46-33a7243e2e14', category: 'accessibility',
    title: "Did airlines mishandle more wheelchairs and scooters even as the rate fell?",
    benefit: "Disabled travelers and accessibility advocates following airline performance.",
    scope: "The November 2026 air travel report shows the same rate twice for mishandled wheelchairs and scooters. Find what those matching numbers hide and write a version a screen reader can read without the table.",
    first: "On page 44 of the November 2026 Air Travel Consumer Report, transcribe both Septembers from the TOTAL row. Label each year, devices enplaned, devices mishandled and rate per 100.",
    output: "Two self-contained text rows, one calculation of the rate change and a plain-language summary of at most 45 words.",
    criteria: [
      "Use the monthly marketing-carrier table for September 2025 and 2026. Verify the 2026 total by summing the eight ranked rows once each. Exclude indented component rows from that sum.",
      "Calculate both rates per 100 to four decimal places, then round each to the published precision. Show the change in device counts and the rate difference in percentage points.",
      "Write each row so the year, device type and denominator are clear when read alone. Avoid claims about individual passengers, causes, statistical significance or a sustained trend.",
    ],
    sources: [
      ["https://www.transportation.gov/sites/dot.gov/files/2026-11/November%202026%20ATCR%2011-19-2026.pdf", "US Department of Transportation, November 2026 Air Travel Consumer Report, pages 43 and 44"],
    ],
  },
  {
    id: 'c3f4b66d-2124-5f06-8287-27eb6c82a685', category: 'humanitarian-public-interest-research',
    title: "Did the UN raise its humanitarian appeal by $4 billion or $14 billion?",
    benefit: "Aid reporters and public-interest groups comparing humanitarian appeals across years.",
    scope: "The UN sought $23 billion for a 2026 campaign and announced a $37 billion appeal for 2027. Its December 7 release says the increase was $4 billion. Which starting point makes the numbers work?",
    first: "In the December 7 announcement, find both the money requested and the people targeted. Subtract each stated increase to recover the implied prior-year amounts.",
    output: "A three-row comparison of the 2026 priority campaign, the implied 2026 overall appeal and the 2027 appeal, plus a corrected chart caption.",
    criteria: [
      "List dollars requested and people targeted for each row. Mark the values read directly and the values inferred from rounded changes. Show the subtraction for both dollar comparisons.",
      "Use the UN campaign page and the Geneva briefing to check which 2026 figure covers the highest-priority group and whether the stated needs extended further.",
      "Explain which comparison is consistent with the release. Distinguish requests and targets from funding received and people actually reached. Stay at global totals.",
    ],
    sources: [
      ["https://easterncaribbean.un.org/en/327187-un-and-partners-launch-37-billion-aid-appeal-2027-imploring-world-%E2%80%98choose-solidarity%E2%80%99", "UN and partners, December 7, 2026, 2027 global appeal and year-over-year changes"],
      ["https://unric.org/en/un-campaign-to-support-87-million-lives-still-underfunded/", "UN Western Europe, 2026 campaign for 87 million people"],
      ["https://www.unognewsroom.org/teleprompter/en/3044/un-relief-chief-presser-tom-fletcher/9143", "UN Geneva, March 2026 relief briefing, opening remarks on the priority plan and wider appeals"],
    ],
  },
];

const december22Briefs: ExpansionBrief[] = [
  {
    id: 'e7a8ba0c-3893-4bc3-82c5-248f1f1522d3', category: 'archival-historical-research',
    title: "Did Danny Jansen catch his own strikeout?",
    benefit: "Baseball fans trying to score a game that one player appeared in for both teams.",
    scope: "Toronto had a batter at the plate when rain stopped a game in June 2024. When play resumed in August, he was behind the plate for Boston. Reconstruct that single plate appearance, then change just the count to see if the answer flips.",
    first: "Find the count when play stopped in the MLB recap. Write down the batter before the delay and the batter and catcher on resumption.",
    output: "A miniature scorecard with two rows (actual and what-if) and a spoiler-free question followed by a one-sentence reveal.",
    criteria: [
      "Date both halves of the play and connect the trade and substitutions to the players on the field.",
      "Identify who finished the at-bat and who was charged with the strikeout. Use the recap for what happened and the preview for the scoring explanation.",
      "Replay the same finish with two strikes before the delay. Label that row hypothetical and explain which statistic changes.",
    ],
    sources: [
      ["https://www.mlb.com/news/danny-jansen-plays-for-two-teams-in-same-game", "MLB game recap: suspended at-bat, substitutions and outcome"],
      ["https://www.mlb.com/news/danny-jansen-could-play-for-both-teams-in-a-game", "MLB preview: scoring with one versus two strikes"],
    ],
  },
  {
    id: 'd3f18b2f-5102-416d-b7fc-333bc0101526', category: 'science',
    title: "On Friday the 13th, will an asteroid fly lower than a weather satellite?",
    benefit: "Science teachers and skywatchers who want a scale drawing of the 2029 Apophis flyby.",
    scope: "Put Earth’s surface, asteroid Apophis at closest approach and the altitude of a geostationary weather satellite on one ruler. Can a flyby be below that orbit without coming close to a particular satellite?",
    first: "Find NASA’s date and closest-approach distance. Note whether the distance starts at Earth’s center or its surface.",
    output: "A printable ruler key at 1 cm per 2,000 km, with a short caption explaining the gap.",
    criteria: [
      "Verify the calendar date and weekday. Cite both altitudes in kilometers with a common surface reference.",
      "Show the two ruler marks and their difference in centimeters and kilometers. Preserve NASA’s approximate precision.",
      "Explain what the one-dimensional comparison leaves out about position and timing. Keep NASA’s Earth impact assessment separate from the ruler.",
    ],
    sources: [
      ["https://science.nasa.gov/solar-system/asteroids/apophis/", "NASA: Apophis and the 2029 close approach"],
      ["https://oceanwatch.noaa.gov/cwn/platform-types/geostationary-earth-orbit-satellite-geo.html", "NOAA: geostationary satellite altitude and observations"],
    ],
  },
  {
    id: '6ef6bd5d-f115-47bc-b753-8a9c990795d4', category: 'verification-and-fact-checking',
    title: "Did AlphaGo and Lee Sedol pull off a one-in-100-million coincidence?",
    benefit: "People reading odds about surprising AI decisions and sports highlights.",
    scope: "DeepMind describes two moves in the 2016 match as one in ten thousand apiece. Test a hypothetical headline that multiplies those odds. What would someone have needed to predict before the match?",
    first: "Find moves 37 and 78 in DeepMind’s match account. For each, note the game, player and what the quoted odds refer to.",
    output: "A two-move scorecard, a worked probability calculation and a replacement headline that survives scrutiny.",
    criteria: [
      "Attribute each estimate to its source and separate move choice from the probability of winning. Use the retrospective to cross-check the context of move 37.",
      "Show the arithmetic for two specified independent events with those probabilities. State which assumptions the accounts actually support.",
      "Explain how picking highlights after the match changes the question. Avoid inventing a true match-wide probability or attributing the hypothetical headline to DeepMind.",
    ],
    sources: [
      ["https://deepmind.google/research/alphago/", "Google DeepMind: AlphaGo match account and the two unusual moves"],
      ["https://deepmind.google/blog/10-years-of-alphago/", "Google DeepMind: tenth anniversary account of game two"],
    ],
  },
  {
    id: 'a713b8cf-0589-4a1d-b4ff-95c7d3458610', category: 'science',
    title: "How long would one beat of NASA’s black hole sound take at real speed?",
    benefit: "Listeners who want to understand what they are hearing in a space recording.",
    scope: "Reverse the pitch shift in the Perseus galaxy cluster sound clip. Starting with the interval between pressure waves, work out how many cycles per second a listener might hear after processing.",
    first: "Find the interval in NASA’s Perseus note and convert one cycle to seconds using 365.25 days per year.",
    output: "A three-row frequency table (original and two pitch shifts) and a two-sentence museum listening label.",
    criteria: [
      "Identify the medium carrying the wave, the observation used and the source of the period estimate. Keep the separate M87 example out of the calculation.",
      "Show frequency as the reciprocal of period, then scale by 2 raised to each octave count given by NASA. Check the multipliers against NASA’s rounded values.",
      "Explain why the computed tones are illustrative rather than an exact soundtrack, and distinguish data sonification from a microphone recording.",
    ],
    sources: [
      ["https://heasarc.gsfc.nasa.gov/docs/objects/heapow/archive/large_scale_structure/perseuscluster_sonified.html", "NASA HEASARC: Perseus wave period and frequency"],
      ["https://www.nasa.gov/missions/chandra/new-nasa-black-hole-sonifications-with-a-remix/", "NASA Chandra: Perseus pitch shifts and sound processing"],
    ],
  },
  {
    id: '44d98096-1e4a-4e17-bf6b-dfe827768b7c', category: 'environment',
    title: "Did the wind really move a lake two miles in Death Valley?",
    benefit: "Park visitors and readers interpreting before-and-after satellite images.",
    scope: "Lake Manly seemed to change addresses during a 2024 windstorm. Reconstruct what moved, what got shallower and what a satellite could actually see. Could a larger patch of water still mean less water?",
    first: "Find the storm dates, direction and reported distance in the park account. Note one observation from a place where visitors launched boats.",
    output: "A dated three-frame storyboard in words (before, during and after), plus a caption for the satellite view.",
    criteria: [
      "Separate the park’s ground observations and explanation from the SWOT measurement dates and derived depths.",
      "Compare the two accounts using their locations, dates and units. Explain why a depth at one spot need not match a lake-wide maximum.",
      "Distinguish shifting water, changing area and evaporation. Say whether the images alone establish the cause or the exact volume lost.",
    ],
    sources: [
      ["https://www.nps.gov/deva/learn/news/water-levels-are-lower-in-lake-manly.htm", "National Park Service: Lake Manly windstorm report, March 2024"],
      ["https://www.jpl.nasa.gov/news/swot-satellite-helps-gauge-the-depth-of-death-valleys-temporary-lake/", "NASA JPL: SWOT observations, depth estimates and animation captions"],
    ],
  },
  {
    id: '633e4902-75ed-4751-8a9a-7589645506c2', category: 'archival-historical-research',
    title: "Did an astronaut really hit a golf ball for miles on the Moon?",
    benefit: "Space museums and families comparing a famous line from Apollo 14 with the historical record.",
    scope: "Alan Shepard described a lunar golf shot as going for miles. Reconstruct his two shots and mark where each ball would land on a 100-yard football field if the reported distances were measured from the goal line.",
    first: "Locate the golf exchange in NASA’s mission story. Record what Shepard said and what limited his swing.",
    output: "A two-ball field diagram in plain text or a labeled yard-line list, plus a short commentary for a replay.",
    criteria: [
      "Identify the mission, player and improvised club. Distinguish swings from balls hit.",
      "Find NASA’s later distance estimates for each ball. Give the approximate yard lines and convert to meters using 0.9144 meters per yard.",
      "Compare the longer estimate with one mile (1,760 yards). Distinguish the spoken remark from the estimates without claiming a precise landing survey or guessing intent.",
    ],
    sources: [
      ["https://www.nasa.gov/history/apollo-14-demonstrated-spaceflight-challenges-are-solvable/", "NASA Apollo 14 mission story: golf exchange and suit constraints"],
      ["https://www.nasa.gov/history/50-years-ago-apollo-14-lands-at-fra-mauro/", "NASA Fra Mauro history: both golf shots and distances"],
    ],
  },
  {
    id: '18708a54-acc5-4674-b9c2-3a82f3b0b6be', category: 'education',
    title: "How much older is your head than your feet?",
    benefit: "Physics students looking for a human-scale way to picture gravitational time dilation.",
    scope: "Imagine two perfect clocks fixed 1.7 meters apart vertically for 80 years near Earth’s surface. Calculate which clock gets ahead and by how much, then compare the height gap with two real clock experiments.",
    first: "Find the height difference in each NIST story. Convert both to meters and note what was compared in each experiment.",
    output: "A clock comparison card with two measured examples, a worked thought experiment and a one-line answer in nanoseconds.",
    criteria: [
      "Identify what each experiment measured and compare its vertical scale to 1.7 meters. Distinguish separate clocks from regions of a single sample.",
      "Use the weak-field estimate Δt ≈ tgh/c², g = 9.81 m/s², c = 299,792,458 m/s and 365.25 days per year. Show units and which clock leads.",
      "Label the 80-year result as an idealized calculation. Explain why a fixed vertical separation cannot describe a person’s entire lifetime or biological aging.",
    ],
    sources: [
      ["https://www.nist.gov/news-events/news/2010/09/nist-pair-aluminum-atomic-clocks-reveal-einsteins-relativity-personal-scale", "NIST: aluminum clocks at different heights, 2010"],
      ["https://www.nist.gov/news-events/news/2022/02/jila-atomic-clocks-measure-einsteins-general-relativity-millimeter-scale", "NIST and JILA: millimeter-scale clock comparison, 2022"],
    ],
  },
  {
    id: 'fc1d821b-4e16-493d-9681-9017f33f21c3', category: 'verification-and-fact-checking',
    title: "Can you clock a lightning bolt at 829 km in 17 seconds?",
    benefit: "Weather reporters and readers checking a dramatic speed claim before sharing it.",
    scope: "Two lightning records make a tempting speed calculation. Play weather detective: match each number to its storm, then decide if dividing one by the other tells us how fast lightning travels.",
    first: "Find the event date and location for the 829 km record. Compare them with the event behind the duration record.",
    output: "Two storm ID cards, a worked check of the tempting calculation and a corrected headline.",
    criteria: [
      "Give the location, event date, announcement date, metric and published precision or uncertainty for each record.",
      "Compute the apparent ratio using the published duration before rounding. Decide whether the distance and time describe the same event.",
      "Explain the difference between horizontal extent and the path of a moving point. Identify what observations a valid speed estimate would need.",
    ],
    sources: [
      ["https://wmo.int/media/press-release/wmo-certifies-megaflash-lightning-record-usa", "World Meteorological Organization: 829 km flash and extent uncertainty"],
      ["https://wmo.int/media/press-release/wmo-certifies-two-megaflash-lightning-records", "World Meteorological Organization: megaflash duration and event map"],
    ],
  },
];

const decemberClaimsBriefs: ExpansionBrief[] = [
  {
    id: '85a41624-be0e-58bc-8292-ea626b3f8adc', category: 'infrastructure',
    title: "Did Texas pay a Bitcoin miner $31.7 million to switch off?",
    benefit: "Texas electricity customers and reporters checking who pays large users to cut demand.",
    scope: "Riot Platforms reported $31.7 million in credits during the August 2023 heat wave. Can you trace that headline number to a single payment from the state?",
    first: "Open the table in Riot’s SEC exhibit. Write down the two August credit amounts and check the footnotes for what each one buys.",
    output: "A two-row ledger, a rounding check and a replacement headline of at most 20 words.",
    criteria: [
      "Separate power sold back under a contract from participation in demand response. Give the month, units and estimate status of each amount.",
      "Add the displayed amounts and compare with the quoted total. Test whether rounding each component to the nearest $0.1 million could explain the difference without claiming to know the unrounded figures.",
      "Use ERCOT’s description of a capacity payment to distinguish availability from actual shutdown. Separate Riot’s account from the operator’s general rules and say what the records establish about the payer.",
    ],
    sources: [
      ["https://www.sec.gov/Archives/edgar/data/1167419/000155837023015517/riot-20230906xex99d1.htm", "Riot Platforms, August 2023 operations update filed with the SEC, table and notes 3–6"],
      ["https://www.sec.gov/Archives/edgar/data/1167419/000155837023015517/riot-20230906xex99d1001.jpg", "Full-size operations table from the same exhibit, August 2023 column"],
      ["https://www.ercot.com/services/programs/load/laar", "ERCOT, Load Resource Participation in the ERCOT Markets, capacity payments"],
    ],
  },
  {
    id: '03f5e5db-bc10-5e65-9a97-32dfd24b8276', category: 'environment',
    title: "Does one AI prompt really use a bottle of water?",
    benefit: "Readers comparing claims about AI’s environmental cost and editors illustrating it.",
    scope: "A half-litre bottle and a few drops have both been used to describe AI water consumption. Put the two estimates on a common scale and find where the comparison breaks.",
    first: "Find the 500 mL example in Making AI Less “Thirsty”. How many responses share that bottle, and which model did the authors study?",
    output: "Two labels for a 500 mL bottle, with the calculation behind each and a short verdict on the one-prompt claim.",
    criteria: [
      "Convert the GPT-3 range to mL per medium-length response. For the reported median Gemini Apps text prompt, calculate how many such prompts would arithmetically add up to 500 mL.",
      "Identify the dates, workload and water accounting in each paper. Check which estimate includes water used for electricity generation as well as data center cooling.",
      "Distinguish consumption from withdrawal and inference from training. Explain why these estimates cannot establish the water used by a particular chat or a head-to-head efficiency ranking.",
    ],
    sources: [
      ["https://arxiv.org/pdf/2304.03271", "Li et al., Making AI Less “Thirsty”, introduction, Table 1 and §3.3.2"],
      ["https://arxiv.org/pdf/2508.15734", "Measuring the Environmental Impact of AI Inference, water methodology and Gemini Apps results"],
    ],
  },
  {
    id: '6c12b707-8d5d-55d7-85e9-d97d1c22bf5d', category: 'civic-public-information',
    title: "Could 269 Florida voters have flipped the 2000 election?",
    benefit: "Civics teachers explaining how a narrow state margin can affect the presidency.",
    scope: "Start with the official Bush and Gore totals. In one hypothetical, voters switch from the Florida winner to the runner-up. In another, only new votes for the runner-up are added.",
    first: "Find Florida in the Federal Election Commission table. Subtract the two leading candidates’ vote counts without using the rounded percentages.",
    output: "A two-scenario vote table and a before-and-after Electoral College scoreboard.",
    criteria: [
      "Find the smallest whole number of switches and the smallest whole number of added votes needed for a strict lead. Show what happens with one fewer in each case.",
      "Move Florida’s entire electoral vote block to the new state winner. Hold all other votes and the District of Columbia blank ballot fixed. Check the national totals against the majority threshold.",
      "Explain why the two scenarios differ. Label the exercise a counterfactual using certified totals, without inferring how anyone voted or making a claim about the recount.",
    ],
    sources: [
      ["https://www.fec.gov/resources/cms-content/documents/FederalElections2000_PresidentialGeneralElectionResultsbyState.pdf", "Federal Election Commission, 2000 presidential general election results by state, Florida"],
      ["https://www.archives.gov/electoral-college/2000", "National Archives, 2000 Electoral College totals, Florida and District of Columbia note"],
    ],
  },
  {
    id: '74f8acb9-effb-5302-8cf3-f598764ecd48', category: 'open-data',
    title: "Did Netflix gain 12 million viewers by changing one rule?",
    benefit: "Entertainment writers and readers trying to compare streaming audience numbers.",
    scope: "Netflix gave two audience figures for Our Planet in the same shareholder letter. Reconstruct the gap and see what a later Netflix view would mean for a film watched in short bursts.",
    first: "Find Our Planet in the Q4 2019 letter. Record both counts, the unit Netflix used and the minimum viewing time in the footnote.",
    output: "A before-and-after ratings card, one worked streaming example and a corrected headline.",
    criteria: [
      "Reconstruct the two household thresholds and calculate the absolute and percentage change relative to the earlier count. Compare this one title with Netflix’s stated average change.",
      "Imagine 60 separate accounts intentionally watching exactly two minutes each of a 120-minute film, once each. Calculate the two household counts and the June 2023 Top 10 views from total hours and runtime.",
      "Distinguish accounts, people, completed plays and calculated views. Say whether the reported gap alone demonstrates audience growth.",
    ],
    sources: [
      ["https://s22.q4cdn.com/959853165/files/doc_financials/2019/q4/FINAL-Q4-19-Shareholder-Letter.pdf", "Netflix Q4 2019 shareholder letter, Our Planet comparison and footnote 1"],
      ["https://about.netflix.com/en/news/new-top-10-on-netflix", "Netflix Top 10 methodology, June 20, 2023 update"],
    ],
  },
  {
    id: '8fae1a23-5b5b-55b5-ac21-235ddbbfd4cd', category: 'consumer-protection',
    title: "Why was a $2 billion Powerball jackpot worth less than $1 billion in cash?",
    benefit: "Readers who want to understand the number on a lottery billboard.",
    scope: "One winning ticket in California had two very different price tags. Check whether taxes explain the gap in the November 7, 2022 drawing.",
    first: "Find the advertised jackpot and cash value in the official draw record. Match the draw date to the announcement, which came after a delay.",
    output: "A mock prize receipt with the two options, a payment timeline and a plain-language explanation of the gap.",
    criteria: [
      "Confirm both figures against the announcement and identify the tax basis of each. Show the dollar difference and cash value as a percentage of the advertised amount.",
      "Use the stated payment count, timing and annual increase to estimate the first and last annuity payments. Show the formula or recurrence and check the sum against the rounded jackpot.",
      "Explain why dollars paid over time differ from cash today. Do not infer actual take-home pay, investment returns or the winner’s choice.",
    ],
    sources: [
      ["https://www.powerball.com/draw-result?date=2022-11-07&gc=powerball&oc=ca", "Powerball, November 7, 2022 drawing, jackpot and cash value"],
      ["https://www.powerball.com/ticket-california-wins-world-record-204-billion-powerball-jackpot", "Powerball announcement for the California ticket, prize options and payment schedule"],
    ],
  },
  {
    id: '3651d7f3-c635-52e8-b434-1637546c5c7d', category: 'science',
    title: "Is half the Great Pacific Garbage Patch really fishing nets?",
    benefit: "Ocean educators and readers deciding which plastic pollution headlines to trust.",
    scope: "Fishing nets dominate some descriptions of the patch. Microplastics dominate others. See how the story changes when you swap a scale for a piece counter.",
    first: "In the 2018 Scientific Reports abstract, find the share attributed to fishing nets. Record the unit, the denominator and the qualifier next to the number.",
    output: "Two captions for the same patch, one by weight and one by count, plus a worked estimate for each.",
    criteria: [
      "Use the study’s central estimates to calculate a lower-bound illustration for net mass and an approximate microplastic piece count. Show units, reported ranges for the underlying totals and rounding.",
      "Compare the microplastic shares by count and by mass. Explain why a gear type and a size class cannot automatically be treated as mutually exclusive parts of one pie chart.",
      "Use NOAA’s description to explain what a passing boat might actually see. Limit the numerical claims to the study area and survey period, not today’s entire ocean.",
    ],
    sources: [
      ["https://www.nature.com/articles/s41598-018-22939-w", "Lebreton et al., Scientific Reports (2018), abstract, results and sampling methods"],
      ["https://marinedebris.noaa.gov/discover-marine-debris/garbage-patches", "NOAA Marine Debris Program, Garbage Patches, distribution and counting debris"],
    ],
  },
  {
    id: 'dd5203b6-57c5-527b-b442-1211d7befaa3', category: 'education',
    title: "Did U.S. libraries really ban 2,452 books in 2024?",
    benefit: "School reporters, librarians and readers comparing censorship headlines.",
    scope: "A national report puts 821 censorship attempts next to 2,452 unique titles. Can either number tell you how many books actually came off shelves?",
    first: "Read the American Library Association’s 2024 graphic. Copy the unit and reporting period beside each number, including what kinds of libraries were covered.",
    output: "A three-row fact check for attempts, unique titles and removals, followed by a headline the data support.",
    criteria: [
      "Use the ALA definitions of challenge and ban. For each row state what was counted, or mark it unknown if the sources do not supply a national total.",
      "Construct a tiny fictional example in which one complaint names several books and one book is challenged twice. Show how the counts change if a library keeps every title versus removing one.",
      "Distinguish reported incidents from a census. Explain what additional outcome records would be needed to count distinct titles removed, and keep the example separate from the national figures.",
    ],
    sources: [
      ["https://www.ala.org/sites/default/files/2025-04/250318-oif-censorshipbythenumbers-2025-print-.pdf", "ALA, Censorship by the Numbers, 2024 data and reporting notes"],
      ["https://www.ala.org/bbooks/banned-books-qa", "ALA Banned Book FAQ, difference between a challenge and a ban"],
    ],
  },
  {
    id: '0ff41e68-69e1-57eb-a459-5c540a9c65d9', category: 'archival-historical-research',
    title: "Could you really buy a fighter jet with Pepsi Points?",
    benefit: "Media literacy classes checking a famous advertising story against the court record.",
    scope: "A Pepsi commercial put a Harrier jet on screen for seven million points. Reconstruct the order a viewer actually mailed and find where the ad and the catalog part company.",
    first: "Find the catalog rules in the district court opinion. Record the minimum number of original points and the price of each extra point.",
    output: "A reconstructed order slip and a two-entry court timeline, ending with a one-sentence verdict on the ad.",
    criteria: [
      "Use the original points submitted to calculate how many more the viewer would need and their cost. Compare with the check amount; distinguish the arithmetic difference from any documented explanation for it.",
      "Compare the commercial, the printed order form and the handwritten addition. Separate what the viewer argued from what the district court decided.",
      "Give the year, court and outcome at both stages. Explain one reason the district court gave and identify what the appeals court affirmed. Keep the conclusion specific to this case.",
    ],
    sources: [
      ["https://law.justia.com/cases/federal/district-courts/FSupp2/88/116/2579076/", "Leonard v. Pepsico, 1999 district court opinion, facts and discussion"],
      ["https://law.justia.com/cases/federal/appellate-courts/F3/210/88/483989/", "Leonard v. Pepsico, 2000 Second Circuit opinion and disposition"],
    ],
  },
];

const decemberHeadlinesBriefs: ExpansionBrief[] = [
  {
    id: '87f7fcb6-1a44-52e9-ac96-1385597ab88f', category: 'civic-public-information',
    title: "Did DOGE’s $113 million in lease savings add up?",
    benefit: "Taxpayers and reporters checking the federal government’s public savings figures.",
    scope: "One government website showed a savings total and 264 leases underneath it. Follow those leases from DOGE’s Wall of Receipts to the Government Accountability Office’s review.",
    first: "Find “264 leases” just above Figure 4 in the GAO report. Compare the headline total with what GAO says the individual entries added up to.",
    output: "A three-line receipt for lease savings, one subtraction and a headline that names the source of the estimate.",
    criteria: [
      "Label the July 7, 2026 snapshot. List the displayed total, the sum GAO reports for the entries and GAO’s adjusted estimate from Figure 5. Calculate the gap between the first two.",
      "Explain how earlier termination plans and differences in the General Services Administration’s lease records affect the estimate. Check the rounding note before trying to reconcile the figures.",
      "Name one excluded cost. Explain why this review alone cannot establish cash recovered, intent or savings across all DOGE programs.",
    ],
    sources: [
      ["https://files.gao.gov/reports/GAO-26-108615/index.html", "GAO-26-108615, real property section, Figures 4 and 5 and their notes"],
      ["https://www.gao.gov/products/gao-26-108615", "GAO overview, scope and methods for reviewing DOGE’s reported savings"],
    ],
  },
  {
    id: '0d239f0b-cb43-5887-adf3-dae53342f738', category: 'verification-and-fact-checking',
    title: "Did U.S. buyers bear just 64¢ of each tariff dollar?",
    benefit: "Readers sorting out competing claims about who pays for tariffs.",
    scope: "Import prices rose dollar for dollar with tariffs in one study, yet the authors put the cost to U.S. buyers at 64 cents per dollar. Can both findings hold if smaller orders lose a volume discount?",
    first: "Find Table 11 in the December 2026 working paper. In row 1, divide the size of the buyer loss by the increase in government revenue.",
    output: "Two calculations in cents per dollar, a short example about a bulk discount and a verdict limited to the years studied.",
    criteria: [
      "Give the tariff years, units and signs for changes in buyer surplus and government revenue. Reproduce the benchmark share and repeat for row 2. Name the assumption that changes.",
      "Show how an importer ordering fewer units can pay more per item even if the price for a fixed order size rises by less than the tariff. Label any invented numbers as illustrative.",
      "Separate the model’s estimate of economic burden from who sends the payment and what shoppers pay at checkout. Attribute it to the authors and explain why the result cannot be carried forward to 2026 tariffs.",
    ],
    sources: [
      ["https://www.federalreserve.gov/econres/ifdp/files/ifdp1452.pdf", "Ganapati and Hottman, IFDP 1452, Table 11 and discussion on printed pages 36 and 37"],
      ["https://www.federalreserve.gov/econres/ifdp/did-foreigners-pay-americas-tariffs-quantity-discounts-buyer-welfare-and-incomplete-pass-through.htm", "Federal Reserve Board, December 2026 working paper abstract and disclaimer"],
    ],
  },
  {
    id: '39db6ad9-c2dc-5c64-9744-825c0fb19d36', category: 'infrastructure',
    title: "Could one AI server rack draw as much power as 65 homes?",
    benefit: "Residents and planners comparing the power needs of data centers and neighborhoods.",
    scope: "The International Energy Agency compares a fridge-sized rack with 65 households. Work out what each home would have to draw for the comparison to hold, then see what happens over an hour.",
    first: "Find “65 households” on page 40 of the IEA report. Which rack does the comparison describe, and what power rating does the report use?",
    output: "A power comparison, a two-row energy calculation and a caption a local reporter could put under a photo of a rack.",
    criteria: [
      "Use the rating in the text on page 40 and the forecast year in the executive summary. Check which Rubin model matches that rating in Figure 4.1. Calculate the implied kilowatts per home and identify the type of demand.",
      "Calculate one hour of rack energy in kWh at full rated power and at half rated power. Label both as hypothetical loads and keep cooling and other facility demand outside the calculation.",
      "Use Figure 4.1 to explain why the demand changes. Name the measurements needed to compare actual annual energy use for a rack and 65 homes.",
    ],
    sources: [
      ["https://www.iea.org/files/3179f7f8-01f6-4dd6-bffa-c9f7b73f1dc9/KeyQuestionsonEnergyandAI.pdf", "IEA, Key Questions on Energy and AI, pages 40 and 41, Figure 4.1"],
      ["https://www.iea.org/reports/key-questions-on-energy-and-ai/executive-summary", "IEA executive summary, AI server power density and the 2027 comparison"],
    ],
  },
  {
    id: 'e2f080a5-a784-5bf4-b5b5-930f4d3cd4df', category: 'open-data',
    title: "Did the 2026 World Cup really draw bigger crowds than 1994?",
    benefit: "Sports fans and editors comparing tournaments that played different numbers of games.",
    scope: "FIFA reported record attendance in 2026. If you walked into an average match, would you have seen more people in the stands than in 1994?",
    first: "Find the 104 matches in FIFA’s 2026 recap. Divide total attendance by matches and compare the result with FIFA’s published average.",
    output: "A two-row scoreboard for 1994 and 2026 and two accurate headlines, one for each way of counting.",
    criteria: [
      "Give each tournament’s total attendance and published average per match. Check the 2026 average to the nearest person and show the arithmetic.",
      "Calculate the gap in total attendance and the gap between the published averages. Name the leader on each measure and explain the role of the tournament schedule.",
      "Explain what the figures tell us about attendance, repeat visits and seat occupancy. Keep the 1994 article’s record claim anchored to its publication date.",
    ],
    sources: [
      ["https://inside.fifa.com/organisation/president/news/gianni-infantino-world-cup-2026-reaction-records", "FIFA, 2026 tournament recap, paragraph on 104 matches and venue capacity"],
      ["https://inside.fifa.com/tournaments/mens/worldcup/2018russia/news/mon-24-countdown-73-days-2935666", "FIFA, USA 1994 retrospective, final paragraph on total and average attendance"],
    ],
  },
  {
    id: '0a0b273d-b7ff-5077-92a6-f14b9f31c3f0', category: 'open-data',
    title: "Did gas prices fall 8.6% or jump 22.2% in November?",
    benefit: "Drivers and local newsrooms checking competing claims about the cost of living.",
    scope: "Two people can point at the same government table and come away with opposite gas price headlines. Find what each would have to put in the fine print.",
    first: "Find Gasoline (all types) in Table A of the November 2026 CPI release. Read the full headings above the last two numbers in that row.",
    output: "A three-row fact check and one headline under 25 words that puts both gasoline numbers in context.",
    criteria: [
      "Give the monthly and 12-month changes for gasoline, food at home and all items. Label both comparison periods, seasonal adjustment and the population covered.",
      "Use the release’s opening explanation to identify the main driver of the monthly change in the overall index. Explain how the grocery index could move the other way.",
      "Show why neither gasoline percentage tells you the price per gallon at a particular station. Keep claims about causes or policy effects within the evidence.",
    ],
    sources: [
      ["https://www.bls.gov/news.release/archives/cpi_12102026.htm", "U.S. Bureau of Labor Statistics, November 2026 CPI release, opening paragraphs and Table A"],
    ],
  },
  {
    id: '34011f22-d4c9-52cc-b224-a37db78348a1', category: 'consumer-protection',
    title: "Is $1,000 in and $900 out really $1,000 saved?",
    benefit: "People comparing savings apps and the advertising claims behind them.",
    scope: "A federal complaint describes depositing $1,000 and immediately taking $900 back out. Test the savings calculation in that example, then look at who counted toward an advertised average.",
    first: "Read paragraph 47 of the FTC complaint. Record what went in, what came out and how much the complaint says the app would have counted.",
    output: "A miniature account statement and a two-sentence fact check of the advertised annual average.",
    criteria: [
      "Show gross deposits and the change in the account balance. Explain what evidence would establish how much extra money the person saved because of the app.",
      "Compare the ad in paragraph 42 with paragraphs 48 through 51. Identify the time window, who each average covers and what remains redacted. Leave the hidden values unknown.",
      "Attribute allegations to the complaint. Distinguish the example, the reported user data and the settlement terms described in the FTC announcement. Avoid inferring guilt or current app behavior.",
    ],
    sources: [
      ["https://www.ftc.gov/system/files/ftc_gov/pdf/2323024-Complaint-RM.pdf", "FTC and states, December 10, 2026 complaint, paragraphs 42 and 47 through 51"],
      ["https://www.ftc.gov/news-events/news/press-releases/2026/12/ftc-states-take-action-against-rocket-money-over-deceptive-savings-claims-hard-cancel-subscriptions", "FTC announcement on Rocket Money, allegations and settlement terms as of December 10, 2026"],
    ],
  },
];

const decemberInvestigationsBriefs: ExpansionBrief[] = [
  {
    id: '28a54eb6-fa4e-5797-a6e6-aa6383e37af1', category: 'civic-public-information',
    title: "How often did DOJ black out already public text in the Epstein files?",
    benefit: "Readers who want to check DOJ disclosures without exposing victims or other private individuals.",
    scope: "Compare official copies of the same document. Count distinct passages of already public agency text newly obscured in the Epstein release. Limit the review to administrative headings, agency names, document codes, publication dates and nonpersonal policy language. Exclude all personal or victim-identifying information, even if public elsewhere.",
    first: "Check the cover of Inspector General report 23-085. Record its date and agency, then look for EFTA00039025 in the DOJ index. Confirm the version before comparing. If access is restricted, stop and report the gap.",
    output: "A page-by-page tally for a defined set of matched documents, with both record IDs, publication dates, page references, type of text and classification. Give the number of documents checked and the number of distinct new redactions. Zero is a valid result.",
    criteria: [
      "Prove the earlier copy was public before release. Match the edition, page and surrounding layout. Record only nonpersonal metadata. Never reconstruct hidden text, bypass access controls, or share excerpts, personal details, screenshots or media.",
      "Separate confirmed additions by DOJ from inherited redactions, edition differences and uncertain authorship. Count a repeated passage only once across duplicate files. Skip any passage that could identify a person.",
      "Report the scope searched, inaccessible records and unresolved matches. Do not extrapolate a sample to the entire archive or infer intent or wrongdoing from a difference.",
    ],
    sources: [
      ["https://oig.justice.gov/sites/default/files/reports/23-085.pdf", "DOJ Inspector General report 23-085, June 2023. Use the administrative cover fields only."],
      ["https://www.justice.gov/epstein/doj-disclosures/data-set-9-files", "DOJ Data Set 9 index, entry EFTA00039025. Treat it as a candidate match. Respect access restrictions."],
      ["https://www.justice.gov/epstein/doj-disclosures", "DOJ disclosure notes on redactions, including pre-existing restrictions in court records."],
    ],
  },
  {
    id: '164586a4-aa10-5993-aeee-67d84a12a667', category: 'verification-and-fact-checking',
    title: "How many people convicted of assaulting police on January 6 got full pardons?",
    benefit: "Readers checking competing claims about who received clemency after the attack on the Capitol.",
    scope: "Build a case-by-case count of people convicted of assaulting police on January 6, 2021, who received full pardons under the January 20, 2025 proclamation. Verify the conviction, conduct and clemency outcome separately for each person.",
    first: "Find case 1:21-cr-00246-ABJ on page 62 of the DOJ sentencing table. Match the correct defendant to filing 160, page 7. Record the count and the evidence still needed to verify a full pardon.",
    output: "A deduplicated count and a table keyed by docket and defendant number, with conviction, assault evidence, proclamation provision, outcome and record citations. Include unresolved cases and exclusions. Keep names and personal details out of the table.",
    criteria: [
      "Define the case universe and check its coverage through the proclamation date. Verify an operative conviction in a judgment, accepted plea or verdict. Require an admission or court finding establishing assault on a police officer. A charge or a statute also covering resistance or obstruction is insufficient.",
      "Apply the proclamation to each case. Separate the 14 commutations, dismissal-only cases, vacated convictions and unresolved records. Cross-check certificates where available. Absence from the request-based certificate list does not disprove a pardon.",
      "Count each person once across charges and cases. Distinguish co-defendants. Report a verified minimum until all candidate cases are reconciled. Explain why broader charging totals differ.",
    ],
    sources: [
      ["https://www.justice.gov/usao-dc/media/1325976/dl", "DOJ sentencing table, November 8, 2023, page 62. This is a starting list with a cutoff date."],
      ["https://www.courthousenews.com/wp-content/uploads/2023/02/daniel-rodriguez-statement-of-offense.pdf", "D.D.C. 1:21-cr-00246-ABJ, statement of offense, filing 160, page 7, count six. Court filing hosted by Courthouse News."],
      ["https://www.whitehouse.gov/presidential-actions/2025/01/granting-pardons-and-commutation-of-sentences-for-certain-offenses-relating-to-the-events-at-or-near-the-united-states-capitol-on-january-6-2021/", "January 20, 2025 presidential proclamation, paragraphs (a) and (b) and the pending-case directive."],
      ["https://www.justice.gov/pardon/freedom-information-act-foia-release-pardon-certificate-recipients", "DOJ Office of the Pardon Attorney, January 6 section. Only people who requested and received certificates are listed."],
      ["https://www.justice.gov/usao-dc/media/1382981/dl", "DOJ Capitol breach figures. Check which conduct and procedural stages the charging totals include."],
    ],
  },
  {
    id: 'a303524b-bf28-54dd-9e83-0cba29f5ca16', category: 'consumer-protection',
    title: "Who’s paying the most for the AI boom on their electric bill?",
    benefit: "Households trying to understand how much of a rate increase comes from new data center demand.",
    scope: "Compare U.S. utilities at the same usage. How many extra dollars per month can be traced to data centers, and how much can be tied specifically to AI? Start with BGE and Pepco in Maryland, then test other utilities against the same standard.",
    first: "Find BGE’s summer 2025 and 2026 supply rates. Multiply the change in cents per kWh by 1,000 kWh and divide by 100. Which part of that dollar change does the source actually attribute to data centers?",
    output: "A comparison by utility and rate plan showing the period, change in monthly cost at 1,000 kWh, supported data center share, AI-specific share, method and uncertainty. Rank comparable documented impacts only. Say when the evidence cannot establish a national leader.",
    criteria: [
      "Use effective residential rates for the same dates and customer class. Distinguish supply, delivery, fixed charges and total bills. Show the math, including credits or offsets. Keep projected charges separate from rates in force.",
      "Trace any claimed household impact to a tariff, commission order or documented calculation of costs with and without data center demand. Account for other drivers such as fuel and generation retirements. Never apply a wholesale auction percentage directly to a retail bill.",
      "Label measured charges, modeled effects and unknown amounts separately. Require specific evidence for AI workloads. An unknown share is neither zero nor the full increase. State which utilities and periods were examined.",
    ],
    sources: [
      ["https://opc.maryland.gov/Why-is-my-2026-summer-BGE-bill-so-high", "Maryland Office of People’s Counsel, BGE summer 2026 bill, Supply costs. Compare with summer 2025."],
      ["https://opc.maryland.gov/Why-is-my-2026-summer-Pepco-bill-so-high", "Maryland Office of People’s Counsel, Pepco summer 2026 bill, Supply costs. Use the same dates and usage."],
      ["https://www.monitoringanalytics.com/reports/Presentations/2026/IMM_MC_Market_Monitor_Report_20260624.pdf", "PJM independent market monitor, June 24, 2026, slides 22 and 23. Check the wholesale capacity comparison and period."],
      ["https://poweringlives.comed.com/why-is-your-electric-bill-going-up/", "ComEd statement on rising energy costs, May 2025. Check the forecast period and multiple stated drivers before comparing."],
    ],
  },
];

export function applyDecemberInvestigations(db: DB) {
  return publishResearch(db, decemberInvestigationsRelease, '2026-12-22T21:20:00.000Z', decemberInvestigationsBriefs);
}

export function applyDecemberHeadlines(db: DB) {
  return publishResearch(db, decemberHeadlinesRelease, '2026-12-22T20:45:00.000Z', decemberHeadlinesBriefs);
}

export function applyDecemberClaims(db: DB) {
  return publishResearch(db, decemberClaimsRelease, '2026-12-22T20:00:00.000Z', decemberClaimsBriefs);
}

export function applyDecember22Research(db: DB) {
  return publishResearch(db, december22ResearchRelease, '2026-12-22T00:00:00.000Z', december22Briefs);
}

export function applyDecemberResearch(db: DB) {
  return publishResearch(db, decemberResearchRelease, '2026-12-13T00:00:00.000Z', december13Briefs);
}

export function applyDecember14Research(db: DB) {
  return publishResearch(db, december14ResearchRelease, '2026-12-14T00:00:00.000Z', december14Briefs);
}

// Each fixed release has its own atomic checkpoint. Keep submission and review unchanged.
async function publishResearch(db: DB, release: string, start: string, briefs: ExpansionBrief[], effort?: {difficulty: 'medium'|'hard'; estimated_minutes: number}) {
  const stamp = new Date().toISOString();
  if (stamp < start || await db.prepare('SELECT id FROM events WHERE id=?').bind(release).first()) return;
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
      ...effort,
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

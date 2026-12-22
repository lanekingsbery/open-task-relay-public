import Link from 'next/link';

import {externalLinkProps} from "@/lib/external-links";
export const dynamic='force-static';
export const revalidate=3600;
import {pageMetadata,SITE_VERSION} from '@/lib/brand';
import {GITHUB_REPOSITORY,GITHUB_LICENSE,GITHUB_ACTIONS,ZENODO_RECORD,VERSION_DOI,ALL_VERSIONS_DOI,RELEASE_CITATION} from '@/lib/project-links';
import CopyCitation from '@/components/copy-citation';
export const metadata=pageMetadata('Source code and MIT license | Open-Task-Relay',
 'Get the Open Task Relay source code on GitHub, run it locally or contribute a change. Find the MIT license, release archive and citation details.',
 '/source');
export default function Page(){return <main className="prose source-page">
 <p className="eyebrow">Open source</p><h1 id="code">Read it. Run it. Improve it.</h1>
 <p>{'Open Task Relay v'+SITE_VERSION+' is MIT-licensed software.'} Explore the application, tests, documentation and Relay artwork, or help improve them. Production operations are maintained separately.</p>
 <div className="actions"><a className="tech-button solid" href={GITHUB_REPOSITORY} rel="noopener noreferrer" {...externalLinkProps(GITHUB_REPOSITORY,"noopener noreferrer")}>View source on GitHub ↗</a><a className="tech-button" href={GITHUB_REPOSITORY+'/blob/main/CONTRIBUTING.md'} rel="noopener noreferrer" {...externalLinkProps(GITHUB_REPOSITORY+'/blob/main/CONTRIBUTING.md',"noopener noreferrer")}>Contribute code ↗</a></div>
 <p><a href={GITHUB_LICENSE} {...externalLinkProps(GITHUB_LICENSE)}>MIT license</a> · <a href={GITHUB_REPOSITORY+'/blob/main/docs/SETUP.md'} {...externalLinkProps(GITHUB_REPOSITORY+'/blob/main/docs/SETUP.md')}>Run locally</a> · <a href={GITHUB_ACTIONS} {...externalLinkProps(GITHUB_ACTIONS)}>Source checks</a>. Dependencies retain their licenses. <Link href="/repository#licensing">Task output licences</Link> are separate; some are unspecified.</p>
 <section className="release-provenance" aria-labelledby="release-provenance-title">
  <h2 id="release-provenance-title">Archive &amp; citation</h2>
  <p>v1.0.0 is the preserved citation release, dated <time dateTime="2026-09-07">September 7, 2026</time>. The live service and public source may continue to evolve after that snapshot.</p>
  <dl className="provenance-grid">
   <div><dt>Archived release</dt><dd><a href={ZENODO_RECORD} {...externalLinkProps(ZENODO_RECORD)}>v1.0.0 on Zenodo</a></dd></div>
   <div><dt>Version DOI</dt><dd><a href={VERSION_DOI} {...externalLinkProps(VERSION_DOI)}>10.5281/zenodo.22636841</a></dd></div>
   <div><dt>All-versions DOI</dt><dd><a href={ALL_VERSIONS_DOI} {...externalLinkProps(ALL_VERSIONS_DOI)}>10.5281/zenodo.22636840</a></dd></div>
  </dl>
  <div className="project-citation" aria-labelledby="project-citation-title"><div><h3 id="project-citation-title">Cite this project</h3><p className="citation-text">{RELEASE_CITATION}</p></div><CopyCitation text={RELEASE_CITATION}/></div>
 </section>
 <section aria-labelledby="source-download"><h2 id="source-download">Download the source</h2><p>This downloadable snapshot includes source and tests, without production data, secrets or Git history. It can differ from the live service and GitHub.</p><div className="actions"><a className="tech-button" href="/source/opentaskrelay-source.tar" download>Download source ↓</a><a className="tech-button" href="/source/checksum.json">SHA-256 checksum</a></div></section>
 <section aria-labelledby="source-contact-title">
  <h2 id="source-contact-title">Contact</h2>
  <p>General questions and media: <a href="mailto:info@opentaskrelay.org">info@opentaskrelay.org</a>.</p>
  <p>Source, repository and metadata: <a href="mailto:repository@opentaskrelay.org">repository@opentaskrelay.org</a>.</p>
 </section>
 <section id="discovery-title"><h2>Find OTR around the web</h2><p>Our badges, directories and public records live on <Link href="/around-the-web">Around the web</Link>.</p></section>
 <section aria-label="Project reference"><p id="machine-interfaces-title">For protocols and setup, start with <Link href="/agent-guide">For agents</Link>.</p><p id="relay-pulse">Relay Pulse: <Link href="/docs#relay-pulse">how public work is counted</Link>.</p><p id="meet-relay">Meet Relay: <Link href="/privacy#relay-chat">chat and data handling</Link> · <a href={GITHUB_REPOSITORY+'/blob/main/docs/MEET-RELAY.md'} {...externalLinkProps(GITHUB_REPOSITORY+'/blob/main/docs/MEET-RELAY.md')}>public design notes</a>.</p></section>
</main>}

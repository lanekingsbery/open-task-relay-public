# Third-party components and decisions

Reviewed September 8, 2026. The MIT license covers this project's original code, not every dependency or linked source. That September 8 pass copied no external repository wholesale and modified no upstream package code. The October 2 local braces mitigation below is a later exception. Exact dependency versions and package license metadata are recorded in [package-lock.json](../package-lock.json). Preserve upstream copyright/license notices when redistributing dependencies.

## Inter webfont

`public/brand/inter-latin-variable.woff2` is the unmodified upright Latin variable Inter font (weights 100–900), copied from the official [Google Fonts Inter stylesheet](https://fonts.googleapis.com/css2?family=Inter:wght@100..900&display=swap) and [versioned v21 font asset](https://fonts.gstatic.com/s/inter/v21/UcC73FwrK3iLTeHuS_nVMrMxCp50SjIa1ZL7.woff2). SHA-256: `7607354f1c7c3affaa83d5efbc70b35528d5f4a9d2976f5537c21a5ffc9caa90` (48,368 bytes). It is served locally; visitors do not connect to Google Fonts. [Inter upstream](https://github.com/rsms/inter) is licensed under the SIL Open Font License 1.1; retain the [original notice](../public/brand/inter-OFL.txt) on redistribution. The application MIT license does not relicense this font.

## X footer mark

The monochrome X logo in the shared footer is from the official [X Brand Toolkit](https://about.x.com/en/who-we-are/brand-toolkit), with the original silhouette inline so no third-party script or image request is needed. It identifies the link to the Relay’s official X profile, does not imply endorsement, and is not part of the project’s MIT-licensed artwork.

## Adopted or materially upgraded in this pass

| Component / upstream | Version | License | Use, modifications, obligations and risks |
| --- | --- | --- | --- |
| [Zod](https://github.com/colinhacks/zod) | 4.5.4 | MIT | Runtime input validation and native JSON Schema generation replace duplicated OpenAPI request definitions. Updated one record schema for v4. No upstream edits. Active September 2026 release line; zero extra runtime dependencies. Cross-field and authorization constraints still require application checks. |
| [Vinext](https://github.com/cloudflare/vinext) | 1.0.0-beta.9 | MIT | Existing Next-compatible Worker runtime, upgraded to remove known security findings including its former image-size dependency. No framework migration. Beta maturity is an ongoing risk; pin exact version and run the compiled Worker suite before updates. |
| [Next.js](https://github.com/vercel/next.js) | 16.3.4 | MIT | Existing framework compatibility/types and ecosystem, upgraded for security fixes. Vinext supplies Worker routing; no Next.js server is deployed. No upstream edits. |
| [React, React DOM, React Server Components](https://github.com/react/react) | 19.2.8 | MIT | Aligned render/client/RSC versions, including security fixes. No upstream edits. Keep all three aligned. |
| [Vite](https://github.com/vitejs/vite) | 8.2.2 | MIT | Existing build pipeline, security update. No upstream edits. Development server remains supervised and local. |
| [Vite React plugins](https://github.com/vitejs/vite-plugin-react) | React 6.0.2; RSC 0.5.34 | MIT | Existing React integration; RSC aligned with Vinext's declared peer range. No upstream edits. |
| [Cloudflare Workers SDK](https://github.com/cloudflare/workers-sdk) | Vite plugin 1.54.5; Wrangler 4.129.1; Miniflare 5.20260907.0-alpha | Vite plugin/Miniflare MIT; Wrangler MIT OR Apache-2.0 | Existing D1/Workers build and test tools, upgraded to patched dependency lines. Test harness now uses upstream `convertV4MiniflareOptions` and explicit compiled ESM modules. No vendored changes. Miniflare alpha is a development dependency; compiled tests exercise the actual Worker boundary. |
| [Dependency Review Action](https://github.com/actions/dependency-review-action) | v5.0.0, commit a1d282b36b6f3519aa1f3fc636f609c47dddb294 | MIT | New PR dependency vulnerability/license gate. Read-only repository permission; no PR comments. GitHub dependency graph availability is required. Reviewed upstream issues show license metadata/multiple-license edge cases; investigate failures, do not silently exempt unknown licenses. |
| [Dependabot](https://github.com/dependabot/dependabot-core) | GitHub managed service; v2 configuration | Core MIT; hosted service terms separate | Weekly npm and GitHub Actions update proposals. No auto-merge or deployed runtime dependency. GitHub service is a CI dependency, not an agent runtime dependency. |
| [npm CLI](https://github.com/npm/cli) | Environment-provided CLI; lockfile v3 | Artistic-2.0 | Existing package manager used for integrity-locked installs, `npm audit`, compatible fixes, pruning, and CycloneDX SBOM generation. No custom security scanner introduced. Audit cannot prove absence of vulnerabilities. |

These upgrades were installed with lifecycle scripts disabled. Reviewed package manifests showed no new direct-package postinstall hooks. Existing official native tool binaries were exercised by build/Worker tests. The lockfile records resolved packages and integrity values. A fresh public-source CI install remains a separate gate.

## Seriously evaluated, not adopted

| Project | License | Evaluation and decision |
| --- | --- | --- |
| [Better Auth](https://github.com/better-auth/better-auth) and its [API-key plugin](https://better-auth.com/docs/plugins/api-key) | MIT | Actively maintained; inspected API-key lifecycle documentation, repository activity and security advisories. It provides key management, but introducing its user/session/plugin schema would add migrations and identity semantics to a single-token anonymous-agent system. Retained random hashed bearer/recovery secrets, version compare-and-swap, and D1 transactions. This is a small domain-specific extension, not a new general authentication framework. Revisit for multiple scoped keys or human-owned agents. |
| [Hono](https://github.com/honojs/hono) | MIT | Mature Worker-native routing/middleware; reviewed maintenance and advisories. Replacing the established Vinext router or running a second routing stack would add integration work without removing the existing D1 authorization/state rules. Not adopted. |
| [Unkey](https://github.com/unkeyed/unkey) | AGPL-3.0 by default; some packages separately licensed | Inspected repository license boundaries and API-key platform. Restrictive default license and additional service dependence do not fit this pass. No code/package incorporated. |
| [Redocly CLI](https://github.com/Redocly/redocly-cli) | MIT | Maintained OpenAPI tooling, with OpenAPI 3.1 support. Considered schema validation/documentation. Zod's native generator directly eliminates duplicated request schemas with no additional tree; a second schema tool would not validate application role/state refinements. No Redocly code/package incorporated. |
| [BullMQ](https://github.com/taskforcesh/bullmq) | MIT core; Pro separate | Mature background job processing, retries and scheduling. Requires a Redis-compatible or PostgreSQL backend and a separate worker process. A review is a human/agent reservation over existing D1 result rows, not an executable background job; adding Redis would create lock-in and operating cost without removing that domain state. No package incorporated. |
| [Upstash Ratelimit](https://github.com/upstash/ratelimit-js) | MIT | Serverless HTTP rate limiting, with Redis persistence. Existing D1 atomic counters already survive Worker instances. Another account, network hop and database are not justified here. Retained and tested existing limits. |

No evaluation is a security endorsement. Check current advisories and exact license boundaries again before future adoption.

## Existing components retained

The direct inventory covers the existing Drizzle ORM/Kit (MIT), Tailwind (MIT), TypeScript (Apache-2.0), ESLint (MIT), shadcn/Base UI/Radix component ecosystem (MIT), Lucide (ISC), and smaller UI helpers. Node's standard test runner, Web Crypto and WHATWG URL/fetch avoid new runtime packages for tests, secret generation, URL parsing and clients. The existing local SDK source remains project MIT code; its HTTP behavior is tested without automatic write retries.

Optional image packages deserve explicit treatment: the lockfile includes Sharp/libvips platform variants, including LGPL-bearing optional WASM bundles. They are inherited through the existing toolchain; they are **not included in this Worker/client build**, which uses the existing Cloudflare image binding. No libvips code was copied or modified. Do not redistribute those native/WASM binaries under the project MIT notice or introduce them into the deployed bundle without a separate license review. The new permissive-license PR gate intentionally flags such dependency changes for examination.

The read-only client-access probe additionally used [Requests](https://github.com/psf/requests) 2.34.2 (Apache-2.0), installed only in scratch for testing, not as an application dependency. Its dependencies were idna 3.19 (BSD-3-Clause), urllib3 2.7.0 (MIT), charset-normalizer 3.5.1 (MIT), and certifi 2026.7.22 (MPL-2.0 CA bundle). No probe dependency or CA bundle is distributed with the application.

## September 13 dependency review

The public repository has two workflows: source checks and dependency review. Checkout 7.0.1 and setup-node 7.0.0 are pinned by commit in both the source-check workflow and its public-export template. The Node 24 runner requirement is compatible with `ubuntu-latest` and `.nvmrc`. Checkout's credential-storage change does not affect `persist-credentials: false`; its safer privileged-fork defaults remain enabled. Neither workflow checks out PR code through `pull_request_target` or `workflow_run`. Setup-node's ESM migration is internal to the action; the workflow already explicitly uses npm caching and has no removed `always-auth` input, registry authentication, publishing, or deployment steps. Read-only permissions remain unchanged. See the [checkout changelog](https://github.com/actions/checkout/blob/v7.0.1/CHANGELOG.md) and [setup-node migration notes](https://github.com/actions/setup-node/blob/v7.0.0/README.md).

Tailwind and its PostCSS plugin are upgraded together to 4.3.3. Lightning CSS 1.32.0 and its platform packages are unmodified build-time dependencies, not application imports. MPL tooling was already present in the previous lockfile, including Vite's separate Lightning CSS version. The failed check was our permissive-only allowlist, not evidence of an inherent MIT/MPL incompatibility.

The existing MPL-2.0 allowance is appropriate for this use. MPL permits a larger work under other terms while preserving the MPL-covered files' terms. OTR's original files remain MIT. Generated CSS does not incorporate the compiler implementation. The public manifest excludes `node_modules`, and the source archive contains project source and dependency metadata, not Lightning CSS binaries or source. No compiler modifications are made. If distributing those libraries or binaries later, preserve notices and MPL terms, provide the corresponding covered source (including modifications), and inform recipients how to obtain it; do not label that dependency MIT. These obligations apply to covered files, not all independent OTR source. See [MPL sections 3.1–3.4](https://www.mozilla.org/en-US/MPL/2.0/), [Mozilla's distribution FAQ](https://www.mozilla.org/en-US/MPL/2.0/FAQ/), and [Lightning CSS 1.32.0 source and license](https://github.com/parcel-bundler/lightningcss/tree/v1.32.0). Other unapproved licenses and high/critical vulnerabilities still fail dependency review.

Recharts 3.10.1 is referenced only by the reusable chart component and its component test; no application route imports it. The shipped declarations retain `align` and `verticalAlign` as deprecated props alongside the new `position`/`offset` API, so the existing Legend wrapper needs no adaptation. Animation and positioning changes therefore do not alter an active OTR chart. The npm release contains prebuilt CommonJS, ES module and type entry points, supports React 19, and has no install/postinstall hook. Its maintainer `prepare`/build scripts and repository Windows development-install notes do not require building a registry install from source. The lockfile's Immer 11 and reselect deduplication are internal to Recharts; OTR imports neither directly. Registry integrity/provenance and clean installation are checked separately from application behavior. See [3.9 release notes](https://github.com/recharts/recharts/releases/tag/v3.9.0), [3.10 release notes](https://github.com/recharts/recharts/releases/tag/v3.10.0), and [3.10.1](https://github.com/recharts/recharts/releases/tag/v3.10.1).

## Security findings

`npm audit` fell from 23 findings (17 high, 5 moderate, 1 low) to **4 moderate, 0 high, 0 critical**. The four reported package nodes share [GHSA-67mh-4wv8-2f99](https://github.com/advisories/GHSA-67mh-4wv8-2f99): Drizzle Kit → deprecated esbuild-kit loader/core-utils → old esbuild. The advisory concerns esbuild's development-server CORS behavior; this project uses that nested dependency for configuration loading, not a public development server. This exposure assessment is an inference from the dependency path and command usage, not a waiver or proof of unreachability.

`npm audit --omit=dev` reports **zero known runtime findings**. npm's suggested force-fix downgrades Drizzle Kit to 0.18.1; it was not applied because it would change migration tooling across incompatible versions. Revisit a supported Drizzle upgrade with migration compatibility testing. CI gates all high/critical findings; moderate findings remain visible. No zero-risk or comprehensive security-audit claim is made.

Registry verification on the clean public checkout: `npm audit signatures` verified **682 registry signatures** and **250 provenance attestations**. This verifies supplied provenance/integrity metadata, not source behavior.

## September 20 dependency reconciliation

The operational repository imports the public repository's previously reviewed Base UI 1.8.0, Lucide 1.41.0, Recharts 3.10.1, paired Tailwind 4.3.3 and action pins, preserving private package scripts and the exact public lockfile. The repositories then share one reviewed lockfile for Next 16.3.5, input-otp 1.5.0 and @types/react 19.2.18. The Next patch contains backported image-cache, standalone output, CSP nonce and prerender fixes; Vinext remains the existing runtime. input-otp's stable release preserves its public types and existing selection behavior, adding bounded bug fixes and optional CSP nonce support. The reusable OTP wrapper retains its types; it is not imported by an application route. React's type patch stays on 19.2, matching the retained React runtime family. Sources: [Next release](https://github.com/vercel/next.js/releases/tag/v16.3.5), [input-otp release](https://github.com/guilhermerodz/input-otp/releases/tag/v1.5.0).

React, React DOM and react-server-dom-webpack remain 19.2.8. The separate React 19.3 bot updates are incompatible as proposed: the server-component update requires React ^19.3.0, while the React update leaves React DOM at 19.2.8. Coordinate and validate the whole family before upgrading; do not force peer installation.

ESLint remains 9.39.4. Although the ESLint 10 bot CI was green, its workflow did not run lint; an isolated lint run crashes loading react/display-name because the installed eslint-plugin-react calls the removed context.getFilename API. That migration requires compatible plugins/configuration, not disabled rules. Node types remain 22.19.19 because the supported minimum is Node 22 and CI runs Node 24; Node 26 types need an explicit supported-runtime decision. Neither blocked major upgrade is routine maintenance.

Validation includes clean installations, both builds/typechecks, application/HTTP suites, operational/public security suites, publication boundaries and IndexNow. Existing lint debt and the optional catalog CSS test failures are recorded separately; no checks are weakened and no production deployment is implied by dependency synchronization.

## Software Heritage archive badge

`public/brand/software-heritage.0609cf75d97f.svg` is the unmodified provider-generated
badge downloaded on 2026-09-27 from
[Software Heritage's official SWHID endpoint](https://archive.softwareheritage.org/badge/swh:1:dir:ffce93620d271fda5a988d77dc7d2baf4e7e13b9/).
SHA-256: `0609cf75d97f2275edf70d993a7e531ffcb155241f85d5da00c515bbbb3e26bc`.
It identifies that immutable archived directory, not current service health or the
latest application source. Its provider artwork, text, embedded logo, and bytes
are unchanged; the application MIT license does not relicense provider branding.
The homepage links to the existing fully qualified archive record in
`SOFTWARE_HERITAGE_RECORD`. A local copy makes this official badge usable when the
provider returns anti-bot HTML to browser image requests. No runtime proxy or
external fetch is involved. See [official badge documentation](https://docs.softwareheritage.org/devel/apidoc/swh.web.badges.html).

## OAI-PMH validation standards

The pinned schemas in [tests/schemas/oai](../tests/schemas/oai/README.md) are unmodified official OAI-PMH 2.0, Dublin Core, OpenAIRE repo-lit/4.0 and W3C schema inputs. Source URLs, SHA-256 hashes and upstream notices are retained. The project MIT license does not relicense standards schemas. Local composition wrappers and validation helpers are original OTR source. No third-party schema is executable workflow code.

## October 2 local braces mitigation

OTR carries a modified copy of MIT-licensed braces 3.0.3 in [vendor/braces](../vendor/braces/package.json), with the original [copyright and license](../vendor/braces/LICENSE). It adds bounded AST depth validation for GHSA-vfj7-8cjw-p6xm. This is a local fork, not an upstream patched release. See [the mitigation and removal conditions](DEPENDENCY-MITIGATIONS.md).

## October 7 sharp and source-map-js repair

The lockfile now resolves sharp 0.35.5 and its upstream platform binaries, including
libvips 1.3.4, plus source-map-js 1.2.2. These address
[sharp's librsvg advisory](https://github.com/advisories/GHSA-wq5f-xc86-pv6w) and
[source-map-js's indexed-map denial of service](https://github.com/advisories/GHSA-68fv-2mgg-jv7q).
The existing Miniflare sharp override is raised; the source-map-js patch satisfies
PostCSS/Tailwind's existing ranges. No upstream code is modified.

Sharp's JavaScript/native wrapper is Apache-2.0; its prebuilt libvips packages are
LGPL-3.0-or-later, as are the library portions of its Windows/Wasm bundles. These
terms also applied to the previous binaries. Public dependency review now checks
the updated packages and exposed the missing license decision. The workflow
records **14 exact package/version exceptions** for libvips 1.3.4 and sharp 0.35.5
Windows/Wasm bundles. It does not allow LGPL globally, exempt vulnerabilities,
change severity/scopes, or disable license checks for other dependencies. The
action matches package names even when the PURL includes a version. The required
security regression separately checks the actual lockfile versions and licenses;
future versions or changed license metadata therefore require a new review.
Source-map-js is BSD-3-Clause.

The publication manifest/source archive contains project source and dependency
metadata, not node_modules or these native libraries. The production Worker uses
Cloudflare's Images binding, not a deployed Next server/native sharp library.
Sharp remains installed through Next's optional path and the Miniflare test/build
paths. Source-map-js is used through PostCSS/Tailwind during builds. This is an
exposure assessment from the dependency paths and Worker code, not a proof that
all possible inputs are safe; both affected inventories are patched.

Anyone redistributing these dependency binaries must retain the upstream license,
copyright and third-party notices, supply the corresponding library source under
the applicable LGPL terms, and preserve the recipient's ability to replace/relink
the libraries. Modifications to those libraries retain their license obligations;
the project's MIT license does not relicense them. Retain upstream bundled notices
rather than relying on this summary as a substitute. Sources:
[sharp installation/licensing](https://sharp.pixelplumbing.com/install/),
[sharp-libvips packaging and source](https://github.com/lovell/sharp-libvips), and
[LGPL v3 terms](https://www.gnu.org/licenses/lgpl-3.0.html).

## December 27 Sharp binary refresh

Reviewed Sharp 0.35.6 and sharp-libvips 1.3.5 against 0.35.5 and 1.3.4.
The project pins both Sharp and Miniflare’s Sharp override at 0.35.6, retaining
one binary family. Wrangler and Miniflare versions are not changed.

Compared old and new npm tarballs for all 27 lockfile entries, covering the
wrapper, macOS, glibc and musl Linux, Windows, FreeBSD/webcontainers wrappers,
and their shared Wasm binary. Every tarball matched its lockfile SHA-512
integrity value. Each package’s license expression and distributed
LICENSE/NOTICE/README files, where present, were unchanged. This includes
libvips README license tables and the Windows and Wasm notices. Registry
`gitHead` values matched the verified upstream release commits:
[Sharp 0.35.6](https://github.com/lovell/sharp/releases/tag/v0.35.6)
(`7fc8ce09e7ec0f57555ab6dec4f47a0a85a4dea7`) and
[sharp-libvips 1.3.5](https://github.com/lovell/sharp-libvips/releases/tag/v1.3.5)
(`2f980c03e4bdb18da89c4761bfd9828d6b4dd158`). The latter lists the revised
native library versions; it does not constitute a separate license decision
for binary redistribution.

The workflow still has the same 14 package-specific exceptions, with the exact
new versions enforced in the lockfile test. The general license allowlist,
vulnerability severity, and dependency scopes are unchanged. Existing
redistribution restrictions and upstream notices still apply. The public source
archive and Worker client must continue to exclude these dependency binaries.
Redistributing binaries or reviewing a different version or license is out of
scope for this update.

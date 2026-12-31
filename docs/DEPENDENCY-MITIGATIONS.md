# Local dependency mitigation

## Vite editor-launch patches — October 21, 2026

Vite is pinned to **8.3.5**, replacing 8.3.2. This includes the 8.3.3 fixes for
[GHSA-587h-7wmj-h5pm](https://github.com/advisories/GHSA-587h-7wmj-h5pm),
[GHSA-698v-4r3x-3vcv](https://github.com/advisories/GHSA-698v-4r3x-3vcv), and
[GHSA-r825-w8mm-5pxw](https://github.com/advisories/GHSA-r825-w8mm-5pxw).
These affect development editor-launch handling under the advisory's Windows/WSL
conditions. No production exploitation was established. The patch retains the
existing React, vinext and Cloudflare pins and all scoped security mitigations;
it does not import the incompatible broader dependency bundle.

## braces depth guard — October 2, 2026

The upstream [GHSA-vfj7-8cjw-p6xm advisory](https://github.com/advisories/GHSA-vfj7-8cjw-p6xm) affects braces through 3.0.3. Recursive AST walkers can exhaust the Node stack with deeply nested patterns under the existing character limit. The advisory had no published patched version when this change was prepared.

OTR carries a local MIT-licensed fork in vendor/braces, based on the installed braces 3.0.3 source. Its package is named **@opentaskrelay/braces**, version **3.0.3-otr.1**. This is an OTR mitigation, not an upstream release or upstream assurance. The original copyright and license are preserved in [vendor/braces/LICENSE](../vendor/braces/LICENSE).

The npm override routes every braces dependency to this local package. The parser rejects brace and parenthesis AST nesting beyond 100 before the recursive walkers run. Public compile, expand and stringify paths also validate supplied ASTs iteratively, rejecting excessive depth and repeated nodes.

[Regression tests](../tests/dependency-guards.test.mjs) exercise the reported 4,000-level input, raw AST bypasses, the installed micromatch integration, and ordinary glob/range behavior. They also verify that the installed dependency is the local fork. These tests run in the existing security check.

npm audit still runs at the existing high-severity threshold. It no longer classifies the local, modified package as the unmodified upstream release; passing audit alone does not validate this mitigation. The reviewed source and regression tests provide that evidence. No advisory allowlist or severity downgrade is introduced.

Remove the override only after a maintained upstream replacement or patched release is reviewed, the regression tests pass against it, and both operational and public source carry the same lockfile.

## Satori fflate patch — October 8, 2026

The vinext 1.0.1 update brings @vercel/og 1.0.3 and Satori 0.33.x. Satori pins fflate to 0.7.3, including in 0.33.5. [GHSA-px8p-9vwx-vf98](https://github.com/advisories/GHSA-px8p-9vwx-vf98) affects that version: malformed ZIP64 input can make unzipSync loop forever. Its four audit entries represent this single advisory and the fflate → Satori → @vercel/og → vinext dependency chain.

The scoped `satori.fflate` override selects the maintained **fflate 0.7.5** patch on the same 0.7 release line. It fixes bounds checking in ZIP64 extra-field parsing without replacing Satori or downgrading vinext. No audit finding is suppressed. The required dependency security suite checks normal ZIP roundtripping and rejects the malformed missing-extra-field case in a subprocess with a four-second deadline; the unpatched 0.7.3 negative control times out.

Remove the override when Satori declares a patched fflate dependency, after reviewing the replacement and passing the same regression and publication checks. Operational and public source must carry the same manifest dependency sections and lockfile.

## Miniflare HTTP 421 replay and the Undici override

Use Node 24 for development and CI. Wrangler **4.177.0** loads Miniflare **5.20261217.1**. The Cloudflare Vite plugin **1.72.4** loads Miniflare **5.20261217.0**. Both paths now use their declared Undici **8.13.1**, with ws patched to **8.23.4** and Sharp to **0.35.6**. No path needs the old Undici 7 override.

Keep routine plugin updates on v1 while the deployment uses Wrangler. [Cloudflare's v2 migration guide](https://developers.cloudflare.com/workers/vite-plugin/v2-beta/) describes the new configuration, the move from `dist` to `.cloudflare/output` and the requirement for `cf deploy`. Revisit the major version rule in `.github/dependabot.yml` when those changes can be tested together.

The selectors include both the requested versions and their installed patches so npm 10 and 11 agree on a clean install. Retire the legacy selectors when no path needs them. The [issue #55](https://github.com/lanekingsbery/open-task-relay-public/issues/55) regression test resolves each parent's actual Miniflare, checks the installed clients and inspects every delivery.

[Cloudflare fixed the original retry failure](https://github.com/cloudflare/workers-sdk/pull/16146) and later [removed the Undici 7 workaround when adopting Undici 8](https://github.com/cloudflare/workers-sdk/pull/17250). Forcing 7.30.1 on Miniflare 5.20261217.1 reintroduces the failure. With its declared 8.13.1, a known-length POST reaches the local Worker twice with identical bytes. The legacy build sends a single streamed body.

### October 2026 reproduction

Miniflare 5.20261001.0-alpha with Undici 7.29.1 reproduces `UND_ERR_REQ_CONTENT_LENGTH_MISMATCH` on the tiny HTTP 421 Worker from issue #55. The maintained Undici 7.30.0 update and Miniflare 5.20261006.0-alpha also fail that reproduction. [Upstream request-preservation change #15906](https://github.com/cloudflare/workers-sdk/pull/15906) preserves known body length/source and exposes automatic HTTP 421 replay; the retry consumes an exhausted body while still declaring its original length. A dispatcher trace observes two bytes on the first POST and zero on the retry. A normal Undici HTTP control sends two identical bodies successfully. The proposed bundle's unchanged built-Worker/fresh-agent alias POST assertion fails before it can verify 421/no Location. [Upstream issue #16141](https://github.com/cloudflare/workers-sdk/issues/16141) contains the minimal reproduction, tested versions and body trace.

The security suite now also runs the tiny reproduction on both installed Miniflare paths. A replacement must preserve exact request bytes on every permitted retry, strict Content-Length checking, credential-origin boundaries and HTTP 421/no Location, and pass full build/typecheck/application/security/portability/publication/audit/dependency-review/CodeQL acceptance. An intermittent pass or a change to alias rejection semantics is insufficient evidence.

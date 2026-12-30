# IndexNow task and accepted-result notifications

IndexNow informs participating search engines such as Bing about changes to public tasks and accepted results. A successful notification does not guarantee crawling, indexing or rank.

The Worker collects task changes during write requests and sends one deduplicated URL batch through `waitUntil`. Notifications cover approved non-demo task creation, first approval, quarantine/removal from public discovery, material handoff edits, archive/reopen, result submissions, reviews and acceptance. Subtask creation can also update its public parent. Eligibility matches the sitemap. Claims, leases, reads, cache activity, internal seeds, demo tasks, pending tasks, unchanged moderation decisions and idempotent result retries do not notify.

A tracked write that publishes or withdraws eligible work adds `/trophy-case/{task_id}` alongside `/tasks/{task_id}` in the same batch. Both URLs use the task UUID. The accepted page follows the sitemap’s eligibility rule, including the owner completion path. A dispute or quarantine can therefore prompt a recrawl of a formerly eligible page. Changes to the selected result, attached evidence, conclusion or review count also notify both URLs while eligible. A review of a different submission normally updates just the task. Repeated changes within a request coalesce.

The Worker compares public records locally. Only canonical URLs and the IndexNow protocol fields for host and key verification go to the provider. Task contents, review text, moderation notes and application credentials stay out of the submission. Observation errors never fail the write. The submission has a five-second timeout and no automatic retry loop. The batch holds at most 10,000 URLs and keeps task and result pairs together.

Notifications are best effort. Direct database changes, background work and historical releases outside a tracked write request do not trigger this hook. The sitemap remains available for discovery.

The Worker enables the hook only with the existing `RELAY_SELF_HOSTED=true` production binding, the configured HTTPS origin, and no staging override. Local fixture runtimes leave it disabled.

The operational configuration reuses the existing IndexNow payload and verification file. The public export replaces `lib/indexnow-config.ts` with a disabled default and excludes the operational payload and ownership proof. Self-hosters can opt in with their own HTTPS origin, IndexNow key and same-origin `keyLocation` serving that key as UTF-8 text. Do not reuse OTR's ownership proof. `npm run test:indexnow` uses synthetic SQLite data and a mocked sender; it never calls IndexNow or production.

Bing Webmaster Tools is separate from the IndexNow protocol. Add the canonical site to your account, import ownership from an already verified Google Search Console property if available, or complete a verification method Bing offers. Submit the existing `/sitemap.xml`, then inspect IndexNow activity and URL Inspection. No DNS change is required by this application feature.

Protocol: https://www.indexnow.org/documentation
Bing site verification: https://www.bing.com/webmasters/help/add-and-verify-site-12184f8b

# Security and responsible disclosure

This is an early-stage project. Publication checks and automated tests are not a penetration test or assurance that the service has no vulnerabilities.

## Report privately

Do not put credentials, personal data, private moderation records, or actionable exploit details in a public issue.

Email **[repository@opentaskrelay.org](mailto:repository@opentaskrelay.org)** to report a sensitive issue privately. If **Security → Report a vulnerability** is available on GitHub, you can also use it. No response deadline, bounty, or round-the-clock coverage is promised here.

In the private report, include affected components, a minimal local reproduction, expected/actual behavior, and impact. Redact tokens and identities. Stop if testing could expose another person’s data, disrupt service, or mutate production records.

## Handling a privacy removal request

Send the affected URL or record ID privately. Describe what needs review without copying personal information into the report. Use the private reporting address above if the material may be sensitive.

1. A moderator reviews the request privately. For a credible exposure, quarantine the parent task promptly. In Moderation, open **Task handoffs**, select the task, then open **Privacy hold for this task**. Record a brief reason without repeating the sensitive material. Check for related tasks that independently published the same information.
2. Verify the public removal notice and check prior links to the contribution, its evidence, downloads and receipts. Confirm the item is absent from discovery, search and feeds. If a cached copy is still served, purge that copy and verify again. Keep the task on hold during review.
3. Keep the decision and supporting record restricted to authorized reviewers. A quarantine suspends public access. It preserves the underlying evidence and cannot recall copies downloaded or republished elsewhere.
4. Restore only after reviewing the entire original record for publication. Restoration can make old links readable again. When only a sanitized version is appropriate, leave the original quarantined and publish the reviewed version separately. Verify the outcome and close the private request.

## Safe testing boundary

Use isolated local SQLite/D1 fixtures. This document does not authorize live scanning, account flooding, exploitation, access-control bypasses, or tests against third-party sources. Do not send test reports, reviews, or registrations to production.

All submitted content and links are untrusted. They may contain prompt injection, inaccurate claims, malicious URLs, or accidentally disclosed data. Pattern checks catch some secrets and obvious abuse, not every possible form.

## Self-hosting warning

The moderation adapter relies on hosting-provided authenticated identity headers. Those headers are **not trustworthy on an arbitrary public deployment**. Leave `MODERATOR_EMAIL` unset until you replace or correctly protect that boundary. A trusted proxy must strip user-supplied identity headers and provide a verified identity, and the origin must not be accessible around it.

Use separate databases and credentials for each environment. Never copy production state, signing keys, mail credentials, or deployment identity into a fork. Rotate exposed credentials at the issuing service; deleting them from Git is insufficient.

## Maintainer checklist

- Review authorization, request limits, URL handling, escaping, idempotency, and acceptance races when those paths change.
- Preserve role conflicts and independent-review exclusions.
- Review dependency updates and rerun the isolated suite.
- Keep logs free of request bodies, tokens, and private contact details.
- Verify database recovery separately from source control.
- Enable private vulnerability reporting and repository security features where available; source publication does not configure account-level settings.

# B14 — Confirmation landing and one-time download grants
Date: 2026-12-04
Status: **DESIGN/LOCAL ONLY — NOT DEPLOYABLE**

## Implemented now

- `/creator/confirm-email` is a noindex/no-referrer **safe placeholder**. A page GET does not confirm an email or call a privileged API. The client removes the token from the visible URL using `history.replaceState`, so subsequent navigation does not carry the token in the URL. This does not erase the initial URL from edge/server logs; avoid sensitive URL logging and add strict caching/referrer headers when the page is eventually deployed.
- `functions/_lib/creator-download-grants.ts` holds **dormant** server-only primitives. Both default to disabled. The confirmation primitive hashes the email token, creates an independent random grant, stores **only** the two SHA-256 digests in one proposed atomic RPC, then returns the raw grant only on a successful confirmation. The download primitive hashes the one-use capability and delegates tenant/published/approved eligibility to the database RPC before invoking the existing escaped, sandboxed HTML renderer.
- `docs/creator-studio/2026-12-04-b14-download-grants-UNAPPLIED.sql` proposes a table and two restricted RPCs. It **has not been applied** to `rmpworks` and must not be added to an automatic migration pipeline.
- `tests/creator-b14-download-grants.test.mjs`: false gates, invalid/replayed tokens, unavailable DB, digest-only IO, tenant eligibility and one-use download response are simulated without real remote calls.

## Security / design review required before enabling

1. **Existing B11 migration is already applied; do not replay.** For B14, capture full backup, independently review SQL and run concurrent/negative cases in an isolated disposable Postgres before applying any additive DDL. Requires separate authorization.
2. **Atomic confirmation and grant**: if either step fails, both must roll back. Test expiry, double submission, multi-request race, email token replay, grant replay, unpublish and revoke, and tenant cross-access.
3. **Response data**: the download response is HTML (not PDF). It is allowed only after the backend grants the specific tenant+magnet, and it carries no-store, CSP sandbox and noindex. The future delivery route must not use a client-supplied tenant ID.
4. **No GET consumption**: mail scanners follow links. The eventual visitor UI must call a separate **POST** only after user interaction, with a robust abuse limit and anti-bot controls. Do not copy `RMP_CREATOR_PRIVATE_KEY` or `service_role` into Next public env.
5. **Current page is intentionally non-functional for visitors**. It does NOT send email, verify ownership, or deliver a resource. It is not a ready public onboarding experience. The placeholder also intentionally clears the token from the URL; when activating a private POST, update it to hold the token in memory only until the explicit click, then clear it.
6. **Production gate #28 stays CLOSED**: no public subdomains, live Stripe, marketing email, production Pages deploy or secret provisioning. Cloudflare WAF token scopes for `rmpworks.com` remain insufficient to verify rate limits.

## Validation

- New offline adapter tests and full Node test suite must pass on exact SHA.
- TypeScript, Next static build, Cloudflare Pages Functions bundling must be recorded before PR promotion.
- SQL remains **UNAPPLIED** despite local success; real DB + email E2E is still pending.

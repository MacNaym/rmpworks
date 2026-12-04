# B13 — Lead magnet end-to-end readiness and next implementation gates
Date: 2026-12-04
Status: **offline/synthetic validation only; release remains closed**

## Target user journey
1. Creator saves and approves a checklist or mini-guide.
2. Creator reviews their site preview and explicitly publishes a tenant-scoped page.
3. Visitor opts in to receive that particular free resource, with consent and privacy notice recorded; no automatic marketing subscription.
4. App validates tenant, publication, approved magnet, anti-bot/rate limits and consent on the server.
5. The database atomically persists the pending lead, one-use email challenge digest, and AES-GCM-encrypted outbox event.
6. Resend sends a confirmation link with idempotent retry policy.
7. Visitor opens the link on `/creator/confirm-email?token=...`. Opening a link alone must not redeem it, because email scanners can prefetch URLs.
8. Visitor explicitly presses Confirm. A guarded public POST verifies and consumes the digest atomically once; disabled until rate limits, Turnstile, staging and privacy gates are met. Never embed an operator secret in browser code.
9. On successful confirmation, the server creates an independently scoped, time-limited download grant for **that verified lead + exact magnet + tenant**.
10. A server route validates the grant, current creator publication, magnet approval and tenant ownership before returning HTML/PDF with no-cache, sandbox CSP and noindex. No access to other tenants.
11. Creator sees the verified contact in their private dashboard. Marketing permission remains separate from delivery permission.

## Verified today in isolated test
`tests/creator-b13-synthetic-funnel-e2e.test.mjs` uses only synthetic IDs, `reader@example.com` and in-memory interceptors for **all** Supabase/Resend calls. It exercises:
- operator-only intake HTTP POST, snapshot/magnet checks and one atomic lead/outbox RPC;
- AES-GCM sealed outbox and token-digest non-disclosure in persisted payload;
- one-job dispatch with fake Resend response, lease validation, provider idempotency and ack;
- the one-use email token consumed by the existing confirmation RPC adapter, replay rejected;
- resource renderer denies delivery without verified email and an independent grant; cross-tenant access denied;
- incorrect operator key rejected without remote calls.

**Important:** the test **supplies a synthetic grant boolean** in its last step. It does NOT issue a real downloadable grant, and it does NOT exercise real Supabase RLS concurrency, Cloudflare WAF or email deliverability.

All **31 existing test files + this B13 file = 243/243 tests PASS** on a local detached worktree at commit `11af0515ac3bf69cd8f7ad963c3e16853a2a0a09` (Node 24.20.0). No remote network requests were made by the test.

## Current gaps before first invited creator can actually collect a lead
- **Missing confirmation landing route/page**: `verificationLink` generates `/creator/confirm-email?token=...`, but no corresponding visitor page is present in app/creator. The existing `/api/creator-private-confirm-email` is operator-only and MUST NOT be called by a visitor or exposed using a browser API key.
- **Missing public POST redemption contract** with safe user gesture, strict IP/tenant rate limits, fraud/error handling, no token in logs, no automatic GET redemption and safe token removal from URL/browser history.
- **Missing verified download-grant issuance/validation path** from DB eligibility. `renderVerifiedLeadMagnet` is a secure pure renderer but not an active visitor endpoint.
- **Public lead intake** with Turnstile verification and durable abuse controls is still separate from the operator-only B12 route.
- **Creator publish/unpublish lifecycle** and tenant-visible public resource page need private E2E tests; the existing editor approval explicitly does NOT publish.
- **Email + data-processing legal review**: UI consent version must be server-owned and delivery must never imply a marketing opt-in.
- **Cloudflare WAF verification blocker**: existing SentinelX integration token can view zone, but was denied read access to WAF rulesets. Cannot claim rate limits are configured.
- **Supabase migration gate**: B11 SQL applied historically. Do not replay. Any new grant tables/functions require a reviewed additive migration proposal, backup, read-only audit and explicit approval before applying to the production database.

## Implementation order
A. Add a private-first confirmation UI design with NO live redemption and a tested browser confirmation interaction contract.
B. Propose a minimal grant RPC + schema extension in an unapplied SQL file; review ownership/TTL/one-use semantics and recovery.
C. Implement deny-by-default public confirmation + download endpoints gated separately from the public rollout, with synthetic and real isolated staging tests.
D. Add Cloudflare durable WAF/rate-limit controls using least-privilege security authorization and server-side Turnstile validation.
E. Perform supervised, consenting pilot test with permitted email addresses, confirm resource download and owner CRM visibility.
F. Only then open release gate #28 explicitly. Stripe live, marketing blasts and public creator subdomains remain disabled until separately approved.

**DO NOT MERGE / DEPLOY / ACTIVATE from this document or the test alone.** No production SQL, mail, payment or public release was performed.

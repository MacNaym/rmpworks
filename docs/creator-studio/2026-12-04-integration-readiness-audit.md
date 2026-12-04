# RMP Works Creator Studio — Integration readiness audit
**Snapshot:** 2026-12-04. **Scope:** current GitHub repository state and documented validations; this document is NOT proof of live runtime readiness.

## What is already on `main`
- Creator onboarding/auth, pilot CRM, lead magnet drafts and guarded creator rendering.
- B4 release-gate offline suite, B6 core safeguards/tests, dormant B7 email confirmation and resource-delivery primitives. B7 integrated tests were reported **18/18 offline PASS** on 2026-11-24, not a live workflow.
- Public creator release gate must remain **CLOSED** (issue #28). No automated marketing or public form rollout.
- ShopShield privacy configuration is performed manually by the project owner. Do not silently integrate or activate it.

## Crucial infrastructure facts — do not repeat or undo
- **B11 consolidated SQL was ALREADY APPLIED on 2026-11-24** to Supabase project `rmpworks` (project ref documented in issue #71). Post-migration read-only audit confirmed `creator_public_lead_inbox` and `creator_confirmation_outbox` with RLS enabled, non-public grants and zero rows at that time. **Never replay the fresh-install migration**. Reverify current schema read-only before app wiring.
- A single controlled real Resend email was delivered and confirmed in both Gmail and Hostinger (issue #69). **Do not resend that smoke test**.
- A separate staging database is deliberately deferred in favor of the single Supabase project, per issue #55. This increases the need for precise read-only preflight, backup/recovery check and explicit approval for each future production DB change.
- Cloudflare production Pages already holds `RESEND_API_KEY` as a secret and `RMP_SUPABASE_URL`; B12.2 reports missing server-only Supabase credential, operator-trial secret, AES-256 key/key ID and private-trial switches. Do not record secret values in GitHub or logs.

## Proposed integration sequence (no live activation)
### I0 — Freeze and inventory
- [x] Record main-vs-draft distinction and current hard stops.
- [ ] Enumerate all open stacked PRs #55–#75, exact bases, modified files and merge conflicts.
- [ ] Confirm latest `main` build and existing offline tests on a clean checkout.
- [ ] Identify any duplicated functionality, scripts or stale docs between #55–#75.
- **Exit criterion:** single verified dependency graph; no blind or repeated stacked PR merges.

### I1 — Offline build and regression
- [ ] On an isolated worktree of latest stacked branch (#75), run the preflight introduced in B12.2, full relevant Node tests, `npm ci`, TypeScript noEmit and Next build. Record exact SHA, Node version, PASS/FAIL counts and any failures.
- [ ] Check Cloudflare Pages Functions bundling in a local build, not only mocked unit tests.
- [ ] Check no endpoint is publicly operational with all private trial gates disabled.
- **Exit criterion:** reproducible results with zero critical regressions.

### I2 — Database and secrets safety
- [ ] Resolve the Supabase account/project using Supabase Multi before querying; do not guess target.
- [ ] Read-only inspect actual B11 objects, functions, grants and RLS. Check migration ledger and expected schema vs code; **never reapply B11**.
- [ ] Verify and document recoverability using existing Supabase Multi workflow before any new DDL or data mutation.
- [ ] Review private-trial secret names, operator key validation, AES key handling/rotation, minimum privileges and Cloudflare binding inventory without viewing secret plaintext.
- **Exit criterion:** no missing runtime prerequisites, no unauthorized production modifications.

### I3 — Restricted end-to-end funnel
- [ ] Integrate code only through reviewed non-deploying PRs after resolving stacked dependencies.
- [ ] Run one operator-controlled test using approved synthetic/consenting email addresses: gated lead intake -> atomic digest/outbox -> provider dispatch -> single-use confirmation -> authorized resource.
- [ ] Prove replay/duplicate, expired token, denied access, tenant A/B isolation, throttle and error recovery. Restrict retries to avoid duplicate sends.
- [ ] Audit consent version, delivery-only vs marketing opt-in, retention, DSAR, ShopShield manual setup.
- **Exit criterion:** recorded evidence on actual runtime, private-trial flags disabled again, zero public exposure.

### I4 — Creator site, monetization and pilot
- [ ] Tenant-specific host routing/subdomains, publish/unpublish and rollback, mobile/accessibility.
- [ ] Server-side entitlements and atomic usage counters for Free/Pro/Pro Plus and standalone tools.
- [ ] Stripe **test mode** subscriptions/trial/webhooks, upgrades, renewals and cancellation without double charging.
- [ ] Pro video optimizer MVP and lead magnet resources complete enough for a real creator.
- [ ] 3–5 controlled creator pilot accounts; support, monitoring, data lifecycle and release checklist.
- **Exit criterion:** explicit project-owner approval at issue #28 before any public creator site, lead form or Stripe live launch.

## Explicit non-goals
No B2B sponsor marketplace, advanced Pro Plus analytics, AI-heavy pipeline expansion, automatic ShopShield activation, unsanctioned marketing email, production DB replay or live billing changes in this audit batch.

## Source of truth / important open draft PRs
- #28 public release approval gate.
- #42 old B4–B10 roadmap (historical, not authoritative for newer B11 application).
- #55–#57 schema + one-time token issuance; #58–#67 outbox and SMTP experiments.
- #68–#70 Resend and outbox integration; #69 real controlled mail validation.
- #71–#72 PostgreSQL schema production application and concurrency proof.
- #73 dormant B12 lead confirmation workflow (44/44 offline reported).
- #74 private Pages Functions routes (57/57 offline reported).
- #75 static preflight, local key draft generator and environment inventory (**unverified local build/tests in issue at audit time**).


## I0 first-pass changed-file inventory (2026-12-04)
GitHub PR changed-file metadata was inspected for #55–#75. Important runtime entry points and families:

| PRs | Main code family | Integration treatment |
| --- | --- | --- |
| #55–#57 | `creator-token-consumer.ts`, `creator-token-issuer.ts`, `creator-atomic-lead-challenge.ts` | Historical SQL proposal plus token issuance; verify against **already applied** B11 schema |
| #58–#60 | `creator-mail-outbox.ts`, `creator-outbox-db.ts`, `creator-outbox-worker.ts` | Durable encrypted outbox; #59 and #60 both touch DB adapter, review source diffs before combining |
| #61–#67 | Hostinger SMTP session, Cloudflare channel and isolated diagnostics | Optional investigation path. **Do not accidentally deploy diagnostics** into public Pages; Resend is already proven for one controlled email |
| #68–#70 | `creator-resend-http-transport.ts`, `creator-resend-outbox-dispatch.ts`, one-shot mail script | Preferred candidate delivery route; do not rerun the previous one-shot smoke test |
| #71–#72 | PostgreSQL validation scripts and production-applied B11 migration | Review actual current SQL/grants read-only; **no migration replay** |
| #73 | `creator-lead-workflow.ts` | Private server-only workflow, not publicly wired |
| #74 | Three `functions/api/creator-private-*.ts` routes + route guards | Potential network-facing attack surface; verify URL reachability, binding, origin/operator authentication, rate limiting, and fail-closed behavior before any deploy |
| #75 | `check-b12-2-private-pages.mjs`, key generator, tsconfig and ignored local secret drafts | Execute safe static preflight/build on the exact branch SHA; don't generate or copy secrets unless needed and explicitly approved |

**Dependency conclusion:** #55–#75 are stacked changes with overlapping source; merging each PR blindly is unsafe. First obtain a clean composite diff and test it separately. The owner has authorized work on the project, **not** opening public endpoints or production credential provisioning. The SMTP diagnostic branch is not part of the minimum Resend-based pilot funnel unless a new technical need is demonstrated.

## Important distinction
Offline PASS != actual Cloudflare runtime PASS; applied DB migration != activated public site; delivered single controlled email != general-purpose creator email delivery. This audit introduces documentation only and authorizes no release.

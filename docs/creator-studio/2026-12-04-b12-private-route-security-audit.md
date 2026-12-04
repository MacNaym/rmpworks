# RMP Works B12 private endpoint audit — 2026-12-04

Status: **private trial only**. This document does not approve any public activation.

## Examined entrypoints
- `functions/api/creator-private-lead-intake.ts`
- `functions/api/creator-private-confirm-email.ts`
- `functions/api/creator-private-outbox-dispatch.ts`
- `functions/_lib/creator-private-route-guards.ts`
- `functions/_lib/creator-lead-workflow.ts`
- `tests/creator-private-pages-routes.test.mjs`

## Validated offline
- All three POST handlers call `privateAuthorized` before body parsing or remote provider access, require HTTPS and same-origin on allowlisted hosts, and require server-side operator key and `RMP_CREATOR_PRIVATE_TRIAL=true`.
- Independent server flags restrict intake, confirmation, and dispatch. GET redemption and dispatch reject access.
- Browser CORS is not enabled. Authentication is not based on cookies; this is a private **operator** API, not public creator authentication.
- Confirmation token redemption uses a digest-based server-side RPC and responds without disclosing token existence.
- Lead + encrypted outbox creation is atomic in the database design and verifies creator publication and an approved magnet. This check is not a replacement for full preview/runtime E2E validation.
- `readJson` now reads via a bounded byte stream rather than `Request.text()`, rejects oversized bodies before buffering, denies unsupported encodings and invalid UTF-8. B12.5 adds negative regressions.

## Remaining security and operational gates before any private live trial
1. **Network rate limits are not implemented at the private route.** Keep it operator-only and disabled. Before enabling, apply and verify a durable Cloudflare zone/account-side rate limiter per endpoint/IP and per operator; validate 429 behavior. A stateless per-isolate counter is **not** sufficient.
2. **Secret scope:** one operator bearer currently covers all three actions; action-specific server gates restrict actions, but for ongoing operation prefer separately rotated credentials and an independent dispatch credential. Provision securely, never in public client code or repository.
3. **Host integrity:** Cloudflare Pages deployment must pin trusted production/preview hosts and route configuration. Verify preview host claims against Cloudflare-issued domains, no alternative vanity host or redirect bypass. Ensure no WAF bypass.
4. **Credential failure:** real tests must cover missing/stale/rotated operator key, Supabase service key, AES key ID/key and Resend secret, without emitting tokens, emails or recipient details in logs.
5. **No abusive message dispatch:** verify one-job operator dispatch, provider idempotency, ambiguous provider retry handling, expired-token refusal, and concurrent dispatcher safety against the real B11 schema.
6. **Consent authenticity:** intake currently accepts `privacy_version`, `delivery_consent_text`, and `marketing_opt_in` from the submitted body. These are **not independently trustworthy as proof of consent**. Before any public form, capture consent UI/version on the server and store verifiable timestamp, policy version and source, keeping delivery consent separate from marketing opt-in.
7. **Public rollout is a separate product:** browser-facing intake requires server-validated Turnstile/honeypot, rate limits, privacy notices, consent, tenant isolation, and authorized delivery. Do not equate these operator-only endpoints with an approved public funnel.
8. **Operational safety:** require recovery/rollback and backup evidence, credentials bound server-side only, and real runtime negative-case tests. No production Pages deployment or live email dispatch without approval.

## Local validation matrix
- `node scripts/check-b12-2-private-pages.mjs`
- `node --experimental-strip-types --test tests/creator-private-pages-routes.test.mjs tests/creator-lead-workflow.test.mjs tests/creator-resend-outbox-dispatch.test.mjs tests/creator-resend-http-transport.test.mjs tests/creator-outbox-worker.test.mjs tests/creator-mail-outbox.test.mjs`
- `npm ci --no-audit --no-fund`
- `npx tsc --noEmit`
- `npm run build`
- `npx --yes wrangler@latest pages functions build functions --outdir .wrangler-b12-local --output-routes-path .wrangler-b12-local/_routes.json --compatibility-date 2026-12-04`

**Known state at the time of this document:** On the B12.5 clean worktree, structural preflight and **74/74** Node tests passed. TypeScript/Next/Wrangler rebuild is separate and must be explicitly recorded before claiming success.

## Global release constraints
Release gate #28 stays **CLOSED**. Supabase B11 migration was applied on 2026-11-24: never replay. ShopShield remains manually configured by project owner. Stripe live, public subdomains and marketing emails must stay disabled.

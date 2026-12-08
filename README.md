# CampusFix — zero-cost campus maintenance

This README's Supabase, Netlify, email verification and Clerk setup below describes the **historical implementation**, not the approved CampusFix 2.0 architecture. The 2.0 migration is in progress and is **not complete**: application routes still depend on legacy services and no records have been migrated to the new PostgreSQL database. See [the migration status report](docs/CAMPUSFIX-2.0-MIGRATION-STATUS.md) and [the existing implementation audit](docs/EXISTING-IMPLEMENTATION-AUDIT-2026-12-04.md) before running or deploying this application.

**Recommended hosting shape:** deploy this single Next.js application to Vercel; its API routes are the backend, so a second application server is not needed. Use Supabase for PostgreSQL and private evidence storage. Netlify files and provider notes below are historical. This checkout is not cut over yet: the app database still targets local PostgreSQL and existing hosted data has not been reconciled. Do not deploy to production until the migration gates in the status report pass.

For current repairs and evidence, read [CAMPUS_FIX_ULTIMATE_PRE_MOBILE_AUDIT.md](CAMPUS_FIX_ULTIMATE_PRE_MOBILE_AUDIT.md). Historical reports do not establish current live acceptance.

Read [the delivery and cost audit](docs/ZERO-COST-DELIVERY.md) and [the exact setup / cutover guide](docs/ZERO-COST-SETUP.md). Existing rollout/voice documents are historical and do not authorize paid integrations for this edition.

## Run

Use Node 22+, `npm ci`, then `npm run dev`. On this Windows workspace, `start-local.ps1` locates the existing portable runtime. For deployment variable names, see `.env.example`; do not put secrets in GitHub. Student email delivery requires an authorized SMTP sender configured privately in Supabase; keep readiness false until actual delivery succeeds.

## Implemented

- Exact `@nitp.ac.in` student email-link verification and first-password setup; Admin-issued expiring single-use Staff invitations, backend role routing and provider email recovery. Current student eligibility checks verified college-domain ownership, not enrollment-roster membership.
- Deterministic English/Hindi/Hinglish smart triage, conservative issue grouping, group assignment/completion and independent reporter verification.
- Camera/gallery uploads, browser compression, server image sanitization, private signed access, atomic storage budget and verified-resolution deletion/retries.
- Hostel archive/restore guards, room/block/floor administration, resident reassignment, storage dashboard and in-app notifications.
- Responsive navigation, PWA public-only offline cache, update controls and encrypted operator exports.

The backend is real; no demo account, client-side authorization substitute or simulated provider success is included. Local private-screen tests use explicit test-only fixtures. Real hosted acceptance is still required.

## Verify

```text
npm test
npm run typecheck
npm run lint
npm run build
npm run test:browser:next
npm run benchmark:database
```

`npm run test:browser:next` starts the actual production Next.js server and checks public/auth screens at six viewport widths, invalid-login/signup feedback, and unauthenticated role-route redirects. API fixtures are intercepted only in the Playwright context. It does not verify authenticated dashboards, physical camera hardware, or hosted Supabase storage; those require a dedicated authenticated test environment.

Supporting 10,000 registered accounts is a bounded planning objective. Local SQL benchmarks do not establish simultaneous capacity. Free-plan exhaustion pauses/restricts service; no paid upgrade is permitted. Keep a direct campus reporting channel available.

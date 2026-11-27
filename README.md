# CampusFix — zero-cost campus maintenance

Next.js 16 / React 19 with Supabase Free PostgreSQL, Auth and private Storage. Netlify Free deployment configuration is included. No paid inference, SMS, voice or email service is selected; old Twilio delivery paths are blocked even if credentials are present.

For current repairs and evidence, read [CAMPUS_FIX_ULTIMATE_PRE_MOBILE_AUDIT.md](CAMPUS_FIX_ULTIMATE_PRE_MOBILE_AUDIT.md). Historical reports do not establish current live acceptance.

Read [the delivery and cost audit](docs/ZERO-COST-DELIVERY.md) and [the exact setup / cutover guide](docs/ZERO-COST-SETUP.md). Existing rollout/voice documents are historical and do not authorize paid integrations for this edition.

## Run

Use Node 22+, `npm ci`, then `npm run dev`. On this Windows workspace, `start-local.ps1` locates the existing portable runtime. Use `.env.zero-cost.example` for required Supabase values without overwriting existing credentials. Supabase is the only active authentication provider. Student email delivery requires an authorized SMTP sender configured privately in Supabase; keep readiness false until actual delivery succeeds.

## Implemented

- Exact `@nitp.ac.in` student email-link verification and first-password setup, without a roster requirement; Admin-issued expiring single-use Staff invitations, backend role routing and assisted recovery.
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
npm run benchmark:database
```

`tests/zero-cost-browser.mjs` exercises mobile screens and image compression against `npm run test:ui:serve` using isolated browser fixtures. It does not verify physical-camera hardware or hosted Supabase storage.

Supporting 10,000 registered accounts is a bounded planning objective. Local SQL benchmarks do not establish simultaneous capacity. Free-plan exhaustion pauses/restricts service; no paid upgrade is permitted. Keep a direct campus reporting channel available.

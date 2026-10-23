# Campus Fix v1.0.0-rc.1 — release checklist

**Decision: NOT READY.** Date: 23 October 2026. This is a verified local release candidate, not an approved pilot, deployment or native build. No production website deployment or paid service activation occurred.

## Release provenance

The folder originally had no Git history. Preserved source checkpoint: `../.safety/release-before-v1.0.0-rc.1/` (excluded dependencies, build output, environment secrets, logs and test artifacts). Created local branch `release/v1.0.0-rc.1`; baseline commit `c97433a` records the previously verified implementation. No remote configured; no files pushed. Previous known working evidence: 150 automated tests, production build, hosted migration 013 and mobile fixture/PWA tests in the final QA report. It was not a fully accepted live release.

Package/lock version and authenticated workspace footer identify `1.0.0-rc.1`. No migration was added by this release-candidate step. Current schema remains `202610230013`, complaint cursor version 2. Preserve environment separately; credentials are not in the checkpoint/commit.

## Gates

| Gate | Status | Actual evidence / missing prerequisite |
|---|---|---|
| Existing Admin login/session | PASS | Real Admin dashboard/reload/logout verified earlier; not rerun with a password this turn |
| Student registration | BLOCKED | Owner confirms latest college verification link opens password setup. General delivery readiness flag remains false; real password completion acceptance pending |
| Student login/reopen/recovery | BLOCKED | Automated security tests pass; owner password sign-in, browser reopen and real recovery not confirmed |
| Staff invitation | BLOCKED | Automated invitation/authorization checks; hosted staff_invites count 0, no nominated real recipient |
| Staff login | BLOCKED | Hosted staff profiles count 0; no real staff activation/session test |
| Hosted migrations | PASS | 24 migrations through 013 previously reconciled; fresh read-only audit finds profiles, floors, rooms and other application tables available |
| Complaint submission | BLOCKED | Route/DB/browser fixture tests pass; hosted room count 0 prevents valid live submissions under the new required-location contract |
| Photo upload | BLOCKED | Compression/upload handler tests pass; private bucket confirmed previously; physical-camera → real report lifecycle pending |
| Admin Overview data and image viewer | PASS | Actual components exercised with synthetic API/image fixture, six widths; not proof of a new hosted photo appearing |
| Backend dates / IST display | PASS | Immutable insertion timestamp test, explicit Asia/Kolkata display; fixture 04:30 UTC shows 10:00 IST |
| Newest-first complaints / notifications | PASS | Backend stable descending timestamp/id order, pagination tests; notification order independent |
| Eight physical floors / invalid combination rejection | PASS | Hosted 16 floors / 2 hostels; constraints and trigger tests; records preserved |
| Actual room-floor inventory | BLOCKED | Owner supplied Aryabhatta 327. Exact floor and Ground–7 versus 1–8 convention unconfirmed; no fabricated rooms added |
| Staff/student API isolation | PASS | Regression/API/RLS tests, private-photo owner test and unrelated-staff rejection |
| Mobile viewport layout | PASS | 320, 360, 390, 430, 768, 1280; Admin overview, storage, activation, rooms, issues, hostels and student creation; `release-browser.log`, `zero-cost-browser.json` |
| Complete phone keyboard/touch/menu lifecycle | NOT TESTED | Desktop Chromium viewports are not physical Android/iOS devices; broader role navigation uses existing tests |
| Critical security review | PASS | No known critical flaw found within tested scope; 150 regression tests and configured-secret scan. Not a penetration-test certification |
| Production build | PASS | Release gate ran successfully, `test-results/release/build.log` |
| Regression suite | PASS | 150 tests / zero failures, `test-results/release/regression.log` |
| Public PWA manifest/assets/offline/cache | PASS | Release production server 3108; `release-pwa.log`, `mobile-production.json`; only public offline assets cached |
| Android/iPhone home-screen installation | NOT TESTED | No verified public HTTPS origin or authorized physical-device session |
| Local moderate traffic | PASS | 20/50/100 concurrent unauthorized requests, all expected 401; timings in `mobile-production.json` |
| Real login/upload/dashboard throughput and 10k capacity | NOT TESTED | No hosted stress test, provider quota test or authenticated load benchmark; no 10k simultaneous-user claim |
| Public-page performance | PASS | Measured local production `/` and `/login`, seven samples each; `test-results/overhaul/release-candidate.json` and `release-performance.log`. Public route-transition median 112 ms; no authenticated login or phone-speed claim |
| Record preservation | PASS | Fresh audit and comparator: all 45 prior rows/fields retained, 13 Auth identities retained, 5 profiles, 5 reports, 10 history rows, 14 notifications |
| Git/checkpoint/rollback | PASS | Local repository, branch and baseline; `git fsck --no-reflogs` passes; rollback instructions below |
| Local automatic test/build gate | PASS | `npm run release:check`; version consistency checked; stops on first failing stage |
| Hosted CI / preview deployment | BLOCKED | `.github/workflows/release-check.yml` prepared, not remotely executed; no remote/preview host connected |
| Production release approval | BLOCKED | Live gates unresolved; no automatic deployment job exists |
| Android project/APK | BLOCKED | Dynamic server/cookie architecture needs a separate supported mobile client; Android tooling absent in checked locations; packaging gate fails |
| iOS project/IPA | BLOCKED | Windows without Mac/Xcode; same architecture/live gates; no compilation claim |

Evidence files are local and ignored by Git because test/audit outputs may contain private operational data. Review logs before sharing. The fresh hosted audit is a read-only nontransactional row export, not a full backup of auth passwords or storage bytes.

Unrelated pre-existing documentation and utility files remain untracked and preserved; no clean-worktree claim is made. The source checkpoint preserves these as well. Only reviewed application, configuration, regression and release files were staged. Browser reproduction: start `tests/ui-harness.mjs` with `UI_TEST_PORT=3107`, then run `node tests/zero-cost-browser.mjs`; it uses explicit synthetic fixtures and never signs into production. For production PWA checks, start the built Next server on 3108 and run `tests/mobile-production.mjs` with `TEST_BASE_URL=http://localhost:3108`.

## Runtime / release dependencies

Node 22, locked npm dependencies, Next server runtime; active Supabase Auth (Clerk is explicitly retired by `lib/auth-provider.ts`), configured Supabase URL/public key and server-only service-role key. APP_URL must match the chosen HTTPS deployment, with corresponding Supabase allowed redirects. Approved email delivery and its readiness flag require real acceptance; verification cannot be bypassed. No roster approval is required.

Existing `netlify.toml` defines a Next build and private API/no-cache-worker headers. Its presence does not verify an active Netlify site or available quota. Existing free-tier storage and application quota controls remain; text-only reporting is available when uploads are refused, after a real room is configured. Monitor provider usage before any pilot; do not enable billing automatically.

## Rollback and recovery

1. Stop rollout if a gate fails; keep the current website and all user records intact. Capture redacted error codes/version and retain the failing build logs.
2. For code rollback, create a separate checkout: `git worktree add ../campusfix-rollback c97433a`. Run `npm ci`, securely provision the existing environment without committing it, then `npm run build`. Test that checkout before switching a host. Do not use destructive reset/clean on the active folder.
3. Baseline `c97433a` is compatible with schema 013. Keep additive database migrations installed. Do not drop floors, undo Auth policies, reset Supabase or restore old data over new reports as a code rollback.
4. If real DB repair becomes necessary, obtain a current proper provider backup and validate a forward repair in isolation. Existing row exports alone cannot recover password hashes or photo bytes.
5. When an actual hosting deployment is connected, preserve its previous successful deployment ID and environment settings. Redeploy/reselect only the tested compatible build. That hosting rollback has not been executed here.
6. PWA updates remain user-activated; uploading/submitting forms block activation, unsaved work prompts before reload. Native binary changes would need a new binary, not a hosted web refresh.

## Exact live acceptance still needed

Owner: confirm Aryabhatta room 327's floor and actual numbering, then configure authorized real room records. Complete college password save → logout → password login → refresh/reopen → recovery without sharing credentials. Nominate an authorized staff test account and complete its invitation. With those real accounts, submit one authorized complaint/photo, check Admin evidence and timestamps, assign scoped staff, progress work, verify as student and check evidence cleanup. Record IDs privately and mark results only after observation. Test phone installation/camera on the approved HTTPS preview. Until then: **NOT READY**.

For workflow configuration references: [official checkout action](https://github.com/actions/checkout) and [Node setup action](https://github.com/actions/setup-node). CI has read-only repository permissions and no deployment or database-secret steps; enable it only within available free usage.

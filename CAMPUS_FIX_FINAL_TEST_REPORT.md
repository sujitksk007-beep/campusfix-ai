# Campus Fix — final end-to-end test and pilot preparation

Date: 24 October 2026. Candidate: v1.0.0-rc.1 plus email-only signup repair.

**Release recommendation: NOT READY. Previous signup task is not complete. No pilot or production rollout activated.**

## Reproduced root causes

1. Actual `POST http://localhost:3000/api/auth/register` with the authorized college mailbox returns **503**: “Email verification is awaiting college-approved email delivery setup.” Evidence: `test-results/pilot-registration.json`. The request reaches the hosted rate limiter but stops at `lib/nitp-policy.ts::requireEmailDelivery` before the provider email call. This is not the earlier missing-migration error.
2. Live provider settings and dashboard: **Supabase Auth** is active, Google disabled, email enabled, signups enabled, Confirm email OFF, custom SMTP OFF. The user's assumption that Clerk email signup was repaired is incorrect. Clerk is installed but explicitly retired by `lib/auth-provider.ts`. No provider migration was performed.
3. Hosted data has **zero configured rooms**, zero Staff profiles and zero invitations. There are 2 hostels and 16 floor records, but no valid selectable live room. Aryabhatta room 327's actual floor/numbering remains unconfirmed. No room numbers or staff identities were invented.
4. No physical Android/iOS device or verified public HTTPS deployment is available for complete phone acceptance. Localhost is not a phone deployment URL.

## Critical test ledger

| Test | Status | Evidence and scope |
|---|---|---|
| Previous signup task complete | FAIL | Real registration 503; delivery/provider prerequisites unresolved |
| Broken Google option removed | PASS | `components/CollegeLogin.tsx`; browser checks confirm no Google button |
| Exact college domain enforcement | PASS | Automated policy tests and actual Gmail rejection on local API; subdomain/lookalike tests |
| New student verification email | BLOCKED | Registration 503 occurs before sending; SMTP not configured. No fresh delivery claimed |
| Verification-link callback | PASS | Earlier owner confirmed latest link opens password setup; automated callback tests. Not a fresh end-to-end run |
| First password enrollment | BLOCKED | Authenticated provider enrollment and storage-confirmation tests pass; owner completion not observed |
| Returning student password login / reopen / logout | BLOCKED | No user-controlled real credential test completed; no passwords requested or fabricated |
| Password recovery | BLOCKED | Same delivery gate; UI and automated recovery tests only |
| Existing Admin session/dashboard/reload/logout | PASS | Previously observed real Admin session; fresh result recorded separately below when available. Does not prove password sign-in |
| Admin password login | NOT TESTED | Provider-session test does not enter an Admin password |
| Admin-created Staff invitation and activation | BLOCKED | No authorized Staff recipient supplied; zero live invitations/profiles |
| Staff login/session | BLOCKED | No authorized Staff account |
| Backend role authorization | PASS | 150-test regression includes student isolation, staff scope, protected admin operations and RLS |
| Supabase identity mapping | PASS | Fresh audit: all profile UUID/email pairs match provider identities. No separate Clerk mapping migration needed for active provider |
| Hosted migrations | PASS | Fresh `pilot-migrations.log`: all 24 local/remote versions match through 013 |
| DB connection and evidence privacy | PASS | `pilot-storage.log`: required table probes succeed, evidence bucket exists and is private |
| Hostel-floor constraints | PASS | Exactly eight floors, invalid combinations rejected in DB/API tests; hosted count 16/2 |
| Real room mapping | BLOCKED | Hosted rooms count 0; operator must supply verified mapping |
| Real student complaint/photo submission | BLOCKED | Missing completed student acceptance and real room; no synthetic production complaint created |
| Real saved image/location/timestamp association | BLOCKED | Cannot assert new hosted submission results; automated route/database tests pass |
| Admin thumbnail/full preview | PASS | Actual component rendered test-fixture image and dialog at six widths in prior browser run; fresh live complaint observation BLOCKED |
| Automatic arrival in Admin / staff / student | BLOCKED | Live lifecycle not executed; configured bounded polling is not proof of delivery |
| IST timestamps/newest-first pagination | PASS | DB timestamps, stable created_at/id ordering and IST rendering tests; no invented real timestamps |
| Notification chronological ordering | PASS | Descending event timestamp/id implementation and regression coverage; live multi-role notification delivery BLOCKED |
| Staff assignment and status changes | BLOCKED | No real Staff account; fixture authorization/transitions tests pass |
| Real resolution and photo cleanup | BLOCKED | No test report reached verified resolution. No existing evidence deleted |
| Quota/text-only fallback/idempotency | PASS | Existing quota, upload, retry and duplicate-request tests; no deliberate live quota exhaustion |
| Private image cross-account restrictions | PASS | Owner signing/no-store and unrelated student/staff rejection tests; no fresh cross-account live-photo test |
| Responsive auth UI | PASS | Previous actual-page 320/390/1280 run; current rerun `pilot-auth-browser.log` recorded below |
| Full mobile layout | PASS | Prior fixture widths 320/360/390/430/768/1280; six admin pages plus student form; not physical-device testing |
| PWA manifest/offline/private cache | PASS | Prior production-browser test `release-pwa.log`; no private response caching |
| Real camera, keyboard, install and phone session | NOT TESTED | No authorized physical device or HTTPS pilot origin |
| Update detection / in-progress refresh guard | PASS | Existing implementation/production PWA checks; physical/multi-tab interruption test NOT TESTED |
| Build and typecheck | PASS | Signup repair `signup-checks.log`: regression PASS/build PASS; `signup-types.log` empty with completed check |
| Query/pagination performance | PASS | Local bounded list/query tests and public route benchmark; not hosted authenticated load capacity |
| 5–10-person workload | NOT TESTED | No live pilot started; no 10,000 simultaneous-user capacity claim |

Latest fresh audit retains 5 profiles, 13 Auth identities, 5 complaints, 10 history records, 14 notifications, 1 attachment and 16 floors. Inspection did not reset or remove records. Registration probe can update the rate-limit row. Audit exports are nontransactional application exports, not full Auth/password/storage backups.

## Fixes and scope

Fresh Admin retest **PASS**: `pilot-admin-retest.log` verifies real existing Admin provider session, hosted dashboard, refresh persistence, API validation, logout and subsequent protected API 401. The session used an owner-authorized provider-issued link in memory; it did not test password entry or student email delivery. Initial attempt reached the dashboard but a development overlay intercepted logout. Server logs identified an empty image `src` in `components/ComplaintPhoto.tsx`; fixed the dialog to render an image only when a valid URL is present and to show a graceful loading/error fallback otherwise. Typecheck passed (`pilot-types.log`). Current actual-page auth tests passed at 320/390/1280 (`pilot-auth-browser.log`). Post-fix production build evidence: `pilot-build.log`.

Previous safe repair changed `components/CollegeLogin.tsx` to remove Google from signup/login and make college email primary; `tests/nitp-browser.mjs` verifies its absence and invalid-domain rejection. `scripts/check-signup-provider.mjs` records only nonsecret configuration. That repair passed 150 regression tests, 10 focused tests and build/typecheck. This pilot audit adds evidence and this report; it does not hide delivery errors, change identities, enable billing or weaken verification. Local server was restarted after port 3000 was found stopped.

## Pilot approval package — prepared, not activated

Proposed cohort: 5–10 owner-nominated consenting students with distinct official college mailboxes, the existing Admin, and owner-nominated Staff covering the selected hostel/department. Do not invite unspecified addresses. Keep roster/contact details private; pilot roster is a testing list, not a signup eligibility gate.

Before approval:

1. Provider choice RESOLVED: owner explicitly requires retaining Supabase and prohibits Clerk migration. Latest targeted follow-up is `CAMPUS_FIX_UNBLOCK_REPORT.md`.
2. Configure authorized zero-cost SMTP or an approved institutional relay, correct Confirm email and callback settings, test an actual delivered link, then enable the delivery readiness flag. Password entry/setup remains with the account owner; never share passwords or links in chat.
3. Confirm actual floor numbering and room mapping; import only real selected rooms. Nominate Staff email and allowed hostel/department. Complete invitation and student password-login/recovery acceptance.
4. Identify existing HTTPS preview hosting and permitted Auth redirect origins. Verify free usage limits; no billing/paid plan. Test Android Chrome and iPhone Safari using the exact preview origin.
5. Record one authorized test report ID privately. Student captures evidence → submits → checks history; Admin verifies all fields/photo/IST/newest order → assigns; scoped Staff progresses work → resolves; student verifies closure. Check photo cleanup only after verified closure and retention policy eligibility.
6. Capture account-role outcomes, timestamps, device/browser, request IDs, errors and private screenshot references. Recheck duplicate retry, offline recovery, session refresh/logout and other-student/other-hostel denial.

Owner approval is required only after these results are concrete and the release checklist no longer has critical blockers. Pilot duration proposal: 48 hours, one hostel initially, gradual cohort onboarding; check free quota and errors before increasing users. Stop on account isolation failure, lost evidence/report, persistent auth failures or quota exhaustion. Preserve all reports and use the compatible source rollback in `CAMPUS_FIX_RELEASE_CHECKLIST.md`; never reset the hosted DB. No native APK/IPA exists, and this plan does not authorize deployment.

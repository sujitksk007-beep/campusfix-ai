# Campus Fix final QA — 23 October 2026

Release decision: **BLOCKED for native packaging and general student rollout.** Web improvements are implemented and migration 013 is hosted. A real student password-login test, real room configuration and the complete hosted complaint/photo/staff lifecycle remain required. No APK, IPA or native project was generated, and no paid service was activated.

## Actual architecture

- Next.js 16.3.4 App Router, React 19, TypeScript; 38 server API route files, server authentication, cookies and proxy. Existing CSS and Lucide UI.
- Active identity provider: Supabase Auth with server-enforced institutional verification and role checks. Clerk remains installed for historical compatibility; it is not the active mobile identity provider. Do not introduce another identity store.
- Hosted Supabase PostgreSQL, RLS and private `complaint-evidence` bucket. Server service-role operations remain behind authenticated/role-scoped routes. Browser receives no service key.
- Website runs locally at http://localhost:3000. A separate local production build was tested on port 3106. No public HTTPS web deployment was verified or published in this task.
- PWA manifest, 192/512 PNG icons, standalone display, Apple home-screen metadata, offline page, network banner and service worker. Cache contains only public offline assets. No offline complaint queue.

## Quality gates and evidence

PASS means the specific evidence below passed; fixture tests are not real-account or real-device tests.

| Feature | Status | Evidence / limitation |
|---|---|---|
| Production compilation and TypeScript | PASS | `test-results/mobile-build.log`; `node node_modules/next/dist/bin/next build` |
| Automated security/workflow/database regression | PASS | 150 tests, zero failures; `test-results/mobile-tests.log`; sequential `node --test --test-concurrency=1 tests/*.test.mjs` |
| Configured server secrets in client build | PASS | `mobile-client-security.json`: 39 public build files scanned; no configured Supabase service-role, Clerk secret or Twilio auth-token values found. Exact-value scan, not exhaustive audit |
| Hosted migration consistency | PASS | All 24 local/remote migrations match through 202610230013; `mobile-migrations-final.log` |
| Existing records retained | PASS | `mobile-hosted-preservation.json`: 45 exported rows checked field by field; 13 identities retained; 5 profiles, 5 complaints, 10 history events, 14 notifications retained |
| Rehearsal before hosted migration | PASS | `mobile-rehearsal.json`; isolated PGlite restore, no original field changes. Export is not a full transactional DB/Auth/storage backup |
| Exactly eight floors per hostel | PASS | Hosted 16 floors for 2 hostels; deferred constraint and both numbering modes tested |
| Real floor labels and room inventory | BLOCKED | Owner supplied Aryabhatta room 327; floor and numbering confirmation pending. Hosted room inventory is empty; no rooms were fabricated |
| Invalid hostel/floor/room combinations | PASS | Composite foreign keys, active-location trigger and API validation; `hostel-floors.test.mjs` |
| Historic free-text locations | PASS | Preserved unchanged and marked for review; no guessed room mapping |
| Student form cascade and photo compression | PASS | Browser fixtures at 320/390/430/1280; `zero-cost-browser.json` |
| Actual Admin image component and large preview | PASS | Browser rendered fixture image through photo endpoint and opened dialog at all four widths; actual hosted evidence lifecycle remains untested |
| Photo authorization | PASS | Owner access signs for 300 seconds with private/no-store; unrelated student/staff denied; route tests |
| Storage bucket and DB connectivity | PASS | `mobile-storage-check.log`: bucket exists and is private, tables accessible |
| Real camera/gallery → hosted upload → Admin/Staff view | BLOCKED | Needs completed real-account test and configured actual room. Browser fixture is not a physical-camera test |
| Compression and failed upload handling | PASS | Bounded 1280-pixel / 512-KB output; server re-encode, progress, 60-second timeout, retry preserves text; automated tests/inspection |
| HEIC/HEIF, permission-denied and cancellation on phones | NOT TESTED | Browser decoder support varies; actionable JPEG fallback provided. Real iPhone/Android needed |
| Timestamps and ordering | PASS | DB insertion clock, immutable created_at; UI Asia/Kolkata; descending created_at/id cursor; notification descending tie-breaker |
| Category selection | PASS | Validated choices guide vague-report routing; detected asset/danger determines specific routing and urgency |
| Duplicate submission prevention | PASS | Stable request ID, server uniqueness and retry lookup; existing tests |
| Staff scope and lifecycle transitions | PASS | API/RLS tests cover department/hostel restrictions, assignment and allowed transitions; no real staff account tested |
| Verified-close evidence cleanup and quota | PASS | Existing automated transaction/quota/cleanup tests; no destructive cleanup on real evidence was performed for QA |
| Admin real session | PASS | Earlier task verified actual Admin dashboard/session refresh/logout. Latest mobile browser run uses fixtures |
| College email link → password setup screen | PASS | Owner confirmed newest email link opened setup after callback fix |
| Student password save/login/persistence/recovery | BLOCKED | Automated flows pass; owner has not yet confirmed the full real-account sequence |
| Public verification email delivery | BLOCKED | College-approved delivery readiness gate requires operator configuration; one owner-authorized verification email arrived, which does not establish production delivery readiness |
| Staff invitation/setup/login | BLOCKED | No real staff account/invitation available; fixture/authorization checks only |
| PWA manifest/icons/offline/private cache | PASS | `mobile-production.json`; production browser checks, zero private cached entries |
| Safe PWA update | PASS | User-triggered activation only; active upload/submission prevents reload, unsaved form requires confirmation. Multi-tab/device update test not performed |
| Physical Android/iOS home-screen install | NOT TESTED | Requires public HTTPS URL and actual supported browsers/devices |
| Mobile layouts | PASS | Four viewport sizes, Admin overflow repaired; screenshots `test-results/zero-*.png` |
| Controlled concurrent requests | PASS | Local unauthenticated API batches 20/50/100 all expected 401; no unexpected errors; not authenticated capacity |
| 10,000-user capacity / concurrent uploads / Auth limits | NOT TESTED | No production stress test; registered-user count is not concurrent capacity |
| Android native build | BLOCKED | Core live gates incomplete; Android Studio, SDK, adb, Java/Gradle were not found in checked locations/PATH |
| iOS native build | BLOCKED | Windows environment; macOS/Xcode unavailable |

## Fixes made during final QA

- Corrected hostel numbering input type validation that failed the production build.
- Added accessible Floor/Room selectors; fixed Admin card wrapping at 320 pixels.
- Kept lazy-image containers visible to intersection observation; validated real image rendering in fixture browser tests.
- Synced room display labels when a floor is renamed; retained historical complaint location text.
- Added photo authorization tests, full-chain migration coverage, room label test and category fallback validation.
- Prevented update reload during active complaint submission/photo processing; added iOS home-screen metadata and non-cached worker delivery.

One parallel test run encountered an intermittent Next module resolution error. The complete sequential rerun passed; use Node 22 and the recorded sequential command for reproducible regression checks.

## Measurements and limits

Fixture JPEG compression: 25,693 source bytes to 2,738 uploaded bytes. Latest recorded compression took 149 ms on this desktop; this is not a phone benchmark. UI fixture render timings are in `zero-cost-browser.json` and include the local development harness.

Local production unauthorized API p95: 132.9 ms at 20 requests, 197.2 ms at 50, 382.3 ms at 100. All 170 returned expected 401. These measure denial-path responsiveness only. Authenticated request load, database CPU, storage bandwidth, provider Auth throttles, phone memory and slow-network field performance remain NOT TESTED. No honest before/after startup comparison was available; none is claimed.

Existing bounds: lists default 20/max 50, room pages 100, visible-tab polling 30–60 seconds, deduplicated client reads, near-viewport photo signing, one compressed photo per complaint, bounded upload timeout and server-side quotas. Each visible photo still needs a signing request; production latency should be measured before introducing batch signing.

## Native decision

PWA first. Do not set static export or use Capacitor `server.url` as a production shortcut. The Next server APIs/session cookie flow cannot execute inside a bundled static WebView. Capacitor's official [configuration](https://capacitorjs.com/docs/config) marks the remote server URL option as unsuitable for production.

Smallest safe future native path: separately built local React client reusing presentational components, typed HTTPS API adapter, existing Supabase identity and backend authorization, supported native secure session persistence, verified App/Universal Links and PKCE callbacks. Server must explicitly validate native bearer tokens while retaining website CSRF/cookie protection; no such authentication extension was added before live gates passed. Version API contracts before shipping a binary. No secrets in client bundle or Preferences/localStorage.

Capacitor v8 documentation requires Node 22+, compatible Android Studio and Xcode; see [official environment setup](https://capacitorjs.com/docs/getting-started/environment-setup). Check its current requirements again before installation. This project currently has no Capacitor dependencies or native artifacts.

## Remaining operator actions

1. Confirm Aryabhatta room 327's floor and Ground–7 versus 1–8 numbering. Import only actual room lists; adjust other hostel labels before student use.
2. Complete password save, sign out/in, session refresh and recovery using the college mailbox; configure approved email delivery without exposing secrets.
3. Use an authorized staff account; submit one genuine test report/photo, approve/assign, complete work and verify closure with all three roles. Confirm cleanup only for that verified report.
4. Identify the existing HTTPS host, deploy reviewed web changes, update permitted Auth redirects, then test physical PWA installation/camera and slow networks.
5. Only after these gates pass, implement the separate native client and test Android locally and iOS on an available Mac. No billing or memberships are authorized.

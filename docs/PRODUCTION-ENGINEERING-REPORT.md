# CampusFix engineering verification — 21 October 2026

**Status: locally implemented and verified, not yet production-ready.** Hosted Supabase connectivity, native Clerk/Supabase integration and real credential lifecycle workflows remain unverified. No hosted migration, account change, deployment, email or telephone delivery was performed.

## 1. Diagnosis and architecture

The documented Clerk integration was absent: the installed Clerk SDK was unused, while application code used Supabase Auth. Sign-in lacked password-management/recovery UI. Logout deleted obsolete custom cookies instead of signing out the provider. These are confirmed implementation defects. An actual user's rejected password, unexpected session expiry or lost record was not reproduced, so those symptoms cannot be assigned a definitive provider/configuration root cause. DETAILED_README.md was not present.

The complaint list fetched all matching records in 1,000-row batches and sorted them in JavaScript. This caused payload and work to grow with campus history. Staff scope was filtered after loading. Dashboard polling ran every five seconds, and each AppShell separately loaded profile and full notification data. Browser measurement also exposed unnecessary landing-page preloading of authentication JavaScript.

Complaints already persisted in Supabase; there was no evidence that React state was their permanent store. Missing attachment metadata and assignment audit data, incomplete status history, and provider/profile identity coupling weakened recovery and migration reliability. The old benchmark applied only a subset of migrations and mixed measurements with assumed provider limits and unsupported capacity conclusions.

Current request flow:

```text
Browser → Next proxy → Clerk verified session
                       ↓
             internal profile by issuer + Clerk subject
                       ↓
 ordinary reads → user-token Supabase client → Postgres RLS
 mutations → same-origin + role + input + workflow checks
                       ↓
        server-only service client → atomic Postgres triggers
                       ↓
     complaints + timeline + notifications + assignment/file metadata

Files → private Supabase Storage → authorized five-minute signed URLs
Jobs → authenticated scheduler → calls/messages/abandoned-file cleanup
```

## 2. Actual changes and safeguards

See [the complete changed-file inventory](PRODUCTION-CHANGES.md) for each source/test/documentation file and purpose. Main areas are `lib/complaint-list.ts`, session cache/provider components, authentication pages and server helpers, uploads/jobs routes, two SQL migrations and regression/browser/benchmark tests.

No Git repository was available, so a branch could not be created. Before the overhaul, source files and SHA-256 hashes were preserved at `../.safety/production-overhaul-20261021`; environment secrets, dependencies and generated artifacts were excluded. Existing source was retained there. Dependencies were recorded in `test-results/overhaul/dependencies-before.json`; no package dependency upgrade was needed.

Pages retain their existing role workflows and visual structure. Student/staff/admin lists now fetch 20 records with a maximum allowed page size of 50, status filters, deterministic rank/date/ID cursors and a creation snapshot. A refreshed list is required after reprioritization; mutable queue rank does not provide a historical snapshot of updates. Authorization is reapplied independently of cursor contents.

Private fetches are deduplicated within a mounted session, expire after 15 seconds, refresh after mutations/connectivity/focus, and clear across sign-out/session changes and tabs. In-flight old-session results cannot repopulate a cleared cache. Polling is visible-tab-only and at least 30 seconds. Admin totals use a separate RLS-protected SQL aggregate rather than treating page counts as campus totals. Notifications use an unread count for the shell. Student loading boundaries and an error recovery page provide feedback without artificial delays.

Complaint submission retains a request UUID across retries, blocks duplicate clicks, preserves input on failure and navigates to the acknowledged persisted record. Uploads are reused during a retry. Fetch timeouts and explicit retry messages replace indefinite application requests; PostgREST automatic retries are disabled so repeated SDK retries do not multiply the server timeout. API failures log a random request ID and status without request bodies, tokens or stacks.

Visual verification also found and corrected a later CSS rule overriding the mobile login layout. The mobile assertion now checks against the actual 390-pixel viewport, and waits for the real Clerk form before capturing it. Desktop performance captures preceded this final responsive CSS correction; no further JavaScript/runtime changes followed those captures.

## 3. Database and storage

Added `202610210001_pagination_audit_storage.sql`:

- Profile roll number and updated timestamp, with timestamp trigger.
- Generated complaint queue rank and composite indexes for global, reporter and department/hostel pagination; notification index.
- Previous status captured atomically by the existing complaint-event trigger.
- Assignment history, current-assignment uniqueness, scope-protected reads and service-only writes.
- Private attachment ownership/type/byte metadata and pending/attached/deleting states. A complaint and its attachment association commit together; failed associations roll back the complaint.
- Service-only cleanup claim function for tracked abandoned uploads older than 24 hours.

Added `202610210002_clerk_identity.sql`:

- Unique Clerk issuer/subject mapping on existing profiles, preserving internal UUIDs and complaint foreign keys.
- Removal of only the profile-to-auth.users identity dependency, permitting Clerk-only profiles without a second password store.
- Idempotent verified identity linking, deactivation checks and server-authorized membership provisioning.
- RLS helpers/policies updated to resolve provider identity to the internal profile; wrong issuers are rejected.
- Message worker eligibility supports linked Clerk profiles; RLS-invoker complaint statistics function.

The existing private `complaint-evidence` bucket is reused. Historical complaint paths remain intact. New files require tracking; cleanup does not guess which historical objects are abandoned. All ten migrations execute against isolated PostgreSQL tests, preserving seeded legacy records. Hosted migration state and bucket privacy could not be verified because the read-only backend preflight returned no HTTP response and reached its deadline.

## 4. Authentication

Clerk is the default provider. Supported SignIn, SignUp and UserProfile components handle passwords and recovery. The application stores no passwords or independent browser auth tokens. Session validity is verified server-side and current database membership controls roles. Clerk user lookup is limited to account synchronization rather than every API read. Logout invokes provider sign-out/revocation; provider failure is not returned as success.

Authenticated synchronization requires the matching Clerk subject and verified primary email. Linking an existing profile also requires the matching confirmed legacy Supabase identity; repeated synchronization preserves the same UUID. Client role metadata is ignored. Legacy Supabase mode is an explicit rollback setting, not an automatic fallback when Clerk fails. Existing passwords are not migrated automatically.

The sign-in loading UI offers recovery when the provider widget does not finish loading. The local automated suite verifies integration contracts and authorization; it does **not** prove that registration, password change/recovery, browser-restored sessions, revoked live sessions or real Clerk-to-Supabase JWT acceptance work against the hosted services.

## 5. Measured performance

Environment: Windows, AMD Ryzen 7 4800H, approximately 15.42 GiB RAM, Node 22.16.0, installed Chrome headless. Public HTTP tests use loopback without network/CPU throttling, seven fresh browser contexts per route; the first sample is recorded separately and warm values are medians of the remaining six. LCP is observed 500 ms after DOMContentLoaded; incomplete external resource loads and a small sample limit interpretation. Decoded JavaScript totals include observed prefetch traffic. Neither INP nor hydration-only CPU time was reliably measured.

| Production lab metric | Before | After |
|---|---:|---:|
| Landing TTFB, median | 8.7 ms | 7.8 ms |
| Landing observed LCP, median | 996 ms | 928 ms |
| Landing decoded JavaScript | 827,949 bytes | 463,610 bytes |
| Landing JS transfer | 238,602 bytes | 141,993 bytes |
| Login shell observed LCP, median | 884 ms | 1,788 ms |
| Login decoded JavaScript | 827,949 bytes | 660,173 bytes |
| Public sign-in route transition, p50 | 113.08 ms | 131.12 ms |
| Anonymous protected API, p50 / p95 | 33.77 / 101.31 ms | 51.79 / 194.89 ms |
| Production server ready message | 565 ms | 572 ms (final restart) |

The landing page loads about 44% less decoded JavaScript after eliminating unnecessary auth prefetch and splitting the legacy login SDK. **Login shell LCP and anonymous authorization latency regressed.** The provider changed from Supabase to Clerk, and hosted widget readiness is separate from shell rendering. These results do not establish faster complete login or an authenticated dashboard SLA. The route-transition sample is only five navigations; the anonymous API sample is 50 requests at concurrency 10, all rejected with 401. That is not an authenticated capacity test.

Controlled SQL comparison: same local PGlite instance, full migration chain, 10,000 initial profiles, 5,000 complaints, 30 alternating samples. Before reproduces fetch-all batches plus JavaScript ordering/serialization; after retrieves an indexed 21-row lookahead and returns 20 rows.

| SQL/list measurement | Old algorithm | Paged algorithm |
|---|---:|---:|
| Median | 313.43 ms | 2.42 ms |
| p95 | 353.87 ms | 3.51 ms |
| Returned rows | 5,000 | 20 |
| Serialized response data | 5,692,394 bytes | 22,741 bytes |

EXPLAIN ANALYZE selected `complaints_queue_page` (0.236 ms execution for that isolated query). Full cursor traversal visited all 5,000 rows once. The same benchmark measured 1,000 profile provisions (p50 1.22 ms, p95 2.01 ms), 1,000 complaint writes (p50 4.34 ms, p95 5.72 ms), and 100 student RLS reads (p50 1.14 ms, p95 2.27 ms). These are sequential synthetic SQL operations, not hosted requests or simultaneous users. The old capacity output is preserved but its provider-limit/capacity verdicts are not endorsed.

Raw evidence is under `test-results/overhaul`: `before-production.json`, `after-production.json`, `capacity-after.json` including the query plan, baseline capacity log and build/test logs. Development measurements are recorded separately in `after-development.json` when available; there is no reliable before-development baseline. Auth initialization, actual dashboard/detail loading, real submission latency and concurrent authenticated HTTP performance remain blocked on a reachable backend and safe test identities.

Development mode was measured separately after the changes: first landing TTFB 1,188 ms and observed LCP 2,460 ms; warm landing TTFB 151 ms and LCP 1,088 ms. Its 3.56 MB decoded JavaScript includes development tooling. Login shell warm LCP was 2,036 ms and route-transition p50 361 ms. This is why development compilation/tooling delays must not be treated as production latency. No before-development comparison is claimed. Production first-request landing TTFB was 14.3 ms before versus 198.6 ms after, with first observed LCP 1,340 versus 1,364 ms; one cold sample is insufficient for a cold-start percentile.

## 6. Verification

| Command/check | Result |
|---|---|
| `npm test` | 111 passed, 0 failed, 0 skipped |
| `npm run lint` | 0 errors, 33 warnings (unused imports/variables and image optimization warnings) |
| `npm run build` | Production build passed |
| `npm run typecheck` | Passed |
| Full migration/RLS tests | Passed within the test suite |
| Disk persistence | Complaint/profile/history survive database close and reopen |
| `node tests/capacity-benchmark.mjs` | Passed; measured data and EXPLAIN saved |
| `node tests/performance-browser.mjs` | Before and after production observations saved |
| `node tests/browser-smoke.mjs` | Actual public/unauthenticated API checks plus isolated desktop/mobile workspace fixtures |
| `node tests/security-browser.mjs` | Fixture-based submission retry, upload reuse, timeline, verification/reopen and assignment checks |
| `node tests/auth-loading-browser.mjs` | Outage recovery passed; real Clerk widget loaded without submitting credentials |
| Read-only backend preflight | Failed to obtain HTTP responses; timed out, no hosted writes |

The SQL tests cover legacy data preservation, role isolation, disabled identities, Clerk UUID linking/idempotency/collisions, wrong issuer rejection, privileged RPC denial, transaction history, assignment history, attachment ownership and cleanup. The unit tests also cover invalid/oversized images, storage failures, session cache clearing and actual provider sign-out calls through mocked SDK contracts. The UI harness imports actual client components but uses browser-only API fixtures; it is not fake authentication in the application. The old proxy test-bypass cookie was removed.

Real credential tests are blocked: safe nonproduction account passwords, recovery mailbox access and a reachable configured backend were not available. Registration, old/new password acceptance, recovery delivery, session expiration/revocation, logout/re-login persistence across devices and real signed-image isolation must be tested before release. The rollout guide contains the exact acceptance sequence. The PGlite test is not a claim of hosted backup restoration or application restart verification.

## 7. Outstanding blockers

1. Restore connectivity to the configured Supabase project and verify all ten migrations and private bucket configuration. The preflight's status 0 indicates no HTTP response, not proof that a table/bucket is absent.
2. Configure/review Clerk instance settings, verified email/password recovery and native Supabase third-party authentication with matching issuer and token role. The real widget loaded in a read-only probe, but the authenticated token flow is unverified.
3. Supply designated safe test identities and mailbox access through local secure tooling, then complete the real authentication/persistence/storage release checks. Do not paste passwords into the report or source.
4. Rehearse migration/recovery on a backup, including existing-user linking. No production database migration or credential rotation has been performed.
5. Verify hosted HTTPS origins, scheduler, Twilio/WhatsApp delivery where required, monitoring and backup restoration. No deployment target was verified.

## 8. Launch

Use [PRODUCTION-ROLLOUT.md](PRODUCTION-ROLLOUT.md) for exact PowerShell commands, environment names, all migration prerequisites, test-server instructions and rollback. The standard sequence is `npm ci`, configure `.env.local`, `npm run dev`; production verification is `npm run build` followed by `npm start`. Do not overwrite an existing `.env.local` or assume the landing page proves service readiness.

## 9. Deployment decision

**Not production-ready yet.** Local code, SQL and UI verification demonstrate bounded data retrieval and stronger session/data handling. They do not satisfy the user's full definition of a student logging in through the real provider, submitting to hosted Supabase and retrieving the complaint after re-login. Release only after the external acceptance checks above pass; retain the source snapshot and tested migration recovery plan.

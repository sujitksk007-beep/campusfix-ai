# Campus Fix ultimate pre-mobile audit

Date: 24 October 2026 (IST).

## A. Executive summary

**CODE READY — LIVE ACCEPTANCE BLOCKED**

This is a bounded assessment of the repaired code and executed checks, not permission to package, publish or launch. Repaired recovery routing, patched vulnerable dependencies, executed regression/build/type/lint/browser/PWA checks, and inspected the actual hosted database and Auth configuration. No known critical software failure remains within those tested paths. Real student email/password acceptance, Admin password-entry login, Staff activation, configured rooms, full hosted complaint/photo lifecycle, public HTTPS and physical-device acceptance are still critical gates.

No production users, complaints, evidence or identity mappings were removed or reset. No paid service, deployment or native build was activated. Supabase remains the only active Auth provider. Retired Clerk compatibility code and dependency remain; they are not an active authentication system.

## B. Authentication results

| Requirement | Status | Actual evidence / limitation |
| --- | --- | --- |
| Exact college domain, malformed email and subdomain rejection | PASS | Automated auth/security tests; actual local signup browser rejects unrelated domains |
| Student registration operational | FAIL | Latest real request evidence is HTTP 503 (`pilot-registration.json`); fresh provider check confirms delivery readiness false |
| Current provider configuration | PASS | `ultimate-provider.log`: Supabase, email enabled, signup enabled, Google disabled, auto-confirm true, application readiness false |
| Authorized SMTP / actual delivered email | BLOCKED | Last dashboard inspection custom SMTP OFF; owner subsequently reported SMTP2GO Error 6 requiring own-domain signup. No approved sender established |
| Student callback / first-password code paths | PASS | Regression tests validate trusted provider proof, first-password update and completion gating; not inbox acceptance |
| Real first password / profile / Student dashboard | BLOCKED | Requires delivered link and account-owner password entry |
| Returning Student password login, recovery, refresh, expiry, restart and multiple tabs | BLOCKED | No completed authorized live student session; unit coverage does not substitute |
| Recovery PKCE and fragment routing | PASS | Fixed and covered by three new tests, including rejection of password-only, stale and failed provider sessions |
| Admin identity preserved | PASS | Fresh hosted audit: one Admin; provider-backed retest uses existing account without changing role/password |
| Admin session, dashboard, refresh, logout, post-logout rejection | PASS | `ultimate-admin.log`: real Supabase-issued link verified in memory; protected API rejects after logout |
| Admin password-entry authentication | NOT TESTED | Provider-issued link is not password login; owner must enter credentials privately |
| Staff invitation security and role restrictions | PASS | Local API/SQL tests; private single-use expiring invitation code preserved |
| Real Staff invitation, activation, password and login | BLOCKED | Hosted count remains zero Staff and zero invitations; no nominated tester |
| Backend role isolation | PASS | API and SQL/RLS fixture tests; anonymous hosted isolation checks. Live Student/Staff pair tests remain blocked |

The delivery guard was not disabled. Auth configuration evidence is timestamped 24 October at 06:50 UTC (12:20 IST); no subsequent successful delivery was observed. Do not use the earlier historical arrival of a setup link as proof of this complete flow.

### Recovery defect and repair

`resetPasswordForEmail` previously redirected to the general callback, which recognized recovery only for token-hash links explicitly typed as recovery. A valid PKCE reset link could therefore route to the normal dashboard without a recovery grant. The fragment handler also lacked recovery routing.

The reset redirect now carries `flow=recovery`. This flag is only a routing hint: the server must successfully exchange the provider code and validate a recent OTP authentication method and session ID before issuing the signed, session-bound recovery cookie. Fragment recovery uses the same verified recent OTP requirement; tokens are scrubbed from the URL. Actual password mutation still requires an existing active matching profile and the recovery grant. No role or profile is created by recovery.

Supabase's approved redirect configuration must include the exact HTTPS recovery callback with `?flow=recovery` as well as the signup callback. Existing explicit token-hash recovery templates remain supported. No hosted callback configuration was changed without a verified HTTPS origin.

## C. Database integrity

Fresh read-only audit (`ultimate-hosted.log`, `hosted-auth-audit.json`) confirms the configured project matches `loyufosfiojqvqtdxudn`. Counts: 13 Auth identities, 5 profiles (4 Student, 1 Admin, 0 Staff), 2 hostels, 16 floors, **0 rooms**, 5 complaints, 10 history rows, 14 notifications, 1 attachment, 0 invitations and 0 assignments. Records were inspected, not seeded or mutated.

`ultimate-migrations.log` independently confirms all **24 local migrations match the hosted ledger**, through `202610230013`. Local PostgreSQL tests execute constraints, foreign keys, floor/room location validation, role policies, uniqueness, quotas, state transitions and retention eligibility. The hosted audit checks anonymous restrictions; it is not a destructive live exploitation exercise.

Eight-floor structure is implemented. Room CSV parser/import code and tests pass, but actual room import and Student selection are **BLOCKED**. Aryabhatta 327 still needs owner-confirmed floor/block and numbering; nothing was inferred. Audit export under `.safety` is nontransactional and excludes Auth password hashes and storage bytes, so it is not a full disaster-recovery backup.

## D. Complaint, image, Admin, Staff and notifications

| Area | Status | Scope |
| --- | --- | --- |
| Validation, valid location relationships, idempotent request IDs | PASS | API/SQL tests and browser retry assertions |
| Browser photo preview/compression and retry reuse | PASS | `ultimate-browser.log`, `ultimate-security-browser.log`; fixture upload, not real hosted storage |
| Upload sanitization and resource limits | PASS | Code/tests: magic-byte validation, 512 KB limit, 16-million-pixel decode ceiling, Sharp re-encoding, reservation before upload |
| Private evidence ownership/access | PASS | SQL/API tests and earlier hosted private-storage check; no new live uploaded image claimed |
| Admin thumbnail/full preview/location/IST/order | PASS | Local browser fixtures and query tests; deterministic created_at DESC/id DESC, independent of notification activity |
| Staff scope and concurrent workflow rules | PASS | Local API/SQL coverage; actual nominated Staff acceptance remains BLOCKED |
| Student confirmation/reopening | PASS | Browser fixture verifies resolution and required reopening reason |
| Admin assignment | PASS | Browser fixture verifies activated Staff UUID and exact submitted assignment payload |
| Notification recipients/order/read-state | PASS | API/SQL coverage, scoped reads and deterministic order; actual cross-role event delivery BLOCKED |
| Real Student → Admin → Staff → Student lifecycle | BLOCKED | No real room/Staff/email acceptance; no new test complaint created |
| Real eligible evidence deletion | BLOCKED | No eligible authorized test complaint; unresolved production evidence untouched |

Cleanup claims eligible evidence through database RPCs before storage deletion; retry state is retained on provider failure. Browser fixture results must never be presented as successful provider-backed complaint/photo submission.

## E. Security findings and fixes

1. **Recovery routing defect:** repaired as described above. Three focused routing tests and the broader auth suite pass.
2. **Dependency advisories:** initial production audit reported one critical and three high affected packages. Updated Next.js 16.3.4 → **16.4.3**, matching eslint-config-next, Sharp → **0.35.5**, and compatible transitive patches for follow-redirects/source-map-js. Full audit then identified brace-expansion/zod advisories; compatible updates removed them. Final full npm audit reports **zero known vulnerabilities** (`ultimate-audit-final.json`). This is registry coverage, not a guarantee of absence of vulnerabilities.
3. **Stale browser regression fixtures:** repaired hardcoded select indexes, supplied required floor/room fixtures, replaced a truncated PNG signature with a real decodable generated fixture and waited for processing. Original retry/idempotency, role and mutation-payload assertions remain. No production data was fabricated.
4. **Documentation mismatch:** README falsely described roster-based student activation; corrected to verified college email and Supabase-only active auth.

Configured-secret scan passed: 39 compiled public files and 241 tracked files, no matches for configured server-secret values (`ultimate-client-secrets.log`). This is an exact-value scan, not an exhaustive secret detector. Same-origin write protection, input bounds, server-trusted roles, invitation replay defenses, private photos and SQL authorization are covered by existing tests. No security bypass was introduced to satisfy a free-tier limitation.

## F. Measured performance

Local production Next.js benchmark (`ultimate-performance.log`, `overhaul/ultimate-production.json`), seven samples per public page:

| Metric | Homepage | Login |
| --- | --- | --- |
| Warm median TTFB | 5.4 ms | 5.1 ms |
| Warm median DOMContentLoaded | 839.5 ms | 821.5 ms |
| Lab LCP | 864 ms | 848 ms |
| JS transferred | 143,886 bytes | 151,493 bytes |

50 unauthenticated API requests at concurrency 10 all returned expected 401; p50 29.0 ms, p95 81.7 ms. Public navigation median 141.2 ms. Separate PWA test exercised bounded 20/50/100 unauthorized local requests, with no unexpected statuses. These do not measure hosted authenticated dashboards, storage, mobile-network latency, sustained memory consumption or 10,000-user capacity. No measured production bottleneck justified a speculative rewrite. Query code uses bounded pagination and indexed deterministic ordering; historical SQL benchmark includes legacy provisioning and is not presented as current live Auth throughput.

## G. Mobile architecture and readiness

**Native packaging remains gated.** Keep the existing server-backed web/PWA architecture while completing HTTPS and real-device acceptance. This Next.js app uses server routes, server-side secrets, cookies, proxy/session handling and private signed storage; static export cannot replace its backend.

Six-width fixture tests pass at 320/360/390/430/768/1280. Actual production auth pages pass at 320/390/1280. Production PWA manifest/icons/offline navigation pass with zero private cache entries. These are desktop browser tests. Physical Android/iPhone camera, installation, keyboard/touch, email-app redirects, browser restart, background behavior and update handling are **BLOCKED/NOT TESTED**, not certified by responsive layouts.

After web acceptance, evaluate a small compatible native frontend against the existing backend rather than rewriting database/workflows. Existing APIs enforce browser same-origin cookies; a native bearer-token/deep-link contract needs explicit design and authorization tests before reuse. Never embed service-role keys. A wrapper alone does not prove secure cookie, email-link, camera or background behavior.

Android needs Android Studio/SDK/JDK/Gradle, explicit supported photo/camera permissions, secure session storage, validated HTTPS/deep-link handling, local emulator plus real device tests, and private signing keys. iOS requires a compatible macOS/Xcode environment, simulator/device tests, URL/universal-link setup, camera/photo usage descriptions and appropriate signing/provisioning. No native build on this Windows host is claimed. Store memberships/build services were not purchased; no APK/IPA or app-store release exists.

## H. Changes and preservation

Git checkpoint before code changes: `refs/checkpoints/pre-mobile-audit` → `663222726b4fdb93a4a5ee3db347c30ca5655fba`. Original tracked working changes were preserved without resetting/stashing them away. Untracked source copy: `.safety/pre-mobile-untracked`.

Audit changes:

- `app/api/auth/recover/route.ts`: mark intended recovery route.
- `app/auth/callback/route.ts`: validated PKCE recovery routing and fragment handoff.
- `app/api/auth/email-session/route.ts`, `app/auth/email-session/page.tsx`: verified recovery session routing, URL scrubbing and allowed recovery destination.
- `tests/recovery-routing.test.mjs`: recent OTP, invalid/stale/password-only and fragment regression cases.
- `tests/security-browser.mjs`: current room/photo fixtures and deterministic selectors, retaining original assertions.
- `package.json`, `package-lock.json`: patched dependencies.
- `eslint.config.mjs`: exclude `.safety` backups from lint traversal; application lint rules unchanged.
- `README.md`: current active authentication and evidence links.
- This report and callback setup-note corrections.

No migration or production data modification was needed. Prior room CSV, Google-option removal and empty-photo fallback changes remain preserved.

## I. Executed checks

Commands used portable Node 22.16.0; paths below are relative to app root. Failures were inspected and resolved or explicitly scoped.

| Command / check | Result | Evidence |
| --- | --- | --- |
| `node scripts/release-check.mjs` | PASS: 155 tests + production build | `ultimate-release-final.log`, `release/checks.json` |
| `node --test --test-concurrency=1 tests/recovery-routing.test.mjs tests/auth-security.test.mjs tests/security-regressions.test.mjs` | PASS: 22 after final transitive patches | `ultimate-final-security.log` |
| `node node_modules/typescript/bin/tsc --noEmit` | PASS | `ultimate-types.log` |
| `node node_modules/eslint/bin/eslint.js .` | PASS with 38 warnings, 0 errors | `ultimate-lint-final.log`; unused variables/image/navigation warnings remain |
| `npm audit --json` | PASS: zero known vulnerabilities | `ultimate-audit-final.json` |
| `node tests/zero-cost-browser.mjs` | PASS six widths | `ultimate-browser.log` |
| `node tests/security-browser.mjs` | PASS after fixture repairs | `ultimate-security-browser.log`, `security-browser-results.json` |
| `node tests/nitp-browser.mjs` | PASS actual local pages | `ultimate-auth-browser.log` |
| `node tests/mobile-production.mjs` | PASS production PWA/local unauthorized load | `ultimate-pwa.log`, `mobile-production.json` |
| `node tests/performance-browser.mjs` | PASS bounded local measurements | `ultimate-performance.log` |
| `node --env-file=.env.local scripts/check-client-secrets.mjs` | PASS | `ultimate-client-secrets.log` |
| Hosted read-only audit / Auth settings | PASS connectivity; readiness false | `ultimate-hosted.log`, `ultimate-provider.log` |
| `supabase migration list --linked` | PASS 24 matched | `ultimate-migrations.log` |
| Existing Admin provider-backed test | PASS, not password login | `ultimate-admin.log` |

Initial build was blocked by sandbox denial of a Turbopack junction; rerun with approved execution passed. Initial hosted/registry queries encountered sandbox DNS failures; approved retries succeeded. Initial auth browser run had APP_URL/port mismatch and correctly failed same-origin validation; matching the test origin fixed the environment. Browser test server stopped during interruptions and was restarted. These failures were not hidden by loosening application security.

Full regression/build preceded the last compatible brace-expansion/zod updates; subsequent typecheck/lint, production browser checks and 22 focused security tests passed. They were not represented as a second full rebuild. Automatic approval review twice interrupted progress with a usage-limit error; later authorized retries completed the outstanding checks.

## J. External owner actions

1. **Authorized sender:** SMTP2GO rejected the supplied signup with Error 6. Provide an existing legitimate own-domain sender/provider account or NIT-approved relay. Enter secrets privately. Do not impersonate institution ownership, buy a domain or enable verification before delivery is tested. Current SMTP is not proven operational.
2. **Hosting:** log into the owner Netlify account/identify an existing site. Verify Free plan and runtime environment values privately. Explicit approval is required before public deployment. No actual HTTPS URL is verified. Then set APP_URL and exact Supabase callback allowlist, including `/auth/callback?flow=recovery`, to that origin.
3. **Rooms:** confirm Aryabhatta 327 floor/block and actual eight-floor numbering, or provide approved per-floor CSV. No arbitrary rooms can be imported.
4. **Staff:** nominate real name/email/department/hostel; privately deliver the generated expiring invite and let Staff choose their own password.
5. **Account-owner acceptance:** authorized Student completes inbox verification, first password, returning login/recovery; Admin enters their password privately. Do not share tokens/passwords in chat.
6. **Physical devices:** authorized Android/iPhone users complete the real HTTPS camera, login, complaint, session and PWA checks.

Netlify Free's previously verified credit-based allowance is 300/month with hard cap/no automatic recharge; actual account availability/balance remains unverified. SMTP limits depend on the approved provider. Supabase usage headroom must be checked before a pilot; private-storage policy does not prove remaining provider quota. Pause on exhaustion; no paid upgrade or verification bypass is authorized.

## K. Final decision

**CODE READY — LIVE ACCEPTANCE BLOCKED**

No native packaging or pilot activation recommended yet. The repaired code passes the listed checks, but successful live registration, real photo complaint handling across all roles, public hosting and physical-device behavior remain unproven. Finish those gates before seeking controlled-pilot approval.

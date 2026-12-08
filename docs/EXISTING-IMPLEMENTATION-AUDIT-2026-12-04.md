# Existing CampusFix implementation audit checkpoint

Date: 4 December 2026 (IST)

## Scope and outcome

This is a checkpoint for the existing Supabase-backed CampusFix implementation. It does not implement or assess the separately approved local PostgreSQL CampusFix 2.0 migration. The full A–Z audit is **incomplete**: local automated coverage and the production-runtime browser path were executed, but authenticated role dashboards were not tested in a real or dedicated local authenticated environment, and hosted integrations were not inspected or changed.

No production data, hosted configuration, or environment files were modified. Existing uncommitted work was preserved. No commit was made.

## Browser harness root cause and repair

The old `tests/ui-harness.mjs` compiled app components with a standalone Webpack invocation and substituted a stub for `next/navigation`. That skipped Next.js's client compiler and emitted Next's internal deployment runtime code into a page served by a minimal hand-written HTTP server. The `process is not defined` exception came from Next's bundled Webpack deployment chunk reading `process.env.NEXT_DEPLOYMENT_ID`; it was a harness/compiler-boundary defect, not an application production bundle defect.

The standalone compiler and custom component-serving server were removed from the harness entry point. It now delegates to `tests/next-browser.mjs`, which starts the already-built application with `next start` and runs Playwright against that actual production runtime. Login/signup API responses are intercepted only within the test's Playwright browser context. No application auth bypass or browser `process` polyfill was added.

## Executed verification

| Command | Result | Scope |
| --- | --- | --- |
| `npm.cmd test` | PASS: 161 tests, 0 failed | Unit, route, migration/PGlite, authorization, complaint, storage, and regression fixtures |
| `npm.cmd run typecheck` | PASS | TypeScript no-emit check |
| `npm.cmd run lint` | PASS | ESLint project scan |
| `npm.cmd run build` | PASS | Next.js 16.4.6 production build |
| `npm.cmd audit` | PASS: 0 known vulnerabilities | Registry advisory coverage at execution time |
| `npm.cmd run test:browser:next` | PASS | Actual production Next.js server; six viewports (320, 360, 390, 430, 768, 1280); public/login/signup screens, validation and service-error UI, anonymous API denial, cross-origin write rejection, and unauthenticated Student/Staff/Admin redirects |
| `npm.cmd run benchmark:database` | PASS | Local PGlite full migration chain, 10,000 synthetic profiles, 5,000 initial complaints, no network |
| `git diff --check` | PASS | No whitespace errors |

Browser fixtures did not create a provider identity, send an email, or mutate a hosted service. The responsive browser test did not claim a successful login; invalid-credential and email-delivery responses were isolated test fixtures.

## Local database benchmark

The benchmark now applies the complete 24-migration chain, including migration 013, and creates a synthetic valid hostel/floor/room before its complaint workload. The 30-sample sequential list comparison returned 5,000 rows before pagination (p50 254.3 ms, 6,887,394 serialized bytes) versus 20 rows using indexed ordering (p50 1.90 ms, 27,496 serialized bytes). The query plan used the `complaints_queue_page` index. Cursor traversal visited 5,000 unique rows. Synthetic complaint writes and profile provisioning completed; PGlite RLS reads returned only the test student's rows.

These figures are local sequential SQL measurements. They do not establish hosted API latency, concurrent capacity, storage throughput, email behavior, or support for 10,000 simultaneous users.

## Security evidence and limits

- The local migration/route tests exercise student row isolation, role escalation denial, staff department/hostel scoping, Admin-only management, invitation lifecycle, cross-origin write rejection, session revocation, complaint ownership, private evidence access, storage cleanup retry, and upload validation.
- Production-runtime browser checks verified selected anonymous endpoints return 401, a cross-origin auth mutation returns 403, and unauthenticated direct navigation to `/student`, `/staff`, and `/admin` returns to `/login`.
- Migration and security fixture tests ran locally; they do not prove the live hosted database has the same migration ledger, grants, RLS policies, or storage configuration.
- No authenticated real-user Student, Staff, or Admin dashboard workflow was run in a browser. No dedicated isolated auth server/database was available. No test-only auth bypass was introduced.
- SMTP delivery, hosted Supabase Auth/storage, deployment hosting, physical camera hardware, and production session behavior remain unverified in this checkpoint.
- The future local PostgreSQL/username-password architecture has not been implemented or tested here.

## Authenticated role-workflow environment attempt

The subsequent Windows Podman setup is paused for a required restart after elevated WSL and Virtual Machine Platform feature enablement. The resumable machine and audit state is recorded in [PODMAN-SETUP-RESUME-2026-12-04.md](./PODMAN-SETUP-RESUME-2026-12-04.md).

The Windows host has virtualization enabled, 16 logical CPU threads, about 15.4 GB RAM, and free space on both C: and D:. Docker Desktop remains uninstalled; its proprietary subscription agreement was not accepted. Podman Desktop 1.31.0 was installed per-user from the verified official Red Hat signed installer. WSL 3.0.5.0 was installed, and administrator-elevated DISM enabled both `Microsoft-Windows-Subsystem-Linux` and `VirtualMachinePlatform` with `/NoRestart`. Each feature command returned `3010` (restart required). Windows was not restarted. No Podman CLI or machine is available yet; continue from the linked setup checkpoint after restart.

The Supabase CLI is pinned as the exact local dev dependency `supabase@3.5.0`, and `supabase init` created local configuration. `npm.cmd exec supabase -- config validate` returned valid for the sole active file `supabase/config.jsonc`; it has project ID `campusfix-auth-audit-local-20261204`, loopback app redirects, local email capture, Storage, and seed loading disabled. These settings are separate from the pre-existing `.temp` linked-project metadata. Before Podman Desktop was installed, `npm.cmd exec supabase -- start` stopped with `DockerLifecycleInspectError: docker: command not found (podman also not found)`; no containers or local services started.

Therefore no local Supabase PostgreSQL, Auth, Storage, or email-capture services were started; no migrations were applied to a Supabase instance; no synthetic Auth identities were provisioned; and authenticated Student, Staff, or Admin workflows, session refresh/revocation, private-image flows, and role-specific UI actions were **not run**. No production credentials or accounts were used. No command connected to or changed the linked hosted project. The remaining environment step is to restart Windows, then finish setting up Podman's CLI and WSL2 machine and verify the local engine before starting the isolated project.

## Working tree

The working tree already contained extensive uncommitted auth, UI, dependency, documentation, and test changes before this checkpoint. This task adds the Next.js-native browser runner, updates the capacity benchmark to execute all migrations (including 013), and adds this report; it also updates verification instructions and replaces the obsolete standalone compiler harness entry point. The full existing diff remains uncommitted and includes unrelated-to-this-checkpoint edits; it was not staged or committed.

Production readiness is **not established** by this checkpoint.

## Resumption result: Podman and authenticated local workflows

This section supersedes the earlier pending-state notes above. The existing implementation was exercised on an isolated local Supabase-compatible stack; the separate CampusFix 2.0 local-PostgreSQL migration was not started.

- Podman Desktop 1.31.0 is installed per-user from the official Red Hat release. The installer source and SHA-256 were checked against WinGet metadata, and Authenticode reported a valid Red Hat LLC signature. Podman CLI 6.2.0/client and 6.2.1/server are available. The WSL2 Podman machine is running and healthy. Windows features WSL and VirtualMachinePlatform were enabled through authorized administrator elevation; the user performed the requested restart. Docker Desktop was not installed.
- Supabase CLI 3.5.0 successfully started the isolated project `campusfix-auth-audit-local-20261204` through Podman's Docker-compatible API. `config.jsonc` is the only active config, validates with no remotes, and seed loading is disabled. API, database, Studio, Mailpit and SMTP Windows listeners bind to `127.0.0.1`; no WSL portproxy was configured. All 10 running services reported healthy/up. Auth and Storage health endpoints returned HTTP 200. Mailpit was reachable. The isolated migration ledger contains 24/24 applied migrations.
- Local fixture setup began with an empty profile table. The Admin profile was created directly with the local service role because the current migrations revoke service-role execution of `college_bootstrap_admin`; the official `zero-cost-operator.mjs bootstrap` therefore cannot complete. This bypass was explicit and did not test secure CLI bootstrap. The application then authenticated that synthetic Admin through its real password login.
- Admin production-runtime browser flows created a hostel and real room and issued a single-use staff invitation. The synthetic Staff accepted that invitation, set a password, and logged in through the common page. The Staff complaints API was accessible; `/api/admin/staff` returned 403. Responsive role pages were exercised at 390px for authenticated Student/Staff and at 390px and 1440px for Admin operations.
- Student registration submitted through the application and delivered a one-time verification message to local Mailpit. GoTrue accepted the one-time link and redirected to the expected HTTPS app callback, but Chromium failed to navigate to that callback through the temporary loopback TLS proxy (`ERR_SSL_PROTOCOL_ERROR`). To continue role-workflow coverage, trusted local service-role setup recorded the confirmed email-link proof, provisioned the synthetic Student profile, and set its local Auth password. This does not count as a successful browser callback or password-setup flow. The Student then signed in through the application, submitted a complaint with a private image, and verified its resolution.
- The Admin assigned and approved the complaint; the assigned Staff advanced it through `work_started`, `in_progress`, and `resolved`. The Student could read it and transition it to `verified`. Authorized photo signing returned HTTP 200 with a signed URL; anonymous direct object access was rejected (HTTP 400). Student and Staff attempts to use the Admin staff endpoint returned 403. Logout returned protected Student navigation to `/login`.
- Local data integrity after cleanup: 3 profiles (one per role), 1 completed synthetic complaint, zero orphan profiles, zero orphan Auth users, RLS enabled on every public table, private evidence bucket confirmed, and 24 migration rows. The test identities and hostel/room fixture remain in the isolated local database for inspection. The evidence object was signed successfully while the complaint was active and deleted by the verified-closure cleanup policy.
- `npm run test:browser:next` passed on the production build at 320, 360, 390, 430, 768 and 1280px. `npm test` passed 161/161; typecheck, lint, and the final production build passed. `npm run benchmark:database` passed its PGlite workload (10,000 profiles, 5,000 initial complaints; paged list p50 2.26ms versus unpaged p50 286.96ms, 20 versus 5,000 returned rows). These sequential in-process figures do not measure live PostgreSQL or concurrent/API capacity.
- The browser callback/TLS issue and the revoked Admin bootstrap RPC remain concrete blockers. The current code is still Supabase-backed. No hosted Supabase operation was run, and no CampusFix 2.0 migration, data migration, or production-readiness claim is made.

The pre-existing working tree contains extensive uncommitted changes, including the harness, auth and application edits described above. The tree was not staged or committed; existing user changes were preserved.

## Follow-up: origin and session integration (5 December 2026, IST)

The registration 403 was reproduced on the production Next.js runtime. The page was opened at `http://127.0.0.1:3000`, while `APP_URL` was `http://localhost:3000`; the browser sent `Host`, `Origin`, and `Referer` for `127.0.0.1`. `assertSameOrigin` compared literal origins, so it correctly rejected the mismatched request. Repeating an incomplete signup POST with the configured `localhost` origin passed that guard and returned the expected form validation response. The repair sets the local canonical `APP_URL` to the actual loopback address and keeps a strict configured-origin check. It does not trust arbitrary request or forwarded host headers and does not disable CSRF protection.

A second mismatch caused a signed-in Student to see sign-in errors on Reports and Notifications: the header and workspace shell read Auth.js credentials from local PostgreSQL, but those APIs still required a legacy Supabase/Clerk identity. The migrated GET paths now use the Auth.js identity and PostgreSQL RLS. Notification read-state updates are owner-scoped and restricted to the `is_read` column. Migration `003_migrated_workspace_policies.sql` was reviewed and applied transactionally to the local `campusfix2` target; the disposable browser database was then removed.

The real production-runtime Playwright suite now passes with no successful-auth mocks. It verified actual registration request headers (`Host: 127.0.0.1:3110`, matching `Origin`, `/signup` `Referer`, and JSON content type), Student credentials login and database role, session cookie flags, `/api/me`, Reports, Notifications, unread summary and hostel filters (all HTTP 200), duplicate-name rejection, logout, and re-login after a full Next.js process restart. Anonymous protected APIs returned 401; registration requests missing the origin, using another origin, or using a different port were rejected. Invalid Auth.js CSRF did not issue a session or reach the authenticated route. `/`, `/login`, and `/signup` rendered without page exceptions or horizontal overflow at 320, 360, 390, 430, 768, and 1280 pixels. Authenticated Student Reports and Notifications were checked at 390 pixels.

Final regression checks after the harness-selector corrections: `npm test` passed 165/165; typecheck, lint, production build, Supabase local-config validation, `git diff --check`, and `npm audit` passed. The production dependency audit reported zero known vulnerabilities. The database security script passed synthetic registration, signed Student row scope, denied Student write, login rate limiting, first Admin bootstrap, and duplicate-bootstrap denial; its test rows were rolled back. The local target has 22/22 application tables with forced RLS, one Student profile, zero complaints, zero orphan complaints, and no Admin matching `sujitksk007@gmail.com`. The disposable browser database (four synthetic profiles, no complaints) was dropped after testing. The target has no separate application migration-ledger table, so the applied local SQL files should not be described as ledger-verified.

After the build, the production server was started at `http://127.0.0.1:3000`; the landing page returned HTTP 200 and anonymous `/api/me` returned HTTP 401.

This is still partial local authentication integration. The authenticated browser coverage does not include Staff/Admin workflows, complaint creation or status operations, Admin account management, or private local-file streaming. Some write routes and legacy integrations remain on the previous auth path. The local HTTP browser run reports `Secure=false` on its session cookie as expected for loopback HTTP; production must be deployed behind HTTPS and rechecked. No requested Admin was created because the target has no exact matching account and no bootstrap password was supplied. No production-readiness claim is supported.

No commit was made. The existing broad uncommitted working tree was retained.

## Forgot-password 404 and offline recovery (5 December 2026, IST)

### Root cause

The sign-in page linked to `/recover`, but there was no `app/recover/page.tsx` route, so Next.js correctly rendered the custom not-found page. The existing `/api/auth/recover` endpoint returned 410 by design because it retired email-based recovery. The 404 was therefore a missing page route plus a stale link; it was not a proxy denial or a database error.

### Routes and workflow

The sign-in link now opens `/forgot-password`. That page accepts a CampusFix username, and the API returns the same HTTP 202 message for an existing or unknown valid username. A prior `/recover` URL redirects to the new page. `/reset-password` accepts the username, one-time code, new password and confirmation. The existing custom 404 remains in place for unrelated missing routes. Both recovery screens use the shared navy/teal `AuthFrame`, work at mobile widths, provide loading/validation/success states, and respect reduced-motion preferences.

The signed-in Admin workspace now includes a Password Reset Requests screen with username, role, request time, status, previous status and review history. Admins can approve and issue a code, reject requests, or revoke an issued code. The Admin must confirm identity through an approved campus channel before sharing a code offline. Plaintext is shown only in the issuing page state and is not included in later request-history responses. No SMTP/email workflow is used.

### Security controls

- Recovery requests are rate-limited per username (3 per 15 minutes), with an additional global limit (300 per 15 minutes). Reset attempts are limited to 5 per username per 15 minutes. Attempt records contain keyed username hashes, outcomes and timestamps, not plaintext codes.
- Codes contain 32 cryptographically random bytes, are bound to the request and username, expire within 15 minutes (configurable 60–900 seconds), and are single-use. Only SHA-256 token hashes are stored. The Admin UI never displays stored hashes.
- The database functions lock and consume the token, update the Argon2id password hash, complete the request, increment `session_version`, and write an audit event in one transaction. This invalidates existing Auth.js sessions on their next protected request.
- Admin request APIs require the current live database-backed Admin role; Students were verified denied. The last-active-Admin recovery procedure is a separate `admin:recover-password` CLI with hidden password input. Its database function is executable only by the local `campusfix_bootstrap` role and refuses use when more than one active Admin exists. It cannot be called by the application role or a public route.
- Request/attempt tables have forced RLS. The application role has no direct write access to request history or reset tokens; it can select only the non-secret reset-token metadata needed for the Admin expiry view. The operator function changes neither role nor account status.

### Browser and regression evidence

`npm run test:browser:next` passed against the actual Next.js production runtime and a disposable PostgreSQL clone. No successful authentication was mocked. The suite verified the real Student and Admin Credentials login, forgot-password navigation, neutral unknown-username response, Student denial on Admin recovery APIs, Admin review and one-time issuance, no code in history, wrong code, username substitution, password mismatch, expired code, previous request status, successful password reset, code replay denial, old-password rejection, new-password login, invalidation of an existing Student session, Admin code revocation, rejected-request history, and operator-only last-Admin recovery with existing Admin session invalidation. A 60-second token TTL was set only in the test child process to exercise expiry; the normal maximum/default is 900 seconds. The synthetic test database had three Admin/Student profiles and no complaints, recorded only SHA-256-shaped token hashes, and was dropped after the run.

Final checks passed: `npm test` 165/165; typecheck; lint; production build; `npm audit` with zero known vulnerabilities; `git diff --check`; and `npm run benchmark:database`. The PGlite benchmark used 10,000 synthetic profiles and 5,000 complaints, and returned 20 rows from the paginated list query (p50 about 2.07 ms) versus 5,000 rows from the unbounded query (p50 about 262.75 ms). These sequential embedded-database timings do not establish production or concurrent-user capacity.

### Remaining limitations

The local target now has migration 004 applied, one Student profile preserved, zero complaints, zero recovery rows/tokens, 24 app tables with forced RLS, and no Admin. The migration set has no separate application migration ledger. Admin review depends on a human identity check and an offline delivery channel; no delivery mechanism is implemented. The rate limiter has no trusted client-IP dimension. Playwright did not verify Staff password recovery, Admin-to-Admin recovery with multiple active Admins, or general Staff/Admin complaint workflows. Operator recovery was exercised through the bootstrap-only database function in the disposable clone, not by interactively entering a password into the hidden CLI prompt. Hosted Supabase was not modified. The app is a partial local migration, not production-ready. No commit was made.

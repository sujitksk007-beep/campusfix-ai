> Verified completion 2026-10-22: Clerk's native Supabase integration is now Enabled for https://relative-hagfish-2513.clerk.accounts.dev, matching the approved Supabase connection. The actual signed-in browser reaches /admin and reads all four existing complaints plus six unread notifications. Visiting /auth/complete again returned to the same working dashboard; a full refresh retained the four tickets without setup errors. Successful synchronization measured 1,220 ms and 1,167 ms in server logs. These are individual observations, not a general performance benchmark. The full regression suite was rerun: 113 passed, zero failed/skipped. The original account roles, IDs, complaint ownership and history were verified preserved; no duplicate profile was observed. New-account registration and explicit logout/re-login were not repeated on the hosted project in this final pass.
>
> Confirmed causes: the Supabase project was paused; four newer migrations were missing; the recorded legacy WhatsApp migration had three absent optional columns; and Clerk's native Supabase integration was disabled. All four issues have now been repaired. Historical pending-status notes below are superseded by this completion update.
> Updated 2026-10-22: The Supabase project was confirmed paused and successfully resumed. The four missing migrations (202610180001, 202610200001, 202610210001, 202610210002) were applied after the user instructed continuation following the approval request. Hosted records were saved to ../.safety/hosted-before-migrations-20261021/records.json and rehearsed locally first. All four original profile IDs/roles, four complaint IDs/owners, and four timeline IDs were preserved. The exact Clerk issuer https://relative-hagfish-2513.clerk.accounts.dev was enabled as a Supabase third-party provider after explicit user approval.
>
> A historical schema discrepancy remained: the recorded WhatsApp migration lacked whatsapp_number, eta and stacked_count. Additive migration 202610220001_repair_optional_columns.sql restored these columns without changing existing values or policies. Its regression test simulates the missing columns and reruns the repair to verify idempotency; it passes. The full dashboard column query and all backend preflight checks now pass; storage remains private. Anonymous provisioning is rejected with 42501.
>
> The real signed-in account successfully synchronized in 3,032 ms and redirected to /admin. Dashboard data access is not yet verified: Clerk's side of the native Supabase integration needs activation (role: authenticated in session tokens). The Clerk dashboard is signed out; user sign-in is pending. Do not treat the successful account redirect as proof that dashboard RLS reads work. The sections below retain the original investigation chronology and are superseded by this update where noted.
# Account synchronization repair — 2026-10-21

## 1. Verified cause and limits
The original exact error was thrown by lib/clerk-auth.ts after provision_clerk_profile returned an error. Its generic mapping concealed all errors except duplicate identity conflicts. The local Supabase hostname fails system DNS (ENOTFOUND) and Google public DNS (status 3 / NXDOMAIN, zero answers); supabase.com control resolves (status 0). A read-only profile query fails with UND_ERR_CONNECT_TIMEOUT in 10,675 ms. Both configured JWT keys have the expected role and project reference matching the URL; their validity cannot be checked while the host is unavailable.

After rebuilding, the actual browser session passed Clerk authentication and failed at profile_lookup: HTTP 503, ACCOUNT_DATABASE_UNAVAILABLE, request 76de49bd-9d68-48c1-8b16-a687726bca04, 2,029 ms. This is measured failed synchronization time, not a successful login benchmark. The original server logs had only anonymous 503 records, so their underlying database error cannot be recovered retrospectively. It is not established whether the project is paused, deleted, or the URL is obsolete. Remote migration status is unknown.

## 2. Files modified
- lib/clerk-auth.ts: verified subject/issuer lookup first; reuse active profile and role; atomic provisioning only for missing profiles; require successful readback.
- lib/account-sync-error.ts (new): categorized safe database/configuration/conflict/transient errors.
- app/api/auth/session/route.ts: return loaded profile directly; structured correlation logging and safe error response with retryability, request ID, stage, database code and duration.
- components/api.ts: retain retryability and response request ID in ApiError.
- app/auth/complete/page.tsx: server-side Clerk session gate before synchronization.
- app/auth/complete/loading.tsx (new): authentication-loading state.
- components/CompleteSignIn.tsx (new): synchronization, success and failure states; role validation; in-flight effect replay deduplication; bounded request and manual retries.
- tests/clerk-and-cache.test.mjs: new/existing profile paths, concurrent reads, roles, permanent/transient error classification.
- tests/migrations.test.mjs: repeated submitted provisioning calls yield one database identity.
- tests/ui-entry.tsx: isolated harness registration of the real synchronization component.
- tests/account-sync-browser.mjs (new): retry-success, configuration reference, and three-retry limit checks.
- tests/account-sync-diagnostics.mjs (new): repeatable read-only DNS/connection report without credentials or profile contents.
- docs/ACCOUNT-SYNC-REPAIR.md (this report).
- test-results/account-sync/diagnostics.json: diagnostic evidence.
Source safeguards copied original affected source files to ../.safety/account-sync-20261021 before editing. Workspace has no Git repository.

## 3. Database behavior
No remote data, policies or schema were changed. The existing 202610210002_clerk_identity migration already uses issuer+subject uniqueness, transaction advisory locks and atomic provisioning. Existing internal UUIDs retain complaint, history, attachment and staff assignment relationships. Verified legacy email linkage is restricted by the existing SQL function; arbitrary unverified email merging is not allowed. Existing profile synchronization now preserves the authorized role without invoking bootstrap/invitation provisioning again. Missing profiles retain the service-only provisioning function; no public write access was added.

Full migration-chain local tests verify preservation, RLS isolation, wrong-issuer rejection, restricted RPC execution, duplicate prevention and inactive-account denial. Parallel submitted calls in PGlite are serialized by its single connection; this does not prove separate hosted PostgreSQL transaction concurrency.

## 4. Authentication
Clerk verifies the server session before the browser starts synchronization. New profile provisioning additionally fetches the matching Clerk user and requires a verified primary email. Roles never come from client input or Clerk public metadata. Privileged writes remain server-only. RLS reads continue using Clerk session tokens via Supabase accessToken. This matches the supported native third-party integration: https://supabase.com/docs/guides/auth/third-party/clerk . The remote Clerk integration and accepted issuer must still be verified when the project is accessible. No webhook dependency was introduced.

## 5. Workspace and retry
Authentication-loading and profile-loading are separate states. Success redirects only after a persisted active profile is returned. Network failures preserve the session and display a retry action; permanent configuration/conflict errors show a support reference and no automatic retry. Manual retries make a fresh POST, with up to three retries per mounted page. Requests have a 45-second browser deadline and database calls retain their 12-second fetch limit. React effect replay reuses the same pending promise; other tabs are protected by database constraints/locks. Signed-out users get sign-in access rather than a useless setup retry. No optional onboarding field is required by the current profile schema.

## 6. Commands and results
Portable Node 22.16.0 was added to PATH for these commands.
- npm test: 113 passed, 0 failed, 0 skipped.
- npm run typecheck: passed.
- npm run build: passed (Next 16.3.4).
- npm run lint: 0 errors, 33 existing warnings.
- node --test tests/migrations.test.mjs: passed after adding repeated provisioning assertions.
- node tests/account-sync-browser.mjs (isolated harness): passed transient failure -> real component retry -> dashboard navigation, permanent error reference/no retry, three-retry cap. API responses are explicit test fixtures, not live account success.
- node --env-file=.env.local tests/account-sync-diagnostics.mjs: executed; recorded NXDOMAIN and connection timeout.
- Production POST /api/auth/session without cookies: HTTP 401, AUTH_REQUIRED, retryable=false, matching response/header request ID.
- Actual in-app browser: verified Clerk session reached profile lookup, displayed safe database error; Retry started another actual request. Successful new-user creation, dashboard data, refresh preservation and logout/re-login could not be verified against the inaccessible project.

Installed stack: Next 16.3.4, Clerk Next.js 7.9.4, Supabase JS 2.116.0, SSR 0.12.7, React 19.2. Production build relaunched at http://localhost:3101.

## 7. Remaining external configuration
Restore the existing Supabase project or provide the correct active project URL and configure its matching credentials locally. Do not replace a project containing existing user records without a migration/preservation plan. No database management URL/password or Supabase management token is configured in this environment, so remote restoration and migration inspection could not be performed. Once reachable, verify all existing migrations, Clerk third-party issuer/token configuration, private storage, and authenticated RLS reads; then run real new/existing account, refresh and logout/re-login acceptance tests. This is not claimed as an end-to-end fixed login until those checks succeed.



# Campus Fix — recovery audit and progress

## Current release candidate — 23 October 2026

**Campus Fix v1.0.0-rc.1: NOT READY for controlled pilot or native packaging.** This section supersedes older repair-state notes below; those remain historical records. Active provider is Supabase Auth, not Clerk. All 24 hosted migrations through 013 are applied. Fresh hosted checks preserve all 45 previously exported rows and 13 identities; 2 hostels have 16 floors, but zero configured rooms and zero staff profiles/invitations remain.

Release gate passed 150 tests plus production build. Browser checks passed 320/360/390/430/768/1280 widths; production PWA offline/cache checks passed. Owner confirmed the repaired email link opens setup. Password-login/recovery completion and real camera-to-staff lifecycle are not yet confirmed. Delivery readiness stays off. Aryabhatta 327 needs actual floor/numbering confirmation before insertion.

Git now exists locally on release/v1.0.0-rc.1, baseline c97433a, with a separate source checkpoint. No remote, public deployment, paid service, APK or IPA was created. Prepared repeatable release checks and a CI workflow; hosted CI and preview remain unexecuted. See CAMPUS_FIX_RELEASE_CHECKLIST.md for current gates/evidence/rollback and CAMPUS_FIX_LAUNCH_GUIDE.md for Roman Hinglish instructions.


## Latest: verification-first Student signup (23 October 2026)

Supabase Auth remains the active authority; installed Clerk 7.9.4 is historical and was not reactivated. Migration 202610230012 is applied remotely; all 23 ledger versions match. Mandatory roster approval is removed without deleting roster data. New students need verified exact-domain ownership and provider-stored password enrollment before dashboard access. Google additionally requires provider-owned verified email, issuer, stable subject and custom_claims.hd=nitp.ac.in; Google configuration is still pending. DNS points to Google mail but no live institutional Google token was tested.

Email-only signup uses signInWithOtp to send a link, not a typed code. Password setup uses authenticated Supabase updateUser({password}); server checks provider password presence before and after, avoids intentional replacement of existing passwords, and resumes after refresh/retry. No custom password table or administrative password changes. Backend and RLS gate student access on ownership and completion. Verification alone does not prove current student enrollment.

The additive migration rehearsal preserved every existing application field. Initial 146 tests and build passed; mobile signup passed at 320/390/1280. Real Admin dashboard/session/reload/logout passed again after migration. No real Staff account exists to test. All prior profiles and complaints remain present.

Authorized email test: Supabase accepted a link request to the owner's supplied college mailbox; owner confirmed receipt but the first link did not open setup. Root cause: missing implicit-session fragment handoff. Added /auth/email-session and a same-origin server endpoint which validates the provider session and recent OTP authentication, rather than trusting frontend flags. Fragments are scrubbed immediately and tokens are not logged. A fresh request was accepted after this repair. Owner's final password-save/logout/password-login result is pending; do not claim it passed. The public delivery readiness gate remains off until the whole link flow is accepted; successful delivery to one mailbox does not establish production SMTP reliability.

## Latest verified result — emergency hosted repair completed, 23 October 2026

Final read-only SQL verification confirmed RLS enabled on all 18 public tables, the expected table policies present, the NITP eligibility check installed in the identity function, and all six checked sensitive authentication helpers executable by service_role but not anon/authenticated. Tables intentionally accessed only by authorized server routes have no direct-user policies (default deny).

**The database setup error is resolved on the intended hosted project. This result supersedes all blocked/pending migration notes below, which record earlier investigation.** Owner CLI authentication succeeded. Project `loyufosfiojqvqtdxudn` (campus fix) was ACTIVE_HEALTHY; ledger and dry-run confirmed exactly 11 pending migrations. All `202610230001` through `202610230011` applied successfully, with no seeds, reset, migration repair, paid service or password change. A final ledger retry confirmed all 22 local/remote versions match. The first post-deployment ledger read timed out; retry succeeded.

All eight formerly unavailable tables, both session columns and session RPC now pass live checks. The missing login limiter is installed: its read-only probe reaches SQL (25006 read-only transaction), and a real login POST now reaches password authentication and returns expected 401 for invalid credentials instead of the setup 503. The cause was genuinely unapplied migrations, specifically missing `college_auth_attempt` created by migration 003. The error originates in `lib/validation.ts`, called from `lib/auth-rate-limit.ts` by the shared login API. Safe internal diagnostics were added without bypassing validation.

**Real Admin acceptance PASS:** existing verified Admin authenticated using an owner-authorized provider magic link held only in memory; Admin dashboard loaded; reload restored session; authorized API reached validation; logout cleared access and the protected API then returned 401. No account was created or password changed. Password-based Admin sign-in remains for the owner to test. An initial browser attempt selected an off-screen desktop logout button; rerunning at desktop viewport passed. Evidence: `test-results/emergency-admin-acceptance.json`.

**Preservation PASS:** original 4 profiles, 4 complaints and 12 Auth identities retained with original UUIDs and fields. Four expected backfill history entries were added (total 8); complaint grouping/timestamps changed as rehearsed. No complaint/user was deleted. Evidence: `test-results/emergency-preservation.json`; before snapshot `../.safety/hosted-auth-1792749760190`, after snapshot `../.safety/hosted-auth-1792750155877`. Snapshots are private nontransactional exports, not full backups.

**Local verification:** 140 tests passed, zero failures; production build passed; fresh offline migration rehearsal passed with 18 foreign keys. Evidence: `test-results/emergency-tests.log`, `emergency-build.log`, `emergency-rehearsal.log`. Hosted deployment evidence: `emergency-migration-push.log`, `emergency-migration-after.log`, `emergency-after-audit.log`, `emergency-schema-policies.log` in test-results.

**Owner access:** open private file `../.safety/owner-recovery-1792750153132/open-recovery.html` and use its single-use link to choose your own Admin password. No recovery email was sent. Shared application login: http://localhost:3000/login. Student/Staff successful sign-ins remain untested: current roster is empty, existing 3 students have non-NITP addresses, and no staff account/invitation exists. Configure authorized free email delivery and verify it; approve real current NITP enrollment; issue a real staff invitation from Admin. No fabricated accounts or email-delivery claims were used.

Updated 2026-10-23. This is the current resume record; `PROGRESS.md` and earlier engineering reports are historical.

## A. Overall project status

Continued the existing Next.js/Supabase application without rebuilding it, changing saved environment files, resetting databases, removing accounts, or switching identity providers. **135 automated tests pass; production build and TypeScript pass; lint has zero errors and 35 warnings.** Mobile role/login/logout checks and complaint/browser regressions pass locally. Hosted acceptance remains outstanding; this is not a production-readiness declaration.

One deployment is one college. No shared multi-college backend is selected. Saved configuration is unchanged. The read-only preflight found legacy Clerk-linked profiles and no explicit NEXT_PUBLIC_AUTH_PROVIDER; the code currently defaults to Supabase. This mismatch must be resolved through a controlled identity cutover, not by blindly changing existing accounts. No paid integration was added and no hosted application-data, account or schema mutation was executed during recovery.

### Requirement-by-requirement status after repairs

“COMPLETED & VERIFIED” below means the stated local code/database/UI scope passed executed checks. Provider-dependent acceptance is listed separately rather than implied by these statuses.

| Phase / requirement | Current Status | Evidence | Remaining Work |
|---|---|---|---|
| 1. Architecture, frontend/backend, workflow analysis | COMPLETED & VERIFIED | Source inventory, package/config, auth/routes/layouts, SQL, scripts, docs/logs inspected | No restart required |
| 2. Unified login and automatic role identification | COMPLETED & VERIFIED | `CollegeLogin.tsx`, college route; recovery route tests return stored student/staff/admin roles | Hosted password sign-in acceptance |
| 2/9. Student, staff, admin dashboard routing | COMPLETED & VERIFIED | `RoleWorkspace.tsx`, protected layouts; all three browser routes at 320/390/1280px | Hosted cookie/session rehearsal |
| 2/6. Verified student registration | COMPLETED & VERIFIED | Approved roster + single-use credentials; real SQL tests reject withdrawn approval and replay | College must verify identity when issuing credentials; no real-email verification claim |
| 2/5/6. Admin-controlled staff onboarding | COMPLETED & VERIFIED | Staff route avoids SMTP, issuer checks administrator, invite scope finalized from current database | Hosted provisioning acceptance |
| 2/6. Secure initial administrator | COMPLETED & VERIFIED | Service-only `college_bootstrap_admin`, locked once; browser-role/second-admin tests | Execute operator bootstrap only on a genuinely fresh college |
| 3. Institution decision and management | COMPLETED & VERIFIED | Singleton institution settings, existing admin route/UI, migration tests | Separate deployment/project required for another college; cross-tenant tests not applicable |
| 4. API RBAC / self-elevation prevention | COMPLETED & VERIFIED | `requireUser`, service-only management RPCs, existing route/security tests | Hosted penetration testing not performed |
| 4. Scoped complaint/photo access | COMPLETED & VERIFIED | Existing student ownership and staff hostel/department RLS + regression tests | Real private-object access rehearsal |
| 4/6. Password handling and recovery | COMPLETED & VERIFIED | Provider-managed passwords; hashed 48-hour credentials; current approval checks; recovery route/SQL tests | Real provider reset acceptance |
| 4/5. Disable, reactivate, revoke sessions | COMPLETED & VERIFIED | JWT cutoff plus original session creation time; API/RLS tests reject refreshed old sessions and deleted sessions | Verify actual Supabase `auth.sessions` and two-browser revocation |
| 5. Staff department, hostel scope, access lifecycle | COMPLETED & VERIFIED | Stable profile ID maps original email; synchronized invite/profile updates; current department and scope tests | Hosted admin edit/revoke/reactivate acceptance |
| 5. Audit history | COMPLETED & VERIFIED | `account_audit`, migration/lifecycle tests; operator recovery audit test | Provider audit insertion acceptance |
| 6. Bootstrap-admin account recovery | COMPLETED & VERIFIED | Operator-only `recover-admin`; tests reject missing/inactive target and provider failure | Authorized operator run only when needed; never executed live here |
| 7. Unified profiles / duplicate protection | COMPLETED & VERIFIED | Stable profile/FKs; legacy student and staff identity guards | Existing-provider identity mapping still requires operator rehearsal |
| 7. Safe migrations / existing complaint preservation | COMPLETED & VERIFIED | Full 21-file migration chain; seeded history/assignment/persistence tests | Backup and apply only unapplied migrations remotely |
| 7. Existing user migration / identity cutover | PARTIALLY IMPLEMENTED | Existing provider adapters and duplicate refusal preserve records; no automatic password migration | Map actual profile/Auth IDs in a protected rehearsal; do not flip provider blindly |
| 8. Mobile/desktop login, activation, recovery UI | COMPLETED & VERIFIED | Browser checks at 320/390/1280px; no role selection; credential activation form | Physical-device and hosted checks remain |
| 8. Staff dashboard/mobile management | COMPLETED & VERIFIED | Repaired 320px fixed-grid overflow; staff creation without mandatory phone | No further local defect found |
| 9. Logout and session UI integration | COMPLETED & VERIFIED | Provider route tests; browser logout routing for all roles; SQL deleted-session denial | Actual provider cookie persistence/refresh/logout remains unverified |
| 9. Existing complaint workflow/history | COMPLETED & VERIFIED | Full suite plus submission/compression/admin fixture browser tests at 320/390/430/1280px | Real camera and hosted storage not exercised |
| 10. Build/typecheck/lint/tests | COMPLETED & VERIFIED | `test-results/recovery-*` logs below | 35 non-blocking warnings remain |
| Hosted Auth/Storage/Netlify end-to-end acceptance | IMPLEMENTED BUT UNVERIFIED | Source/config and documented setup exist; no hosted mutations during this session | Apply/configure in authorized test deployment, then execute setup acceptance checklist |

## B. Completed features and repairs this session

1. Recovered the source tree and old evidence. No Git repository exists, so no commit history or exact uncommitted diff can be reconstructed. No destructive Git command or automatic commit was used.
2. Added `202610230009_activation_lifecycle.sql`: check current authorization at issuance, consumption and finalization; expire withdrawn credentials; reject duplicate real-email identities; use current staff department/hostels; keep staff profile/invitation access synchronized; revoke on reactivation too. Existing migrations are unchanged.
3. Added `202610230010_session_lifecycle.sql`: check original Supabase session creation time, so refreshing an old JWT does not bypass revocation. Existing function OID is preserved with CREATE OR REPLACE for RLS dependencies. Provider-owned session rows are read, never modified.
4. Staff API joins college credentials by stable profile ID, shows the original editable email once, and skips SMTP in Supabase mode. The UI explains college credential issuance, makes phone optional, and says “Save staff access”.
5. Operator bootstrap validates identifiers/password bounds. Added operator-only recovery for an existing active bootstrap admin; it advances cutoff before password update and records an audit event. It cannot create, elevate or reactivate users.
6. Fixed staff dashboard grid minimum width to fit narrow screens. Preserved existing layout and complaint workflow.

Session checks follow the documented Supabase session-ID lookup: https://supabase.com/docs/guides/auth/sessions. Hosted schema/permission compatibility must still be rehearsed. Legacy non-alias identities with no session cutoff retain their compatibility path until controlled cutover; new college aliases always use the session check.

## C. Partially completed / externally unverified

Existing populated Clerk-to-college identity cutover is not automatic: preserve profile IDs and all complaint FKs, map actual accounts, then test before changing `NEXT_PUBLIC_AUTH_PROVIDER`. Passwords cannot be transferred blindly. Staff/student verification is college-assisted, not a claim that an internal `.invalid` alias verifies a real email address.

No hosted account creation, password reset, migration, storage deletion, Netlify deployment or physical phone capture was executed. Existing credentials/configuration were neither printed nor overwritten. Local UI fixtures do not substitute for a real backend; real SQL tests run the application migrations in PGlite.

## D. Prioritized pending checklist

- [ ] Back up the existing installation and inspect which migrations are already applied.
- [ ] Rehearse actual identity mappings and the two new migrations against a protected test copy; check `auth.sessions(id,user_id,created_at)` read permissions for the migration-owned SECURITY DEFINER function.
- [ ] In the selected free deployment, verify real activation/login/refresh/logout, staff scope changes, recovery and old-session denial using two browsers.
- [ ] Complete hosted complaint/photo/private-access/verified-cleanup checks in `docs/ZERO-COST-SETUP.md`.
- [ ] Verify provider Free plans/no billing and deploy only after acceptance. No college server is available.
- [ ] Triage the 35 lint warnings separately if desired; no warning was suppressed to pass checks.

## E. Current task and recovered interruption point

Local recovery/repair milestone is finished. Current next task is hosted identity and migration rehearsal, not another frontend rewrite.

Evidence at recovery: newest files were `ZERO-COST-DELIVERY.md` and successful browser results, followed by setup docs/build/lint logs; newest schema file was `202610230008_group_counts.sql`. No truncated source or half-written migration was found. The exact historical interruption cannot be proven without Git. The first unresolved integration was the newer college-activation flow meeting the older staff/email lifecycle. It was repaired before unrelated work. A later browser test exposed the narrow staff-grid defect, also repaired.

## F. Important files modified

- `supabase/migrations/202610230009_activation_lifecycle.sql` (new)
- `supabase/migrations/202610230010_session_lifecycle.sql` (new)
- `lib/auth.ts`
- `app/api/auth/college/route.ts`
- `app/api/admin/staff/route.ts`
- `app/admin/staff/page.tsx`, `app/staff/page.tsx`
- `scripts/zero-cost-operator.mjs`, `scripts/admin-recovery.mjs` (new helper)
- `tests/recovery-auth.test.mjs`, `tests/operator-recovery.test.mjs`, `tests/recovery-browser.mjs` (new)
- `tests/feature-flows.test.mjs` (obsolete SMTP expectation corrected)
- `README.md`, `PROGRESS.md`, `docs/ZERO-COST-SETUP.md`, `docs/ZERO-COST-DELIVERY.md`, this file

## G. Executed tests and evidence

| Check | Result | Evidence |
|---|---|---|
| Full automated suite | 135 passed, 0 failed | `test-results/recovery-tests.log` |
| Additive schema/preservation/RLS | Pass within full suite; 21 migrations | migration, admission lifecycle and recovery test files |
| Production build, selected Supabase mode | Pass | `test-results/recovery-build.log` |
| Separate TypeScript check | Pass | `test-results/recovery-typecheck.log` |
| ESLint | 0 errors, 35 warnings | `test-results/recovery-lint.log` |
| All roles: login, activation form, dashboard, logout | Pass at 320/390/1280px, isolated fixtures | `test-results/recovery-browser.json`, `.log` |
| Staff save without phone/email delivery dependency | Pass; screenshot inspected | `test-results/recovery-staff-mobile.png` |
| Existing complaint/photo/admin UI | Pass at 320/390/430/1280px, isolated fixtures | `test-results/recovery-complaint-browser.log`, `zero-cost-browser.json` |
| Actual local production public pages | Home/login layout, protected APIs 401, foreign-Origin auth 403, offline fallback/cache pass | `test-results/recovery-public.log`, `zero-cost-public.json` |
| Live provider sessions/remote migrations/real camera/production deployment | NOT RUN | Setup acceptance checklist; no success claimed |

Recovery failures retained honestly: first three new SQL tests initially failed due to invalid short hostel names in the fixture, before reaching their intended assertions; fixed the fixture. The SMTP-call test demonstrated a real failure. The first complete rerun had 129/130 pass because one older test expected SMTP delivery; updated that expectation for college activation. A real staff-dashboard 320px overflow was reproduced and repaired. Final checks above pass. No failure was hidden by relaxing application security.

## H. Known issues / blockers

No known failing local build/test remains. Thirty-five lint warnings remain. Read-only hosted checks and a fresh local snapshot rehearsal are now complete (see the milestone below). Actual hosted activation/recovery and deployment acceptance remain unverified. The free stack has bounded usage and possible suspension; no unlimited hosting or 10,000 concurrent-user claim is made. No new service, payment or billing option was introduced.

Operator recovery tests use provider doubles; hosted password semantics still need acceptance. Privileged helper functions require migrations before deploying the new application code. Existing source includes historical scratch/operator scripts: do not execute them against a real backend without inspecting their effects.

## I. Exact next action

Read this file and `docs/ZERO-COST-SETUP.md`. First inspect the authorized test deployment's migration ledger and identity mappings, without changing the saved production auth-provider switch. Back up/rehearse, apply only missing migrations (including 009 and 010), then execute the two-browser activation/recovery/revocation checklist with real authorized test users. If no authorized hosted environment is available, report that specific prerequisite; do not reset data, invent test successes, repeat completed local work, or introduce paid services.


## Final milestone — hosted readiness recovered and migration prepared

Read-only checks reached the configured Supabase project successfully. Existing profiles/complaints/assignment/attachment tables are available and the evidence bucket is private. New admission/activation/audit/storage-policy/room tables returned PGRST205, and the new session RPC returned PGRST202. The signed-in dashboard confirms the **Free** plan and the latest applied migration **202610220001_repair_optional_columns**. The matching project has ten pending migrations, 202610230001 through 202610230010. Legacy Clerk-linked profiles are present. No explicit auth-provider environment switch is set, so the current code selects Supabase; do not confuse a passing local build with a usable migrated hosted login.

The dashboard displayed “Unhealthy” and a provider technical-issue banner, although REST reads and the read-only SQL query succeeded. Recheck project health before a live migration. No paid service or upgrade was selected.

A read-only SQL Editor query confirmed `auth.sessions.id/user_id` are UUIDs, `created_at` is timestamptz, and the migration ledger has `version`, `name`, `statements`. Dashboard access is available; missing credentials are **not** the blocker.

A fresh current application-row/identity snapshot was saved in the gitignored local `test-results/recovery-snapshot-1792699380559/records.json`. Treat it as private; never publish it. It is not a transactional full PostgreSQL/Auth-password/storage backup. Rehearsal rebuilt the baseline schema in isolated PGlite, restored current rows, recomputed generated columns, and applied all ten pending migrations. Profile identities, complaint ownership and assignments were preserved. The older saved-backup rehearsal also passed. Initial preparation attempts correctly stopped on an absent historical table and then a generated-column insert; the snapshot/restorer was corrected before the successful final rehearsal. Neither attempt changed the hosted database.

New evidence:
- `test-results/recovery-backend-preflight.log`: existing backend and private bucket reachable.
- `test-results/recovery-backend-readiness.json`: missing new schema and existing legacy identities.
- `test-results/recovery-current-rehearsal.json`: successful fresh snapshot rehearsal, exact files and bundle digest.
- `test-results/recovery-restore-rehearsal.log`: older saved-backup rehearsal.
- `scripts/prepare-recovery.mjs`: read-only snapshot + local rehearsal, never executes hosted SQL.
- `docs/PENDING-RECOVERY-MIGRATIONS.sql`: exact reviewed ten-migration bundle, each migration and ledger entry in its own transaction. Do not rerun an applied block.

**Current status: live application-schema changes are BLOCKED pending action-time confirmation required by the browser tool's Computer/Browser Use Confirmation Policy for security-sensitive authentication/RLS permission changes.** No skill imposed this pause. Local implementation, tests, snapshot and reviewable SQL preparation are complete. The SQL Editor is left on the completed read-only compatibility query, not executable migration SQL.

**Next action:** obtain confirmation to apply the linked pending migration bundle to the existing CampusFix Supabase project; recheck health and the migration ledger; refresh the snapshot if data changed; apply only still-pending blocks; verify tables, RPCs and preserved data. Do not reset passwords, change provider selection, or cut over existing identities as an incidental side effect. Then perform the separately documented identity mapping and hosted acceptance. No permission is needed to repeat read-only investigation.
## Emergency login repair — 23 October 2026 (current status)

**Hosted repair is blocked by Supabase CLI authentication. Login is NOT restored. This section supersedes earlier deployment/confirmation notes below.** The user has authorized safe migration deployment; another permission confirmation is not required. The missing prerequisite is an authenticated management session.

### Verified root cause and login trace

`components/CollegeLogin.tsx` submits the shared form to `app/api/auth/login/route.ts`. That route calls `limitAuth` in `lib/auth-rate-limit.ts` before password authentication. Its first RPC, `public.college_auth_attempt(p_key)`, returns HTTP 404 / `PGRST202` on the intended hosted project. `databaseError` in `lib/validation.ts` converts this to HTTP 503 and the exact public text “Database setup is incomplete. Ask your administrator to run the CampusFix migrations.” `lib/http.ts` serializes it and the form displays it. A real local POST against the configured hosted backend reproduced that 503 today; it never reached password verification.

This is a real missing API schema object, not a speculative readiness flag. The function is created in `202610230003_college_activation.sql`. Its backing table `auth_attempts` is also unavailable. Missing session columns and eight missing tables corroborate incomplete deployment. The current CLI ledger cannot yet distinguish every unapplied migration from schema drift; do not mark any migration applied based on REST probes alone.

### Target and preservation

Active provider: Supabase. Browser, SSR and service clients all use `NEXT_PUBLIC_SUPABASE_URL`, matching linked project `loyufosfiojqvqtdxudn` at `https://loyufosfiojqvqtdxudn.supabase.co`. Current provider selection defaults to Supabase and rejects Clerk; historical Clerk dependencies/mapping remain but do not authenticate this flow. Service and anonymous API credentials work; no management token is available to the CLI. No credentials are recorded here.

Fresh read-only audit: `test-results/hosted-auth-audit.json` and `test-results/emergency-hosted-audit.log`. Available tables: profiles, hostels, staff_invites, staff_hostels, complaints, complaint_updates, notifications, call_jobs, complaint_assignments, complaint_attachments. Counts remain 4 profiles (1 admin, 3 students, 0 staff), 4 complaints, 4 complaint updates, 10 notifications, 2 hostels, 1 staff-hostel mapping, and 12 Auth identities. All existing profile UUID/email pairs match Supabase identities. All three existing student emails require college verification. No user/password/complaint changes were made remotely.

Unavailable tables (`PGRST205`): student_admissions, college_credentials, account_audit, institution_settings, storage_policy, evidence_cleanup, auth_attempts, hostel_rooms. Session columns return `42703`; college_session_valid returns `PGRST202`. Anonymous profile/complaint/invitation reads expose zero rows (permission denied); invalid provider credentials are rejected. These are limited live permission checks, not proof that the new hosted RLS policies have been deployed.

Private fresh snapshot: `../.safety/hosted-auth-1792749760190/records.json`. This is a nontransactional application-row and identity export, not a full database/Auth-password/storage backup. The offline rehearsal applies all 11 candidate migrations to this snapshot, checks 18 foreign keys, and verifies preservation of existing records. The grouping backfill intentionally updates complaint timestamps and adds timeline events; it does not remove complaints.

### Migration state and changes this turn

The canonical directory has 22 migrations. Historical dashboard evidence recorded baseline through `202610220001_repair_optional_columns`; current candidate range is `202610230001` through `202610230011` (admission, zero-cost settings, activation, grouping, storage, identity repair, rooms, counts, activation lifecycle, session lifecycle, NITP policy). SQL bundles in docs are deployment artifacts, not additional migrations. **Applied remotely this turn: none.** No reset, seed, migration repair, billing change, or alternate provider was used.

`supabase migration list --linked` failed with `AccessTokenRequiredError`: “Access token not provided.” Therefore dry-run/push must wait for owner CLI authentication and a fresh ledger check. REST access to the internal ledger is disallowed (`PGRST106`); the service key cannot replace CLI management credentials.

Added safe internal logging for missing-schema errors: provider code and developer operation label `auth.rate_limit.college_auth_attempt`. Provider error text, credentials, emails and query values are excluded. The legitimate validation and public error remain intact. Added a regression test that verifies the limiter fails closed and logs no private provider details. Enhanced the hosted audit with a read-only GET RPC probe.

### Owner action and remaining acceptance

The official CLI owner login has been opened and is waiting for its verification code. Complete that sign-in using the account that owns Campus Fix. Do not paste passwords, service keys or personal access tokens into chat. If the session expires, run `supabase login` from an owner terminal using the installed CLI, then continue from this application directory:

```powershell
supabase migration list --linked
supabase db push --linked --dry-run
# After confirming target, actual ledger, current backup and reviewed pending SQL:
supabase db push --linked
supabase migration list --linked
```

Use the installed executable under `../.runtime/npm-cache/_npx/c34c3565ecb5471d/node_modules/@supabase/cli-windows-x64/bin/supabase.exe` if `supabase` is not on PATH. Do not use `--include-seed`, database reset or blind migration repair. If project linking needs a database password, enter it privately in the owner terminal.

After deployment: rerun schema audit, compare preserved rows, verify actual RLS policies and function permissions, then restore the existing admin via the owner recovery script and test real login/dashboard/logout/session restoration. Admin authentication is NOT verified; no authorized password/session was available and the app is blocked before authentication. Student and staff authentication are NOT verified: no eligible current student or staff profile exists. Approved roster plus verified college email and admin-issued staff invitation are still required. Email delivery also remains unconfigured and untested; migration deployment alone does not establish inbox delivery. Local tests and builds are not hosted-login evidence.

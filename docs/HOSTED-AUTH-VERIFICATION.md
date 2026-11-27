# Hosted authentication investigation — 2026-10-23 IST

**Status: BLOCKED. No hosted migrations were applied in this investigation.**

## Root cause and target

The local application is ahead of the hosted schema. The current default is Supabase Auth, with a unified college password/activation route; Clerk remains an explicit compatibility provider. `.env.local` has no `NEXT_PUBLIC_AUTH_PROVIDER`, so the effective provider is Supabase. The old database README incorrectly said Clerk was the default; it has been corrected.

The configured URL and `supabase/.temp/project-ref` both identify `loyufosfiojqvqtdxudn` (`campus fix` in cached project metadata). Live REST and Auth requests succeed. This confirms the workspace targets the linked project; independent deployed hosting environment variables were not available for comparison. `APP_URL` is local (`http://localhost:3000`). URL, anonymous key and service-role key are configured and usable. No management access token or PostgreSQL password was found in the inspected environment.

Live checks found eight unavailable tables (`PGRST205`): `student_admissions`, `college_credentials`, `account_audit`, `institution_settings`, `storage_policy`, `evidence_cleanup`, `auth_attempts`, and `hostel_rooms`. Profile session columns fail with `42703`; `college_session_valid` fails with `PGRST202`. The login endpoint calls `college_auth_attempt` before password authentication, and protected user resolution selects the missing session column. Missing migration dependencies therefore directly block the existing flow. REST schema-cache errors alone cannot substitute for catalog inspection.

The installed Supabase CLI (2.119.0) was executed against the linked project. `migration list --linked` failed with `AccessTokenRequiredError`. The service-role API key does not supply CLI management authentication. The migration ledger is not REST-exposed (`PGRST106`). Thus the exact live ledger and catalog of policies/triggers/functions remain unavailable. Historical notes report an earlier deployment through `202610220001`, but that history was not independently verified in this run. The original reason deployment was skipped cannot be established from these observations.

## Migration status

All 21 SQL files are present locally; no migration was regenerated, modified, executed remotely, or manually marked applied. No persistent local Supabase migration ledger was verified. Tests use isolated PGlite databases.

The first 11 files, through `202610220001_repair_optional_columns`, are the rehearsal baseline, consistent with historical reports and available hosted baseline tables. Their individual remote ledger status is **unverified**.

The following ten files are **deployment candidates, blocked pending CLI history verification**:

| Version | File suffix / responsibility |
|---|---|
| 202610230001 | admission_lifecycle: approval, account management, session cutoff |
| 202610230002 | zero_cost: storage controls, issue grouping, paid-call suppression |
| 202610230003 | college_activation: credentials and login rate limiting |
| 202610230004 | group_workflow: group actions and operator bootstrap |
| 202610230005 | storage_reconciliation: private evidence inventory |
| 202610230006 | identity_repair: activation identity and staff synchronization |
| 202610230007 | hostel_rooms: room directory and reference guards |
| 202610230008 | group_counts: RLS-scoped counts |
| 202610230009 | activation_lifecycle: invitation/recovery checks |
| 202610230010 | session_lifecycle: revoked-session checks |

## Data safety and SQL review

A fresh paginated application export is stored privately at `../.safety/hosted-auth-1792700718443/records.json`. It contains 4 profiles (3 students, 1 admin, 0 staff), 2 hostels, 1 staff-hostel relation, 4 complaints, 4 timeline entries, 10 notifications and 12 Auth identity descriptors. Staff invitations, call jobs, complaint assignments and attachment rows were empty. This is a nontransactional application export, **not** a complete backup: Auth password hashes, sessions, and storage bytes are excluded.

The ten candidate migrations were inspected. They add schema and replace/restrict functions; they do not drop application tables or truncate records. DELETE statements inside function bodies implement scoped credential expiry, staff assignment replacement, or future evidence cleanup, rather than deleting existing records during deployment. The zero-cost migration schedules existing verified evidence for future cleanup, so that worker and storage inventory must be reviewed before deployment. No worker was invoked here. The session function reads `auth.sessions` without changing provider-managed rows.

An offline rehearsal restored the export onto a modeled baseline, revalidated 18 foreign-key constraints, then applied all ten candidates. It preserved existing rows and existing field values except complaint `updated_at`. The issue-group backfill sets `issue_group_id`, updates timestamps, and appends one `Complaint details updated.` timeline event per complaint via the existing trigger (4 new entries in this rehearsal). Original timeline records and complaint ownership remain intact. This is a fixture-based rehearsal, not a hosted schema clone.

RLS remains enabled. Reviewed new credential, audit and rate-limit tables revoke browser access; privileged functions use service-role grants and backend actor checks. Actual hosted RLS tests with student/staff/admin sessions remain outstanding.

## Authentication and validation results

| Check | Actual result |
|---|---|
| Hosted REST and Auth connectivity | PASS |
| Configured URL matches linked project | PASS |
| Required hosted authentication schema | FAIL: missing dependencies above |
| Remote migration history consistent | BLOCKED: CLI authentication missing |
| Student sign-in | NOT VERIFIED: no supplied authorized credentials; current college aliases absent |
| Staff sign-in | NOT VERIFIED: no staff profile exists |
| Admin sign-in | NOT VERIFIED: existing admin has no college alias |
| Invalid password | PASS against live Supabase Auth: `invalid_credentials`, HTTP 400; not an application login success |
| Anonymous private data reads | PASS: profiles, complaints and staff invitations denied with `42501`; zero records exposed |
| Student denied admin API | Local regression coverage passes; live authenticated test NOT RUN |
| Persistence, refresh, expiration, logout, deactivation, recovery | Local regression coverage passes; live authenticated acceptance NOT RUN |
| Existing data preservation | No hosted application records changed; offline rehearsal passes |
| Regression suite | PASS: 135 tests, 0 failed/skipped on bundled Node 22.16.0 |
| Production build | PASS on bundled Node 22.16.0 |

The initial system Node 24 test run had stream/file-access errors; the project's bundled Node 22 run passed. Sandbox worker restrictions required rerunning tests/build outside the sandbox. Logs: `.hosted-auth-tests.log` and `.hosted-auth-build.log`.

There is a separate account transition blocker: zero profiles use `@login.campusfix.invalid`, which `/api/auth/college` derives from the login ID. One existing profile is Clerk-linked. All four profiles have matching Supabase identity IDs/emails, but no authorized passwords were supplied. Applying schema alone does not convert these accounts. Preserve their IDs, roles and complaint foreign keys during any verified transition; do not create a replacement administrator or reset existing passwords merely to pass tests. Existing operator bootstrap correctly refuses a second administrator. No such changes were attempted.

## Exact CLI continuation

Run from `C:\Users\sujit\Downloads\campusfix-ai-starter\campusfix-ai` in PowerShell. The cached CLI already exists; no installation or paid service is required:

```powershell
$campusSupabase = '..\.runtime\npm-cache\_npx\c34c3565ecb5471d\node_modules\@supabase\cli-windows-x64\bin\supabase.exe'
& $campusSupabase login
& $campusSupabase migration list --linked
& $campusSupabase db push --linked --dry-run --skip-vault
```

Complete login locally; never paste tokens into chat or commit them. If CLI then requests a database password, supply it interactively or through a securely configured `SUPABASE_DB_PASSWORD`. The linked reference already matches the app. Do not relink to another project or run `db reset`. There is no `config.toml` in this checkout; CLI execution has not yet progressed beyond authentication, so any additional configuration prerequisite must be resolved after login, without initializing a replacement database.

Recheck the live ledger/catalog, refresh the export, and confirm the dry run contains only genuinely missing reviewed files before executing:

```powershell
& $campusSupabase db push --linked --skip-vault
& $campusSupabase migration list --linked
node --env-file=.env.local scripts/audit-hosted-auth.mjs
```

The `--skip-vault` and `--dry-run` flags were verified with installed CLI help. Do not use `migration repair` or the old manually assembled SQL bundle to bypass missing access. A full CLI dump can be taken if PostgreSQL/Docker tooling becomes available; neither was found on PATH here. After schema verification, complete the identity transition and real role/session tests before claiming success. Official workflow: [Supabase database migrations](https://supabase.com/docs/guides/deployment/database-migrations).

## Files changed and remaining work

- Added `scripts/audit-hosted-auth.mjs`: project-match guard, live schema probes, private export, role/identity counts, anonymous-denial and invalid-password checks; no SQL deployment or credential output.
- Added `scripts/rehearse-hosted-auth.mjs`: offline restore, FK validation and record-preservation rehearsal.
- Corrected `supabase/README.md`: current provider and complete migration inventory.
- Added this report; wrote sanitized evidence to `test-results/hosted-auth-audit.json`, `test-results/hosted-auth-rehearsal.json`, and refreshed `test-results/recovery-backend-readiness.json`.

**Unresolved:** management authentication, exact hosted migration ledger/catalog, migration deployment, existing-account transition, legitimate student/staff/admin acceptance sessions, and deployed hosting-variable comparison. No paid features, billing, provider changes, database resets, RLS bypasses, or password resets were introduced. Final status remains **BLOCKED**, not HOSTED AUTHENTICATION VERIFIED.

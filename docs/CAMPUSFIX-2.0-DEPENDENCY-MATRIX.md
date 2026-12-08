# CampusFix 2.0 Dependency and Feature Migration Matrix

Inventory taken 2026-12-04 from application pages, route handlers, server utilities, scripts, deployment functions and tests. Historical audit tooling is preserved separately; it is not a runtime replacement.

The isolated source database currently reports 20 public base tables, no public views, 56 public SQL functions, 24 migration-ledger rows and zero `complaint-evidence` storage objects. The complete catalog is retained in the previous implementation audit; the mappings below cover the application tables and current replacement schema.

| Source table | Target table | Mapping notes | Status |
|---|---|---|---|
| `profiles` | `app.profiles` | Stable UUID intended; source email/provider IDs must be removed from runtime identity; convert to unique username and preserve role/status/version | Not migrated |
| `hostels` | `app.hostels` | Stable UUID, floor numbering and archive state need reconciliation | Schema partial; not migrated |
| `hostel_floors` | `app.hostel_floors` | Stable UUID/ordinal/label | Schema partial; not migrated |
| `hostel_rooms` | `app.hostel_rooms` | Stable UUID, block/floor/room and review flags | Schema partial; not migrated |
| `staff_hostels` | `app.staff_hostels` | Preserve staff-to-hostel mapping | Not migrated |
| `complaints` | `app.complaints` | Preserve IDs, ownership, timestamps, status, triage, assignment, grouping, archive and resolution fields; target currently omits some source columns | Schema incomplete; not migrated |
| `complaint_updates` | `app.complaint_updates` | Preserve event IDs, actor, note and timestamp | Schema partial; not migrated |
| `complaint_assignments` | `app.complaint_assignments` | Preserve current and historical assignments | Schema partial; not migrated |
| `notifications` | `app.notifications` | Preserve ID, recipient, complaint link, read status and timestamp | Schema partial; not migrated |
| `call_jobs` | `app.call_jobs` | Preserve outbox status/history while removing external provider dispatch from target runtime | Schema partial; not migrated |
| `complaint_attachments` | `app.complaint_attachments` | Preserve metadata only after filesystem object checksum reconciliation | Not migrated |
| `evidence_cleanup` | `app.evidence_cleanup` | Preserve pending retry leases only when associated files reconcile | Schema partial; not migrated |
| `account_audit` | `app.account_audit` | Preserve IDs/actor/action/target/details/timestamp; target identity references need username mapping | Schema partial; not migrated |
| `auth_attempts` | `app.auth_attempts` | Reset transient counters or migrate only hashed non-PII keys | Schema partial; not migrated |
| `staff_invites` | `app.staff_invites` | Replace email invitation with Admin-created username and single-use hashed offline setup token | Schema incompatible; not migrated |
| `college_credentials` | `app.staff_setup_tokens`, `app.password_reset_tokens` | Do not copy plaintext or reusable token; only valid records may be reissued through offline flow | Not migrated |
| `student_admissions` | `app.student_admissions` | Legacy email/approval model is not part of 2.0; decide whether to preserve as audit archive with email values sealed/offline | Not migrated |
| `student_identity_verifications` | `app.student_identity_verifications` | Preserve audit provenance but do not claim self-declared identity is verified | Schema partial; not migrated |
| `institution_settings` | `app.institution_settings` | Remove support-email authentication dependency; retain non-auth settings | Schema partial; not migrated |
| `storage_policy` | `app.storage_policy` | Reconcile quotas with local filesystem storage policy | Schema partial; not migrated |

The 56 source SQL functions include complaint event/assignment triggers, RLS helpers, staff and account management, credential lifecycle, student email/identity verification, hostel room import, issue grouping, notification/call claiming and evidence cleanup. None has been exhaustively ported. A source function inventory can be regenerated read-only from the isolated DB using `pg_proc`; no hosted project was queried.

| Existing implementation | CampusFix 2.0 replacement | Tests / evidence | Status |
|---|---|---|---|
| Supabase Auth email/OTP callback (`app/auth/callback`) | Retired route; Auth.js Credentials endpoint (`app/api/auth/[...nextauth]`) | Callback rejection tests; real production-runtime Credentials browser test | Student login path verified; legacy callbacks retired |
| Supabase email registration (`app/api/auth/register`) | PostgreSQL `app.register_student`, Argon2id hash, Student role set server-side | Route tests, target DB smoke check and real UI registration/login | Student flow verified in disposable local database |
| Supabase email recovery and fragment sessions | Email endpoints return 410; admin-assisted offline recovery pending | Retired callback/recovery tests | Email path disabled; supported recovery not implemented |
| `lib/auth.ts` Supabase/Clerk identity resolution | Auth.js JWT + signed transaction context in `lib/database.ts` | Target DB smoke check; complete request-role tests pending | Legacy utility still active in many callers |
| `proxy.ts` Supabase/Clerk middleware | Lazy Auth.js session check and role-path routing | Proxy tests and real Playwright Student login/dashboard/logout | Student page gate verified; API session checks still mixed |
| Student dashboard and profile (`app/student`, `app/api/me`) | Local PostgreSQL profile queries | Real Student dashboard and session checks in production-runtime browser | Profile/session slice verified; complaint history and operations remain legacy |
| Complaint submission, queue, updates, resolution (`app/api/complaints`, `app/api/issues`) | Parameterized PostgreSQL query/service layer with RLS context | Legacy PGlite security tests only | Not migrated |
| Hostel, floor, room and resident management (`app/api/hostels`, `rooms`, `floors`) | PostgreSQL transactions and role-checked functions | Legacy SQL migration tests only | Not migrated |
| Supabase private Storage (upload, photo, cleanup) | Private `complaint-evidence` bucket via server-only service client; API authorization and attachment quota remain in CampusFix | Storage adapter tests plus read-only hosted preflight on 2026-12-08 | Adapter now targets Supabase Storage; legacy local-disk objects are not migrated or reconciled |
| Notifications and call/message outboxes | PostgreSQL outbox worker; in-app notifications retained | Legacy queue tests; not run against target PG | Not migrated |
| Twilio voice and WhatsApp (`lib/calls.ts`, `lib/whatsapp.ts`) | No provider in target runtime; local in-app notifications | Legacy tests still exercise provider code | Not migrated/retired only by explicit product decision |
| Admin staff invitations and user management | Local PostgreSQL account lifecycle, setup-token hash, password reset and audit | No 2.0 account lifecycle tests beyond bootstrap smoke test | Not migrated |
| Supabase admin/bootstrap and migration scripts | `scripts/admin-bootstrap.mjs` using restricted local DB role | Persistent CLI bootstrap and duplicate rejection on disposable clone | Bootstrap verified; full account lifecycle remains incomplete |
| Netlify scheduled jobs and Supabase RPCs | Local scheduled task runner and SQL claim functions | No target job tests | Not migrated |
| Admin export, archive, restore and storage dashboard | Local SQL exports and private storage manifest | No target feature tests | Not migrated |
| Historical Supabase audit/config/migrations | Retained untouched as audit source and archive | Existing source stack remains healthy on 55431–55435 | Preserved; not an approved 2.0 runtime dependency |

## Remaining runtime dependency scan

Supabase client, RPC and storage references remain in `lib/auth.ts`, `lib/supabase-server.ts`, `lib/supabase.ts`, `lib/attachments.ts`, `lib/complaint-list.ts`, `lib/auth-rate-limit.ts`, `lib/calls.ts`, `lib/whatsapp.ts`, admission/onboarding/revocation utilities, and protected route handlers under `app/api`. Clerk imports remain in `components/ClerkSession.tsx`, `components/WorkspaceLayout.tsx`, `app/auth/complete`, `lib/clerk-auth.ts`, and session revocation utilities. Historical operator/audit scripts also import Supabase. Twilio remains in call/message utilities. These packages and modules must stay until each runtime caller has a tested replacement; they are currently a cutover blocker.

The app still contains email-oriented screens and endpoints (`/auth/email-session`, `/auth/recovery`, `/auth/setup-password`, `/api/auth/reverify`, `/api/auth/student-password`, `/api/auth/google`, `/api/auth/verify`, `/api/auth/college`) that need retirement or replacement. Disabled routes must not be presented as working account recovery or invitation features.

# CampusFix deployment and Clerk cutover

## Current status

Updated 2026-10-22: the paused hosted project was resumed and migrations through 202610220001 were applied. Supabase now trusts the configured Clerk issuer after explicit approval. Clerk-side Supabase activation is now enabled. The real account reaches /admin, loads all four existing complaints and notifications, and retains them after repeated setup and full refresh. See ACCOUNT-SYNC-REPAIR.md for evidence and the preserved-data backup. Do not treat this as a completed production release.

## Environment and launch

Use Node 22 or newer. From the application directory:

```powershell
Set-Location C:\Users\sujit\Downloads\campusfix-ai-starter\campusfix-ai
$env:PATH = 'C:\Users\sujit\Downloads\campusfix-ai-starter\.runtime\node-v22.16.0-win-x64;' + $env:PATH
npm.cmd ci
# Only if .env.local does not exist:
if (!(Test-Path .env.local)) { Copy-Item .env.example .env.local }
# Populate .env.local locally; never paste keys into source or logs.
npm.cmd run dev
```

Use http://localhost:3000. If another development server already owns port 3000, reuse it or choose another port and set APP_URL to that exact origin. A prior development server was left running during this work.

For local production verification:

```powershell
npm.cmd run build
npm.cmd run typecheck
npm.cmd start
```

Required names: `NEXT_PUBLIC_AUTH_PROVIDER=clerk`, `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `APP_URL`, `ADMIN_EMAILS`. Only public keys belong in NEXT_PUBLIC variables. Public values/provider choice are embedded at build time: rebuild after changing them. No passwords belong in environment files for normal application operation.

## Identity provider

1. Use a Clerk development instance for testing and a production instance for deployment. Match publishable and secret keys to the same instance. Enable email/password sign-in, sign-up and password recovery; require verified email. Session duration/revocation is managed by Clerk, not application localStorage.
2. Configure the allowed HTTPS deployment origins and `/login`, `/signup`, `/auth/complete` redirects. The app uses supported Clerk SignIn, SignUp and UserProfile widgets; `/account` provides password/account management.
3. In Supabase Authentication, enable the native Clerk third-party integration using the exact Clerk issuer. Enable the Clerk Supabase integration as described in the official native integration setup so tokens carry the authenticated role. Use the current native session token, not an old Supabase JWT template. Never expose the service-role key to solve RLS failures.
4. After sign-in, `/auth/complete` calls an authenticated, same-origin synchronization route. It obtains the primary verified email from Clerk server-side and provisions by `(clerk_issuer, clerk_user_id)`. Client metadata has no role authority.
5. An existing profile is linked automatically only when its email matches both the verified Clerk primary email and its confirmed legacy Supabase account. Internal UUIDs and complaint foreign keys remain unchanged. Conflicting mappings or unverified legacy identities require administrator investigation. Deactivated profiles remain blocked even when their email is in ADMIN_EMAILS.
6. Existing passwords are not copied. Users need a verified Clerk account and a Clerk-managed credential/recovery flow. Plan the communication and account transition before switching production. Keep a verified existing-student test case and confirm the same complaint UUID before and after linking.

References: [Clerk Next.js quickstart](https://clerk.com/docs/nextjs/getting-started/quickstart), [Supabase native Clerk integration](https://supabase.com/docs/guides/auth/third-party/clerk), [Clerk UserProfile](https://clerk.com/docs/nextjs/reference/components/user/user-profile).

## Database migration and recovery

There are eleven ordered files under `supabase/migrations`. The new migrations are `202610210001_pagination_audit_storage.sql` and `202610210002_clerk_identity.sql`; they depend on the October 20 reconciliation migration. Do not rerun already-applied files or use the legacy schema reset script.

Before applying to an existing deployment, take a provider database backup plus a storage-object inventory, verify restoration into a separate test project, and record counts/IDs for profiles, complaints and history. Inspect unresolved duplicate emails, inactive memberships and verified legacy ownership before enabling linking. Rehearse all migrations on the restored copy. The generated queue column and indexes can lock/rewrite tables; schedule a maintenance window appropriate to the dataset.

New schema preserves existing rows and internal UUIDs. The profile foreign key to auth.users is intentionally removed so Clerk-only users can have internal UUIDs; complaint/profile relationships remain enforced. New historical assignment entries represent the current assignment at migration time, not invented past actors. Existing attachment paths remain valid; only new uploads require tracked metadata.

Prefer forward repair. For an authentication rollback, keep the new schema and current code, set `NEXT_PUBLIC_AUTH_PROVIDER=supabase`, rebuild and redeploy. Legacy verified accounts remain usable. Clerk-only users do not automatically have Supabase passwords/accounts; keep those users in maintenance or forward-fix Clerk. Do not delete their profiles or reconstruct the old auth.users foreign key across unmapped users. Restoring the source snapshot alone is insufficient after migrations because the old upload route does not create attachment metadata.

No destructive down migration is supplied. A database restore must account for writes since the backup and storage consistency; validate that recovery separately before production.

## Storage and jobs

The `complaint-evidence` bucket must be private with a 5 MB maximum and JPEG/PNG/WebP allowlist. New uploads record ownership, type, bytes and pending state before storage writes. Complaint insertion attaches the metadata in the same database transaction; failures never create successful complaints. Historical files are not automatically deleted. The read API produces five-minute signed URLs after authorization through the user's RLS token.

Configure a scheduler to POST `/api/jobs/dispatch` every minute with `Authorization: Bearer <CRON_SECRET>`. It processes calls/messages and removes up to 25 abandoned tracked uploads older than 24 hours. Failed storage removals retain metadata for retry. Files uploaded before this tracking migration cannot be safely identified as abandoned automatically and need a separate audited inventory.

Twilio/WhatsApp credentials are optional only if those delivery features are not required. Verify real calls/messages, signed callbacks and scheduler failures with safe test recipients before claiming delivery works. No messages or calls were sent during this task.

## Local verification

```powershell
npm.cmd test
npm.cmd run lint
npm.cmd run build
npm.cmd run typecheck
npm.cmd run benchmark:database
# In another terminal (loopback-only, isolated components, no auth bypass):
npm.cmd run test:ui:serve
# With real production server running on port 3000:
npm.cmd run test:browser
npm.cmd run test:browser:security
$env:BENCH_LABEL='after-production'
$env:TEST_BASE_URL='http://localhost:3000'
npm.cmd run benchmark:browser
npm.cmd run check:backend
```

Browser scripts use installed Chrome at `C:/Program Files/Google/Chrome/Application/chrome.exe`; set CHROME_PATH for another installation. The UI harness binds only `127.0.0.1:3102` and never runs application authentication or a database. Do not deploy it. Mocked UI tests do not demonstrate working credentials or hosted persistence.

## Required release checks

With explicitly designated nonproduction accounts A, B, staff and admin, verify: registration and email verification; wrong-password rejection; correct login; refresh/navigation; browser close/reopen according to configured policy; logout and revoked-session rejection; re-login; password change followed by old-password rejection and new-password acceptance; recovery email completion; expired session handling and another-tab sign-out.

Then create a real complaint as A; record its persisted UUID; retrieve after refresh, logout/re-login, server restart and another device; verify B cannot read/update it or sign its attachment; verify authorized staff status transitions and stored previous/new status history; verify wrong-department staff and student role-escalation attempts fail. Test image upload failure/retry, file size/type rejection and cleanup without deleting attached files.

Measure authenticated API percentiles and dashboard/detail/write times on the intended hosted region and representative device/network. Local PGlite and loopback measurements establish no hosted concurrency SLA. Configure HTTPS, error/latency monitoring, alerting for scheduler/provider failures, Supabase backups/PITR as appropriate, and perform a restore drill before deployment.



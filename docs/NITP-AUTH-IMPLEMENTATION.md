# NIT Patna authentication implementation

Last local security review: **2 December 2026**. This checkout uses email-confirmed student registration, password-based login, provider-issued recovery links, secure two-inbox email changes, and provider-confirmed existing profiles. Registration, recovery, and re-verification fail closed unless `AUTH_EMAIL_DELIVERY_READY=true`. This review's local changes have not been deployed or accepted against hosted Supabase.

Earlier hosted migration and Admin-session evidence below is dated 23 October 2026; it does not prove the current code, email settings, SMTP delivery, or a current hosted release. Check `../CAMPUS_FIX_PROGRESS.md` and repeat hosted acceptance before release.

Current student eligibility checks exact verified `@nitp.ac.in` email ownership and provider-stored password setup. It does not check enrollment-roster membership; the domain can also be used by non-students. Add enrollment approval if the product must restrict accounts to current students.

## Current local authentication behavior

- `/api/auth/register` sends a provider email link only. It rejects supplied roles and passwords, does not directly confirm Auth users, and does not create a profile before the provider link is verified.
- `/api/auth/login` validates the submitted password with Supabase. It never auto-confirms an unverified account or silently completes first-password onboarding.
- `/api/auth/recover` accepts only an email address and asks Supabase to send a recovery link. Password updates require the provider-verified recovery session.
- `/api/auth/reverify` requires the existing student's password, then uses Supabase secure email change. The new email is linked to the existing profile only after provider verification and administrator action.
- `/api/auth/session` requires a provider-confirmed user and an already provisioned profile; it cannot confirm or create users.
- `AUTH_EMAIL_DELIVERY_READY` defaults to off. Keep it off until an authorized mailbox completes registration, recovery, and secure email-change flows.
- Student, staff, and admin role checks remain server-side. Staff account creation requires an admin-issued invitation; student signup cannot select a role.

Everything after this section includes dated investigation and migration history. Where that history describes an older auth flow or conflicts with these current local routes, treat it as historical evidence rather than current setup instructions.

## Historical hosted starting state (23 October 2026)

The application URL and linked Supabase reference both identify `loyufosfiojqvqtdxudn`. Supabase Auth is the sole selected provider. Fresh hosted inspection found 4 profiles (3 students, 1 active administrator, 0 staff), 4 complaints, 4 existing timeline rows, 10 notifications and 12 Auth identities. All three students use non-NITP email addresses. All profile UUIDs/emails match Supabase identities; one profile also retains a historical Clerk mapping. The existing administrator is active and has a matching verified Supabase identity. No identity, password, role, complaint or historical row was changed remotely.

`supabase migration list --linked` still fails with `AccessTokenRequiredError`. The service-role REST key is usable but cannot authorize the CLI migration workflow. Session columns, the session function and the previous eight new tables are still missing/unavailable. `scripts/nitp-owner-recovery.mjs --issue` refused to issue a recovery link because the hosted session columns are absent. **Admin access has not been restored.**

## Historical implementation notes

- `lib/nitp-policy.ts`: normalized exact email parsing, exact `nitp.ac.in` student domain, delivery-readiness gate, safe callback URL and password validation. NIT Patna name is fixed in account-settings writes.
- `lib/auth-provider.ts`: fail closed for any provider selection other than Supabase; no automatic fallback. Clerk mappings/dependencies remain for historical data/code compatibility but cannot be selected as the active provider.
- `lib/auth.ts`: enforce provider-verified identity, active role and session checks on every protected request.
- `lib/admission.ts`: verified Supabase admission identity replaces the active Clerk dependency.
- Password login at `/api/auth/login`; provider email-link registration at `/api/auth/register`; provider recovery at `/api/auth/recover`; verified password change at `/api/auth/password`; fragment-based owner recovery verification at `/api/auth/recovery/verify`; existing-student secure email change at `/api/auth/reverify`.
- `lib/auth-rate-limit.ts`: shared database-backed global and per-address limits before authentication or email operations.
- `lib/recovery-session.ts`: signed HttpOnly, SameSite recovery grant bound to verified user/session, with 15-minute expiry. Password change requires this grant, existing active identity, and session cutoff persistence before changing the password. No role grant or reactivation occurs.
- `/auth/callback`: no environment-email administrator bootstrap; verifies identity, provisions through SQL, then requires backend eligibility. Recovery token verification creates a restricted password-setting grant. Email templates must use the documented token-hash callback format below.
- Staff Management generates private links for pending staff. `/api/admin/activation` issues/reissues only staff credentials; student offline activation is rejected. `/api/auth/college` is now invitation acceptance only, with real staff email. Existing staff passwords are changed only after current invitation finalization succeeds. Deactivation and assignment management remain backend-controlled.
- `components/CollegeLogin.tsx`, `/login`, `/signup`, `/auth/recovery`: mobile-friendly login, email-link student registration, provider recovery, private invitation acceptance and legacy-student re-verification. No role selector. Tokens in invitation/owner links are in fragments and removed from the address bar after capture.
- `/api/admin/student-link` and People & access linking form preserve the existing student UUID after provider email-change verification. Historical complaints remain attached.
- `scripts/nitp-owner-recovery.mjs`: deployment-owner-only recovery of an existing verified active Admin. Writes a provider-generated, expiring single-use recovery link to a private local HTML file; never changes passwords/roles or sends email. No duplicate bootstrap was necessary because an Admin already exists.

## Migration and security review

Added **`202610230011_nitp_identity_policy.sql`**, after the ten pending candidates `202610230001`–`202610230010`. The prior eleven files through `202610220001` are only a historically reported baseline; exact remote ledger status remains unverified.

The new migration preserves all IDs, accounts, history and relationships. It:

- Enforces current approved NITP Student eligibility inside the identity helper used by RLS. Existing non-eligible and legacy Clerk sessions cannot read protected data after deployment.
- Allows public verified provisioning only for eligible students; never grants Admin or Staff from metadata, environment email lists, or ordinary email verification.
- Requires staff invitation acceptance for new staff; restricts legacy credential functions to real-email staff identities and denies student alias activation.
- Retires service execution of legacy Clerk/admin-alias bootstrap functions while retaining historical mappings.
- Adds a service-only admin-authorized verified student-link function, preserving UUID and historical records, and revoking earlier sessions.

No RLS disable, auth-schema write, table drop, data reset or blanket deletion was introduced. DELETE statements inside staff-finalization functions replace only that staff member's current hostel mapping. Previous pending migration `202610230002` also schedules verified-evidence cleanup; review the existing worker and storage inventory before deploying it. No cleanup worker was run.

Fresh private export: `../.safety/hosted-auth-1792723698601/records.json`. This is a paginated, nontransactional application/identity export, not a full database backup; password hashes, sessions and storage bytes are excluded. The updated offline rehearsal passes all eleven candidates with 18 FK constraints validated and existing row/field preservation checked. Expected effects of the old issue-group backfill: `issue_group_id`, `updated_at`, and four appended details-updated timeline entries. The rehearsal is PGlite with modeled Auth/Storage, not a complete hosted schema clone.

## Email feasibility and required provider settings

NIT Patna publishes faculty emails under `nitp.ac.in`; domain ownership alone does not prove enrollment: [official faculty directory](https://incubationcenter.nitp.ac.in/team/faculty). The implementation therefore requires an authorized current student roster.

Supabase's default SMTP only serves project-team addresses, is capped at two messages/hour, and is best-effort non-production delivery: [Supabase SMTP documentation](https://supabase.com/docs/guides/auth/auth-smtp). No working general student mail delivery was established.

No-cost candidate: authorized college SMTP, or Brevo Free, documented as 300 sends/day with no credit card and no time limit: [official plans](https://help.brevo.com/hc/en-us/articles/208589409-About-Brevo-s-pricing-plans), [Supabase SMTP integration](https://developers.brevo.com/docs/supabase-smtp-integration). No account was created, sender approved, billing enabled, paid feature used, or email sent by this investigation. Provider quotas still apply; this is not a promise of unlimited delivery. NIT Patna SSO credentials/integration were not available. Supabase SAML requires Pro+, so it was not used: [official SAML documentation](https://supabase.com/docs/guides/auth/enterprise-sso/auth-sso-saml).

Before enabling registration/recovery:

1. Enable email confirmation and secure email change in Supabase; do not auto-confirm Student email. Disable unused third-party providers in the hosted project after verifying owner access. Local code and new RLS already reject Clerk as an active provider.
2. Configure an authorized free SMTP sender. Leave `AUTH_EMAIL_DELIVERY_READY=false` until an authorized test inbox confirms verification and recovery delivery. No mailbox was supplied in this run.
3. Configure Site URL to the actual application origin, and exact allowed callback URL. Only `http://localhost:3000/login` was verified locally; no deployed frontend URL/configuration was verified.
4. Set email templates to explicit token-hash callbacks so server cookies are established:

   ```html
   <!-- Confirm signup -->
   <a href="{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&amp;type=signup">Verify college email</a>
   <!-- Password recovery -->
   <a href="{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&amp;type=recovery">Recover account</a>
   <!-- Secure email change -->
   <a href="{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&amp;type=email_change">Confirm email change</a>
   ```

5. Import approved `@nitp.ac.in` roster entries. Re-verify existing students using their same Auth UUID, then have an administrator finalize the profile-email link. Do not create replacement profiles or mark a new email verified manually.

## Exact hosted continuation

From `C:\Users\sujit\Downloads\campusfix-ai-starter\campusfix-ai`:

```powershell
$campusSupabase = '..\.runtime\npm-cache\_npx\c34c3565ecb5471d\node_modules\@supabase\cli-windows-x64\bin\supabase.exe'
& $campusSupabase login --agent no --output-format text
& $campusSupabase migration list --linked
& $campusSupabase db push --linked --dry-run --skip-vault
```

After independently checking the live ledger/catalog, backup and exact pending set:

```powershell
& $campusSupabase db push --linked --skip-vault
& $campusSupabase migration list --linked
node --env-file=.env.local scripts/audit-hosted-auth.mjs
node --env-file=.env.local scripts/nitp-owner-recovery.mjs --issue
```

No `db reset`, manual history marking, seed replay, or old generated SQL bundle should be used. CLI authentication may reveal additional database/configuration prerequisites; it has not progressed past the token requirement. Once migrations and owner password setup are complete, verify real Admin login before inviting staff or activating student registrations.

## Validation and limits

- New SQL tests verify verified-email + roster conjunction, denial after enrollment withdrawal, denial of old non-college sessions, retained records, Admin independence, student role escalation denial, and staff invitation single-use/hostel scope/deactivation.
- Existing migration-chain tests still exercise historical provider stages, then apply the NITP migration and verify historical data preservation and denial of retired sessions.
- Full Node 22 regression suite: 139 passed, zero failed/skipped at the recorded run. Later focused/final runs are recorded in `.nitp-full-tests.log` and `.nitp-tests.log`.
- TypeScript and production build passed. Browser checks passed at 320, 390 and 1280 px: common login, actual Gmail signup rejection, recovery form, private invitation fragment handling and no horizontal overflow. Evidence: `test-results/nitp-browser.json` and `nitp-login-*.png` / `nitp-signup-*.png`. These use actual local pages and invalid signup requests, not successful hosted sign-in fixtures.
- Hosted connection, invalid credential rejection and anonymous private-table denial passed. Existing Admin identity inspection passed. Required hosted migrations, actual Admin/Student/Staff sign-ins, delivered emails, live refresh/logout/deactivation/recovery, and deployed RLS catalog verification remain blocked/unverified.

The Roman Hinglish user guide is `CAMPUS_FIX_LOGIN_GUIDE.md`. This document supersedes older provider/default/signup guidance. Do not label this deployment HOSTED AUTHENTICATION VERIFIED until the required hosted operations and real authorized tests succeed.

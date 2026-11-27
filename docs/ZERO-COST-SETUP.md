# Set up CampusFix without payments

Use Supabase **Free** and Netlify's **current Free** plan only. Refuse any setup path requiring a card. Do not activate a trial, paid plan, auto-recharge, AI Gateway, SMTP provider, domain purchase or paid add-on. Netlify's monthly Free usage allowance renews; it is not promotional credit.

## Preserve the existing installation

1. Export and encrypt the existing database before migration. Do not run `supabase/schema.sql`, delete users, reset tables or recreate the project.
2. Rehearse migrations on a local/test database and a protected copy of existing data. For the real project, apply only unapplied SQL files in filename order. The zero-cost changes run from `202610230002_zero_cost.sql` through `202610230008_group_counts.sql`; the recovery audit adds `202610230009_activation_lifecycle.sql` and `202610230010_session_lifecycle.sql`. Preserve all previous migrations and IDs. The final migration reads Supabase's `auth.sessions` (`id`, `user_id`, `created_at`) for revocation checks; verify that relation and migration-owner permissions in the hosted rehearsal before deploying the new application code.
3. Existing Clerk users remain usable while `NEXT_PUBLIC_AUTH_PROVIDER=clerk` is explicitly configured. Do not change it on a populated deployment until existing identities have been mapped/rehearsed. A fresh college account uses a reserved internal alias; existing enrollment-linked profiles are intentionally refused instead of duplicated. There is no automatic Clerk-password transfer. For an existing installation, an operator must reconcile stable profile IDs, auth IDs and login aliases before cutover; this has not been applied to your data.

## Supabase Free

1. Keep the existing Free organization/project, or create one if none exists. Confirm Free and no payment method. Do not enable paid add-ons. Keep the default project address.
2. Apply the migration chain as above. Keep `complaint-evidence` private. Public upload/write policies must remain absent; only server service-role operations write evidence.
3. Enable password authentication, disable public sign-ups and phone/SMS authentication. The server's admin API provisions roster-approved accounts. Do not configure SMTP. Internal `.invalid` aliases are never deliverable addresses and must not be described as verified real emails.
4. Copy `.env.zero-cost.example` into local configuration, then fill the project URL, public anon key and **server-only** service-role key. Set `NEXT_PUBLIC_AUTH_PROVIDER=supabase` only for the prepared zero-cost deployment. Never expose the service key through a `NEXT_PUBLIC_` variable.
5. On an existing bucket, run `node --env-file=.env.local scripts/zero-cost-operator.mjs reconcile-storage`. It pauses photo uploads, validates existing owner/size metadata, accounts for legacy images and only resumes on success. Unknown objects require operator investigation; never delete unresolved evidence to bypass an error. Text complaints remain independent of media reconciliation.

## Initial administrator and student/staff activation

For a genuinely fresh installation only, set local process variables `BOOTSTRAP_LOGIN`, `BOOTSTRAP_NAME`, and a unique `BOOTSTRAP_PASSWORD` of at least 16 characters. Run:

```text
node --env-file=.env.local scripts/zero-cost-operator.mjs bootstrap
```

Keep the password out of terminal history, files and chat. The CLI refuses if any administrator exists. A failed partial bootstrap must be reconciled by the operator; do not delete pre-existing users or rerun destructive setup.

1. Sign in using the chosen login ID/password. There is no public administrator sign-up.
2. In **People & access**, import actual authorized CSV enrollment rows using the existing import form (up to 500 per batch).
3. In **Account activation**, enter the enrollment number and issue a credential. Distribute it in person or through an approved college-controlled channel after checking identity. It expires in 48 hours and is shown only in the issuance response.
4. Student selects **Activate account / recover access**, enters enrollment, credential and a 12–128 character password. Future login uses enrollment/password.
5. Create staff invitations with department and hostel scope first. Issue credentials using the staff invitation email as the login identifier and the Staff checkbox. No email is sent.
6. For recovery, verify identity again and issue a replacement credential; it invalidates the previous one. The student/staff member sets their own new password. Existing sessions are revoked by timestamp checks. No enrollment-number-only recovery is permitted.

Approval is checked again when the credential is consumed and finalized. Disabling a staff invitation or withdrawing student approval expires its outstanding credential. Existing real-email identities require a controlled cutover; the app refuses to create a second alias account. Staff records are edited using their original invitation email, while assignments retain the stable profile UUID.

Recovery and reactivation check the original login session's creation time, so a refreshed JWT cannot bypass the revocation cutoff. Wait two seconds after reactivation before a new login. Verify this in the hosted rehearsal with two browsers: sign in, deactivate/reactivate or recover, refresh the old browser's session, confirm it is denied, then sign in again successfully. Confirm logout denies that session as well.

For an existing active **bootstrap administrator** who has no roster credential, an authorized operator can set local process variables `ADMIN_LOGIN` and a unique `ADMIN_PASSWORD` (16–128 characters), then run `node --env-file=.env.local scripts/zero-cost-operator.mjs recover-admin`. It only resets the identified active college-alias administrator, advances the session cutoff first, and records an audit event. It never creates a user, changes a role or reactivates a disabled administrator. Verify the operator's authority outside the app, keep values out of shell history/chat, clear the variables afterward, and wait two seconds before logging in. This operator command was unit-tested with isolated provider doubles; it has not been executed against the hosted account.

## Netlify Free deployment

1. Create a Netlify Free account without a card. Confirm the current plan explicitly has the 300/month hard allowance and no recharge option. Do not select Personal/Pro or a legacy metered plan.
2. Import the CampusFix source directory from your repository. This workspace currently has no Git repository metadata; if you publish source, exclude `.env*` (except examples), `.runtime`, `.safety`, test outputs, encrypted exports and `node_modules`. No secrets belong in the repository.
3. Set base directory to the folder containing `package.json` and `netlify.toml`; build command `npm run build`, publish `.next`, Node 22. Netlify automatically supplies its Next.js adapter. Do not use a static drag-and-drop upload of `.next`; server handlers are required.
4. Add Supabase URL, anon key, service-role key and `NEXT_PUBLIC_AUTH_PROVIDER=supabase` in the correct build/runtime environment scopes. Set `APP_URL` to the assigned HTTPS `https://your-site.netlify.app` origin. No custom domain purchase is needed.
5. Generate a random `CRON_SECRET` of at least 32 characters and set it in runtime environment. `netlify/functions/evidence-cleanup.mjs` runs hourly and calls the authenticated cleanup endpoint. Normal complaint operations and the Storage screen also retry cleanup. The schedule consumes the same bounded Free compute allowance.
6. Deploy a preview first. Verify Next.js route handlers, cookies, `after()` cleanup and the Sharp native dependency on the actual adapter. Then publish once. Successful production deployments consume 15 allowance units, so avoid unnecessary repeated publishes.
7. Check billing/usage pages at 50%, 75% and 90%. If the allowance runs out, wait for reset; do not enable payments. All Netlify projects on the team can pause together.

## Acceptance before inviting the campus

- Real roster activation, password login, refresh, role routing and assisted recovery.
- Student cannot fetch another student's report or signed image; staff cannot act outside scope.
- Two students submit the same room fan issue and see separate private records in one staff group; a tap report stays separate. Admin assigns the group; staff starts/completes it; each reporter verifies or disputes independently.
- Use a physical Android/iPhone camera. Check the compressed preview is readable, then verify the actual private object and signed detail image.
- Mark work resolved: the object must still exist. Verify closure: confirm object deletion in Storage and queued retry behavior during a simulated storage failure.
- Temporarily lower the application budget in `storage_policy` during a test; new photos must fail with 507, while text-only reports work. Restore the configured budget without exceeding 750 MB.
- Archive checks must reject assigned residents/unresolved reports. Reassign residents and close reports, then archive/restore without losing history.
- Install the PWA on an actual supported phone, test offline feedback and update handling. No sensitive records should appear in browser Cache Storage.
- Confirm Netlify remains Free and Supabase remains Free. Inspect actual database size and egress after a small pilot before expanding to 10,000 registered students.

## Backup and routine operation

Set a strong local `BACKUP_PASSPHRASE` (20+ characters) and run:

```text
node --env-file=.env.local scripts/zero-cost-operator.mjs backup
```

This creates an AES-256-GCM encrypted application-row export in the current directory. It excludes auth password hashes and image files and is not a full snapshot restore tool. Pause administrative changes for a consistent export; keep the passphrase separately. Use an encrypted local full PostgreSQL dump plus an approved active-media backup for complete disaster recovery; test restoration before relying on it. No automatic cloud backup is assumed.

The admin Storage screen reports reserved bytes, active files, pending deletion, failures and confirmed reclaimed bytes. Provider dashboards remain authoritative for account-wide quota/egress. Health is available at `/api/health`; a successful health response indicates the process is running, not that Supabase is healthy or a storage deletion succeeded.

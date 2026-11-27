# CampusFix database and authentication setup

The current NIT Patna application uses Supabase Auth only, with one email/password login. Students require exact verified `nitp.ac.in` emails and an approved roster entry; staff require private administrator-issued invitations. Clerk selection is retired. There are 22 migration files. See [the current implementation report](../docs/NITP-AUTH-IMPLEMENTATION.md) and [login guide](../CAMPUS_FIX_LOGIN_GUIDE.md). Hosted deployment and owner recovery remain blocked on CLI authentication. Historical email/OTP/provider notes below are superseded by those guides.

## Migration order

On a fresh Supabase project, apply every file in `supabase/migrations/` in filename order:

1. `202609100001_campusfix_secure.sql`
2. `202609100002_staff_management.sql`
3. `20260917000000_whatsapp_schema.sql`
4. `20260918000001_sprint_backlog.sql`
5. `202609210001_add_hostel_to_profiles.sql`
6. `202609210002_rls_policies.sql`
7. `202610180001_performance_indexes.sql`
8. `202610200001_reconcile_security_workflow.sql`
9. `202610210001_pagination_audit_storage.sql`
10. `202610210002_clerk_identity.sql`
11. `202610220001_repair_optional_columns.sql`
12. `202610230001_admission_lifecycle.sql`
13. `202610230002_zero_cost.sql`
14. `202610230003_college_activation.sql`
15. `202610230004_group_workflow.sql`
16. `202610230005_storage_reconciliation.sql`
17. `202610230006_identity_repair.sql`
18. `202610230007_hostel_rooms.sql`
19. `202610230008_group_counts.sql`
20. `202610230009_activation_lifecycle.sql`
21. `202610230010_session_lifecycle.sql`
22. `202610230011_nitp_identity_policy.sql`

Use `supabase migration list --linked` and review `supabase db push --linked --dry-run --skip-vault` before deployment. A file's presence here does not prove it is applied remotely. Existing email/Clerk profiles also require a verified account transition before they can use college login aliases; these migrations do not perform that transition.

Do not run `supabase/schema.sql`; it is a historical blueprint. The WhatsApp migration now adds columns to the secure schema. It does not drop application tables. The final migration translates legacy `pending` / `eta_set` states, preserves complaint IDs and timeline entries, restores restrictive policies, secures privileged RPCs, and aligns hostel scope across API reads and delivery workers.

For an existing secure installation, back up the database, identify which migrations actually ran, and apply only missing migrations in order. Reapplying an edited historical filename does not automatically upgrade an already migrated database. The final reconciliation migration must be applied as a new migration. Validate on a staging copy first.

**If an older copy of `20260917000000_whatsapp_schema.sql` already ran:** that version dropped tables and installed permissive policies. This revision cannot recover deleted records. The final migration refuses incompatible schemas instead of inventing missing data. Restore from a known secure backup or prepare a data mapping from the actual schema before applying the missing migrations. Keep public access disabled until grants, policies and account roles have been reviewed. See [release and recovery notes](../docs/SECURITY-REPAIR.md).

## Email and roles

Set `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, and `APP_URL` in the server environment. Keep the service key server-only. Set `ADMIN_EMAILS` to the initial admin addresses. Removing an address from that list does not demote an existing admin; deactivate the profile separately.

The current product permits verified student emails from any domain. Admin and staff privileges still come exclusively from server configuration and database membership. Editable auth metadata cannot grant a role. Inactive accounts are denied. Staff must have a department and explicit hostel assignments.

Configure email confirmation, SMTP, the Site URL equal to `APP_URL`, and allow the exact `/auth/callback` URL. The UI supports magic links and verified password sign-in. The numeric OTP verification endpoint remains available, but the sign-in screen uses links.

Use these links in the corresponding Supabase email templates so the server can establish the session. They use Supabase's `TokenHash` template variable; see [email template documentation](https://supabase.com/docs/guides/auth/auth-email-templates).

Magic Link:

```html
<a href="{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&amp;type=email">Sign in to CampusFix</a>
```

Confirm Signup:

```html
<a href="{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&amp;type=signup">Confirm your CampusFix account</a>
```

Invite User:

```html
<a href="{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&amp;type=invite">Accept your CampusFix invitation</a>
```

Admin staff creation saves membership and requests an [email invitation](https://supabase.com/docs/reference/javascript/auth-admin-inviteuserbyemail). It does not assign a password or automatically verify email ownership. If invitation delivery fails, the directory entry remains and the UI reports the failure. A staff member with an existing verified account can request a normal sign-in link. Configure provider rate limits and test delivery using authorized accounts.

## Access and delivery

Application tables have RLS and authenticated read-only grants. Students read their own reports. Staff read reports matching their department and assigned hostel; legacy reports without a hostel are department-scoped. Admins have full application visibility. Historical notifications and call records also follow current access. Privileged mutations use server-side authorization and same-origin checks. Photo evidence is stored in the private `complaint-evidence` bucket.

Every submission creates its own complaint. Request IDs make retries idempotent. Administrators can mark duplicate reports after review. The normal workflow is `pending_approval -> approved -> work_started -> in_progress -> resolved -> verified`; students can reopen a resolved issue with a reason. Approval requires an activated, eligible staff member.

Database triggers create timeline entries, notifications and urgent call jobs atomically. Configure Twilio and the authenticated `/api/jobs/dispatch` scheduler for delivery. Missing WhatsApp configuration leaves jobs queued. A provider-accepted message is not proof of delivery. Ambiguous delivery outcomes are not automatically retried; definite rate-limit rejections have bounded retries. See [voice setup](../docs/VOICE.md).

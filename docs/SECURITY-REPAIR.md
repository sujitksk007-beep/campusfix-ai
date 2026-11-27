# Security and workflow repair

## Changes

- Removed the destructive WhatsApp schema reset; added a transactional reconciliation migration.
- Aligned complaint states, hostel access, privileged RPC permissions and delivery-worker eligibility.
- Replaced shared staff passwords and automatic email confirmation with provider invitations.
- Allowed unauthenticated verification callbacks; added verified password-session provisioning.
- Removed automatic complaint merging. Reports retain their reporter, private evidence and retry ID.
- Fixed staff pagination, activated-staff assignment IDs, timeline rendering and resolution review controls.
- Kept the public resolved page to aggregate department totals; private titles, locations and notes are not published.
- WhatsApp jobs remain queued without complete credentials; ambiguous sends are not automatically retried.

## Applying to an existing deployment

This repair changes local source and SQL files. It does not modify hosted accounts, apply production SQL, send messages, or deploy the site.

1. Back up the database and review its migration history. Follow [database setup](../supabase/README.md); apply pending migrations on staging first.
2. If the old destructive reset ran, inspect the actual schema and restore/reconcile from a backup. The final migration intentionally refuses an incompatible reset schema. Deleted records cannot be recovered by a code change.
3. Before reopening an existing deployment that used the old staff-creation code, deactivate affected staff profiles, replace their shared credentials with individual secure credentials through trusted account administration, revoke their existing sessions, and require real email verification before reactivation. Do not assume changing the application removes credentials already stored by the auth provider. Review roles if permissive write policies were deployed.
4. Configure the three callback email templates and redirect allowlist described in the database guide. Test a fresh student, an invited staff member and the bootstrap admin.
5. Confirm staff hostel mappings. Verify an unrelated student/staff account cannot read reports, photos, notifications or call snapshots through either the application or direct database API.
6. Run the normal status lifecycle, student verification/reopening, duplicate review, repeated submission retries, and high-priority alert scheduling on staging.
7. Deploy only after real email, storage and authorized Twilio/scheduler acceptance checks pass.

## Local verification

Run `npm test`, `npm run typecheck`, `npm run lint`, and `npm run build`.

`tests/migrations.test.mjs` applies the entire migration chain to an isolated PostgreSQL-compatible database with existing sample records, checks preservation, re-applies reconciliation over a permissive policy, and tests permissions, status transitions, staff provisioning and queue behavior. The original database suite remains as coverage of the initial secure schema.

Route regressions cover callback access, profile provisioning, separately owned submissions, filtered pagination, eligible assignment and truthful WhatsApp status. Browser tests use isolated synthetic responses for private workspaces; they cannot prove hosted authentication or live delivery.

Verified locally on 2026-10-21:

- `npm test`: 98 passed, 2 existing skipped tests, 0 failures.
- `npm run typecheck`: passed.
- `npm run lint`: 0 errors, 32 warnings (existing unused variables and image/navigation advisories).
- `npm run build`: passed, including compilation and Next.js TypeScript validation.
- `npm run test:browser`: passed public access checks, mocked sign-in rate limiting, role workspace rendering and mobile layout checks.
- `npm run test:browser:security`: passed signed evidence/timeline display, student verification/reopening, photo upload with idempotent retry, and activated-staff assignment.

Browser tests ran against the existing development server. Private requests were intercepted inside isolated browser contexts. No real emails, WhatsApp messages or phone calls were sent.

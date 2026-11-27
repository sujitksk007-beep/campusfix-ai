# Campus Fix unblock report

Date: 24 October 2026 (IST). Decision: **NOT READY**.

Scope: keep existing Supabase authentication, preserve hosted records, remain at ₹0, and prepare a controlled pilot without publishing it. Provider choice is resolved. Real student acceptance is still blocked; passing automated checks do not establish successful email delivery or a completed complaint lifecycle.

## 1. Email verification — BLOCKED

Active provider: Supabase, project `loyufosfiojqvqtdxudn`. Latest recorded provider inspection has email enabled, signup enabled, Google disabled and automatic email confirmation enabled (Confirm email OFF). Dashboard inspection found custom SMTP OFF. The application readiness flag is false. Evidence: `test-results/signup-provider.json` and `test-results/pilot-registration.json`.

Actual registration returned HTTP 503: “Email verification is awaiting college-approved email delivery setup.” Root cause is the deliberate `requireEmailDelivery()` guard in `lib/nitp-policy.ts`; no functioning authorized sender has been configured. This is not a missing migration or a Clerk error. The guard remains in place.

Existing path inspected: exact `@nitp.ac.in` registration → Supabase email link → `/auth/callback` or `/auth/email-session` → trusted email proof → `/auth/setup-password` → provider `updateUser({password})` → completed onboarding only after provider password storage succeeds. Existing password setup does not request an old password or create a second password database. Public signup cannot grant Staff/Admin roles. Earlier owner confirmation that a link reached setup is useful historical evidence, but does not prove the current full flow succeeds.

| Critical test | Status | Evidence / limit |
| --- | --- | --- |
| Current registration request | FAIL | Recorded real HTTP 503; delivery guard blocks before provider submission |
| New verification email delivery | BLOCKED | Authorized SMTP sender unavailable |
| Current real link consumption / expiry | BLOCKED | No new delivered link; automated policy checks are separate |
| First password save / dashboard activation | BLOCKED | Requires mailbox owner to complete verification and enter password privately |
| Returning student password login / recovery | BLOCKED | No completed current acceptance session |
| Existing Admin session / refresh / logout | PASS | `test-results/pilot-admin-retest.log`; provider-issued authorized link, not inbox delivery or password entry |
| Admin password-entry login | NOT TESTED | Do not infer from provider-issued session |

### Free sender options researched

These are candidates, not configured services. No account, paid plan, card or domain purchase was activated.

| Option | Published free limit | Sender prerequisite / decision |
| --- | --- | --- |
| NIT-approved relay | Unknown until institution confirms | Requires explicit authorization and relay details; possession of a student inbox does not grant institutional sending permission |
| SMTP2GO Free | 1,000 emails/month, 200/day, up to 5 verified senders; no card | Signup requires work/own-domain email. Individual sender verification is available, but domain policy can constrain delivery. Use only an approved sender; do not claim ownership of `nitp.ac.in` |
| Brevo Free | 300 emails/day, no card | Requires appropriate sender/domain setup and provider approval. Domain authentication requires DNS control; free mailbox domains cannot be authenticated by this project |

Sources: [SMTP2GO free plan](https://support.smtp2go.com/hc/en-gb/articles/223087947-Free-Plan), [no-card plans](https://www.smtp2go.com/blog/the-right-plan/), [signup and SMTP requirements](https://support.smtp2go.com/hc/en-gb/articles/12747932085145-Quick-Start-Guide), [sender verification](https://support.smtp2go.com/hc/en-gb/articles/9150216032537-Verified-Senders-Sender-Domain-vs-Single-Sender-Emails), [Brevo free limits](https://help.brevo.com/hc/en-us/articles/208589409-About-Brevo-s-pricing-plans), [Brevo domain requirements](https://help.brevo.com/hc/en-us/articles/35852083084178-Domain-setup-for-better-email-deliverability), [Brevo SMTP](https://help.brevo.com/hc/en-us/articles/7924908994450-Send-transactional-emails-using-Brevo-SMTP). These limits are not delivery guarantees.

Owner setup sequence:

1. Supply sender address/provider and confirm authority to use it, or obtain an approved institutional relay. Enter credentials directly in the provider/Supabase dashboard, never in chat or source control.
2. Complete the provider's legitimate sender verification. Send a diagnostic email to the authorized college mailbox and confirm arrival before changing confirmation settings. Diagnose provider rejection, spam placement and institutional filtering from actual results.
3. In Supabase Authentication → Email/SMTP, configure that sender and the provider's documented host, port and credentials. Keep an existing Admin session open and preserve all identities.
4. Once delivery works, enable Confirm email. Review signup/magic-link templates to use supported verification links, not a manually entered OTP. Set the approved HTTPS Site URL and exact callback allowlist for `/auth/callback` and the implemented recovery flow. Do not add broad wildcard origins.
5. Enable `AUTH_EMAIL_DELIVERY_READY=true` only for the validated environment. Run the authorized student's actual signup, inbox click, first password save, logout and password login. If delivery fails, restore the readiness guard and investigate; do not bypass proof.
6. Verify consumed and expired links fail safely, resend restrictions apply, and non-college signup and cross-role access are denied. Record outcomes without tokens, passwords or invitation URLs.

[Supabase SMTP limitations](https://supabase.com/docs/guides/auth/auth-smtp), [email links](https://supabase.com/docs/guides/auth/auth-email-passwordless), [password enrollment](https://supabase.com/docs/guides/auth/passwords). Supabase default SMTP is restricted and is not a general student-delivery solution. Quota exhaustion must show an honest retry/unavailable error, not auto-confirm users or purchase capacity.

## 2. Rooms — implementation PASS; real onboarding BLOCKED

Latest hosted audit: 2 hostels, 16 floors, **0 rooms**. Existing eight-floor structure is preserved. Owner supplied Aryabhatta room 327, but did not confirm its actual floor or the floor-numbering convention. No inference or import was made.

Admin already supports add/edit/deactivate, existing hostel/floor selection and transactional bulk import. Added CSV file input and a downloadable blank template at `/room-import-template.csv` (`public/room-import-template.csv`). Choose the actual hostel, floor and block in Admin Rooms; each file contains one `room` column for that selection. Save room identifiers as text to preserve leading zeroes. The template intentionally contains no invented records.

CSV validation rejects empty files, extra columns, malformed quoting, duplicate identifiers, invalid values, more than 500 rows and files larger than 32 KB. File input takes precedence over pasted lines. Existing database uniqueness and `ON CONFLICT` behavior keep already-existing rooms unchanged; the server validates floor/hostel association. No database migration was required.

Changed files: `app/admin/rooms/page.tsx`, `lib/room-csv.ts`, `public/room-import-template.csv`, `tests/room-csv.test.mjs`. Parser tests PASS, including BOM/CRLF, quoted values and leading zeroes. Hosted CSV import and real student room selection remain BLOCKED pending approved room mapping. Automated parser/API checks do not constitute a real import test.

## 3. Staff — secure invitation implementation verified; live acceptance BLOCKED

Latest hosted audit: 0 Staff profiles and 0 invitations. Existing Admin Staff endpoint can issue a private, hashed, single-use credential expiring after 48 hours. The invitation response is non-cacheable; the token is passed in the URL fragment. Admin can privately deliver it without SMTP. Existing activation checks role, expiry and consumption before activating the Supabase account. Public student registration does not confer Staff privileges.

Code references: `app/api/admin/staff/route.ts`, `app/api/auth/college/route.ts`, credential RPC migrations. Existing authorization/credential regression tests PASS. No identity was invented and no invitation was generated or sent in this recovery task. Owner must nominate Staff name, email, department and authorized hostel. Actual issuance, private receipt, password setup, Staff login and assigned-complaint access are **BLOCKED** until that nomination and user-controlled password entry. Never put live invitation links into this report.

## 4. HTTPS deployment — BLOCKED

Actual verified public preview URL: **none**. Repository has `netlify.toml` with Node 22, `npm run build`, `.next`, Supabase provider and no-cache API/service-worker headers. No linked local Netlify deployment or Git remote was established. An existing hosting account/site remains unconfirmed; this does not prove one does not exist elsewhere.

Prepared path: owner-controlled Netlify Free HTTPS site using the Next.js server runtime, not a static export. Netlify documents support for SSR, API routes and Server Actions through OpenNext. Its credit-based Free plan publishes a 300-credit monthly hard limit and pauses on exhaustion; verify the account's actual plan before deploying. No paid add-ons or recharge. Sources: [Next.js support](https://docs.netlify.com/build/frameworks/framework-setup-guides/nextjs/overview/), [free credit limits](https://docs.netlify.com/manage/accounts-and-billing/billing/billing-for-credit-based-plans/credit-based-pricing-plans/).

For approval: deploy this tested source to an owner-approved free preview site, set existing secrets privately as server environment variables, use its HTTPS origin for `APP_URL` and Auth redirects, and validate server routes/cookies/photo access on that origin. Keep service-role credentials out of public variables. No public deployment or redirect mutation was performed. Local build success does not prove Netlify runtime compatibility; that requires the actual approved preview build and smoke test.

Desktop browser tests PASS at 320/390/1280 for actual local authentication pages (`pilot-auth-browser.log`). Prior fixture layouts passed at 320/360/390/430/768/1280. Prior production PWA checks passed (`release-pwa.log`, `mobile-production.json`). These are **browser tests**, not physical devices. Android Chrome/iPhone Safari installation, camera upload, keyboard, mobile email redirects, persistence, refresh and notifications are **NOT TESTED**. No APK/IPA release work was started.

## 5. Real complaint acceptance — BLOCKED

No new live test complaint was created. Student registration/password completion, real rooms and Staff identity are prerequisites. Therefore the real photo upload → database association/location/time → Admin photo/IST/newest-first → assignment → Staff progress/resolution → Student confirmation → eligible evidence cleanup chain is **BLOCKED**, not PASS.

Existing Admin dashboard/session test and private-storage audit passed separately. Fixture photo/full-image checks are not evidence that a newly uploaded student photograph reached Admin. Retention-policy tests do not authorize deleting existing evidence. No unresolved complaint or evidence was deleted.

After prerequisites: use one consenting student and nominated Staff; record the complaint ID privately, check each requested field against the hosted row and UI, verify cross-user denial, then follow the established resolution policy. Test cleanup only when the test complaint is officially eligible. Stop on authorization failure, lost evidence or inconsistent status.

## 6. Verification and data preservation

Latest post-CSV run: **152 tests PASS, 0 failures**, production build PASS. Evidence: `test-results/release/regression.log`, `test-results/release/build.log`, `test-results/release/checks.json`, `test-results/unblock-checks.log`. Run timestamp `2026-10-23T18:52:22.858Z` is 24 October IST. Focused CSV results: `test-results/unblock-csv.log`.

Prior checks reused: hosted migration ledger matches all 24 migrations through `202610230013` (`pilot-migrations.log`); private storage (`pilot-storage.log`); hosted audit (`hosted-auth-audit.json`); Admin refresh/logout and protected API rejection (`pilot-admin-retest.log`). Latest audit retained 5 profiles, 13 Auth identities, 5 complaints, 10 history records, 14 notifications, 1 attachment and 16 floors. No production records were mutated by the CSV work. Existing nontransactional audit exports are not full Auth/password/storage backups.

Prior safe fixes retained: remove broken Google option from public forms; guard empty photo-dialog image URL. This continuation updates obsolete documentation that previously described the provider choice as pending. No database reset, migration rewrite, role reassignment, verification bypass, billing or public rollout occurred.

## 7. Remaining dependencies and final readiness

| Dependency | Needed to continue |
| --- | --- |
| Authorized sender | Approved sender address/provider or NIT relay; private credentials and successful delivery test |
| Real rooms | Confirm Aryabhatta 327 floor and floor-numbering convention; provide any additional approved rooms/block |
| Staff tester | Owner-approved name, email, department and hostel, followed by private invitation acceptance |
| HTTPS environment | Owner-confirmed site/account and release approval for public preview; exact URL then drives callback configuration |
| Real acceptance | Mailbox owner enters password privately; Android/iPhone users perform actual device checks |

**NOT READY.** All four launch blockers remain unresolved at the live acceptance level. The room CSV gap is fixed and tested; email delivery, room data, Staff nomination and HTTPS/device access remain explicit dependencies. Proposed controlled pilot remains 5–10 authorized students, existing Admin and suitable nominated Staff, one hostel initially, subject to successful acceptance and owner approval. No rollout has been activated.

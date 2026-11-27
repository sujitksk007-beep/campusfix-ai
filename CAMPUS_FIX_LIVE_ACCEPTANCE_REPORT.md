# Campus Fix live acceptance report

24 October 2026 IST. **NOT READY. No pilot activated.**

## Fresh execution results

Checked the live Supabase SMTP dashboard, queried public Auth configuration, and made read-only count queries against the actual hosted database. Opened Netlify to inspect hosting access. No records or provider settings were changed.

- Supabase SMTP dashboard: custom SMTP switch OFF; no configured sender available through this page. Observed at `https://supabase.com/dashboard/project/loyufosfiojqvqtdxudn/auth/smtp`.
- Auth API at `2026-10-23T19:22:16.311Z` (24 October IST): email enabled, signup enabled, Google disabled, automatic email confirmation true, application readiness false. Evidence: `test-results/signup-provider.json`.
- Hosted counts at `2026-10-23T19:22:48.958Z`: 2 hostels, 16 floors, **0 rooms, 0 Staff profiles, 0 invitations**, 5 complaints and 1 attachment. Evidence: `test-results/live-counts.json`. These counts are unchanged from the previous report. This targeted count check is not a full backup or row-content comparison.
- Netlify opens its **Log in** screen. No authenticated hosting account/site could be inspected. No local `.netlify/state.json` or Git remote is configured. There is no verified HTTPS preview URL.
- Required local Supabase public/server keys and APP_URL are present (values not exposed). APP_URL is still `http://localhost:3000`. Local provider selector is unset and defaults to Supabase in code; Netlify configuration explicitly sets Supabase. Hosting runtime variables remain unverified because the dashboard is unauthenticated.

Completed since earlier reports: room CSV parser/UI and template, owner setup guide and corrected example readiness flag. No live external prerequisites were found completed in this fresh inspection.

## Acceptance results

| Test | Result | Evidence and limits |
| --- | --- | --- |
| Next.js deployment configuration | PASS | Existing `netlify.toml`: Node 22, Next build, `.next`, API/private and service-worker cache headers; source configuration only |
| HTTPS preview / server runtime | BLOCKED | Actual URL: none verified. Netlify login and explicit publication approval required |
| Hosted database connectivity | PASS | Fresh successful read-only counts in `live-counts.json` |
| Migration ledger | PASS | Prior `pilot-migrations.log`: 24 migrations through 013; not repeated this turn |
| Authorized custom SMTP | BLOCKED | Live dashboard switch OFF; no authorized sender provided |
| Student registration | FAIL | Latest request evidence remains prior `pilot-registration.json` HTTP 503. Fresh configuration confirms readiness false; no redundant request sent |
| Actual email delivery | BLOCKED | No new email requested/delivered; mailbox receipt not claimed |
| Verification callback / first password | BLOCKED | Missing delivery and HTTPS environment; historical setup-page arrival is insufficient |
| Returning Student login / recovery / logout | BLOCKED | No completed live student acceptance session |
| Admin provider session, persistence, logout | PASS | Prior `pilot-admin-retest.log`; this was an authorized provider-issued session |
| Admin password-entry login | NOT TESTED | Provider session test does not establish password-entry success |
| Actual room import | BLOCKED | Fresh count 0; owner has not confirmed Aryabhatta 327 floor/block |
| Room CSV validation | PASS | Prior 152-test release includes CSV tests; no import into hosted DB |
| Real Student room selection | BLOCKED | No actual rooms configured |
| Staff invitation / activation / password / login | BLOCKED | Fresh counts zero; no owner-authorized Staff tester supplied |
| Staff hostel/department isolation | PASS | Existing automated authorization checks only; live nominated-account test BLOCKED |
| Complaint with actual photo saved | BLOCKED | No new test complaint; Student/room/Staff prerequisites absent |
| New complaint photo / IST / newest-first in Admin | BLOCKED | Existing fixture checks are not proof of a new live submission |
| Staff assignment/update / Student resolution | BLOCKED | No real lifecycle executed |
| Eligible evidence cleanup | BLOCKED | No eligible test lifecycle; existing evidence untouched |
| Private storage inspection | PASS | Prior `pilot-storage.log`; new complaint/photo access remains untested |
| Android physical device | BLOCKED | No approved HTTPS preview or authorized device session |
| iPhone physical device | BLOCKED | Same; desktop viewport results are not physical-device evidence |
| PWA/browser layout | PASS | Prior production browser and viewport tests; installation/camera/update behavior on phones remains BLOCKED |
| Regression/build | PASS | Existing 152/152 and production build in `test-results/release/checks.json`; no application code changed this turn |

## Free-tier limits

Previously verified official sources remain in `CAMPUS_FIX_FINAL_SETUP.md`: Netlify credit-based Free has 300 credits/month hard cap with no automatic recharge; quotas can pause availability. Actual owner account/plan and available balance could not be checked at the login screen. SMTP2GO candidate Free permits 1,000/month, 200/day and 25/hour without a verified sender domain; no sender account is configured here. SMTP delivery must remain blocked rather than bypass verification or purchase capacity.

Supabase storage/egress headroom is **NOT TESTED** in this turn. Existing private storage controls are not evidence of remaining provider quota. Confirm owner dashboard usage before pilot. No billing, payment method, paid SMTP, paid hosting or domain purchase was activated.

## Exact owner actions preventing execution

1. Log into the Netlify tab privately so the actual site/account and plan can be inspected. If an existing site exists, identify it. Publication is still prohibited until explicit approval under the current request.
2. Supply the authorized sender address/provider or approved NIT relay and configure credentials privately in its dashboard. Complete sender verification and diagnostic delivery; then SMTP/confirmation/readiness can be configured and mailbox acceptance tested. Do not send secrets in chat.
3. Confirm Aryabhatta 327's actual floor/block and numbering convention, or supply an approved CSV mapped to an existing floor. No floor may be inferred from 327.
4. Nominate Staff name, email, department and allowed hostel; account owner performs private password setup.
5. Make an authorized Android/iPhone available after HTTPS and authentication work. User-controlled mailbox/password actions are required for acceptance.

Netlify login and Supabase SMTP tabs are retained for handoff. No request to approve a pilot is made: the critical gates have not passed. The report records actual observations rather than another setup plan. No deployment, invitation, room import or live complaint mutation was attempted without the missing prerequisites.

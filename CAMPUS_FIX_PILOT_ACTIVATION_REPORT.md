# Campus Fix pilot activation report

24 October 2026. **NOT READY — pilot not activated.**

This continuation prepares owner setup and corrects the environment template. No deployment, SMTP account, room, Staff identity or complaint was created. Existing evidence is reused explicitly; no fresh live acceptance success is claimed.

| Requirement | Status | Evidence / remaining dependency |
| --- | --- | --- |
| Owner guide | PASS | `CAMPUS_FIX_FINAL_SETUP.md`: Roman Hinglish dashboard steps, values, secrets and success checks |
| Next.js preview configuration | PASS | Existing `netlify.toml`: Node 22, build, `.next`, API/SW cache headers; no static export |
| Public HTTPS deployment | BLOCKED | No verified URL; owner site/account and explicit publication approval needed |
| Hosting runtime/callback smoke test | BLOCKED | Must run on actual approved preview; local build is insufficient |
| SMTP sender/configuration | BLOCKED | No authorized sender credentials/verified sender available; no settings changed |
| Student registration request | FAIL | Latest real probe `test-results/pilot-registration.json` returned 503 delivery guard |
| Email arrival / first password / returning login | BLOCKED | Real mailbox-owner flow needs configured sender and preview |
| Recovery | BLOCKED | Current delivery prerequisite missing |
| Admin authenticated session, refresh, logout | PASS | Prior `pilot-admin-retest.log`; provider-issued authorized session, not password-entry login |
| Admin password-entry login | NOT TESTED | Separate from provider-session test |
| Staff invitation implementation | PASS | Existing hashed single-use 48-hour invitation and regression checks |
| Real Staff invitation, activation, login and scoped access | BLOCKED | Owner-authorized identity/department/hostel missing |
| Room CSV implementation | PASS | Parser tests and existing transactional API; blank template available |
| Actual rooms configured | BLOCKED | Latest verified count 0; room 327 floor/block not confirmed; no new import |
| Hosted migrations / existing data connectivity | PASS | Prior `pilot-migrations.log`, `hosted-auth-audit.json`; 24 migrations matched |
| Private storage inspection | PASS | Prior `pilot-storage.log`; no bucket made public |
| New real photo complaint / Admin Overview / Staff update / student closure | BLOCKED | No completed live acceptance complaint; account/room prerequisites absent |
| Real evidence retention cleanup | BLOCKED | No eligible new acceptance complaint; no existing evidence deleted |
| Actual-page responsive browser tests | PASS | Prior `pilot-auth-browser.log` at 320/390/1280; browser tests only |
| Production PWA browser checks | PASS | Prior `release-pwa.log` / `mobile-production.json`; not phones |
| Physical Android Chrome | BLOCKED | No authorized device session and verified HTTPS preview |
| Physical iPhone Safari | BLOCKED | No authorized device session and verified HTTPS preview |
| Automated regression / production build | PASS | Latest unchanged application code: 152 tests, zero failures; `test-results/release/checks.json` |
| Pilot activation | BLOCKED | Critical acceptance missing; no rollout authorized or started |

## Changes in this continuation

- Created `CAMPUS_FIX_FINAL_SETUP.md` and this report.
- Corrected `.env.zero-cost.example`: removed the misleading implication that student email needs no SMTP; explicitly set readiness false and explained private Supabase SMTP setup.
- No application behavior changed. Existing regression/build results remain applicable; no unnecessary full rebuild was run for documentation/comments and the example environment flag.

## Free-tier checks

Netlify documentation advertises no-card Free signup. Current credit-based Free is $0, 300 credits/month, hard limit and no automatic recharge. It supports Next.js server features and runtime environment variables; actual account plan, resource use and deployed Next.js compatibility still require verification. Reaching quota can pause availability. Sources: [no card](https://www.netlify.com/blog/introducing-netlify-free-plan/), [credit plan](https://docs.netlify.com/manage/accounts-and-billing/billing/billing-for-credit-based-plans/credit-based-pricing-plans/), [Next.js](https://docs.netlify.com/build/frameworks/framework-setup-guides/nextjs/overview/), [function variables](https://docs.netlify.com/build/functions/environment-variables/).

SMTP2GO Free publishes 1,000 emails/month and 200/day; without verified sender domains, 25/hour also applies. Authorized sender verification and account eligibility are prerequisites, not assumed complete. Brevo Free publishes 300/day but has its own sender/domain requirements. Neither is configured or delivery-tested here. Sources: [SMTP2GO plan](https://support.smtp2go.com/hc/en-gb/articles/223087947-Free-Plan), [hourly cap](https://www.smtp2go.com/blog/know-your-sending-limits/), [Brevo plan](https://help.brevo.com/hc/en-us/articles/208589409-About-Brevo-s-pricing-plans).

Current account-specific Supabase storage/egress/Auth usage headroom was not freshly measured in this continuation. Inspect owner dashboard usage before inviting testers; no capacity guarantee is made. Preserve the delivery guard on failure, respect resend limits and pause onboarding at quota exhaustion. No billing/payment method was activated.

## Exact owner actions

1. Identify authorized sender/provider or approved institutional relay; configure secrets privately and confirm an actual diagnostic delivery. Then follow the guide's Supabase confirmation/templates/readiness sequence.
2. Confirm Aryabhatta 327's actual floor/block and hostel floor numbering; supply any additional approved rooms.
3. Nominate Staff name, email, department and allowed hostel; Staff enters their own password using a private invitation.
4. Confirm owner-controlled free Netlify site/account. After reviewing prepared configuration, explicitly authorize a public HTTPS preview before publication; this is separate from pilot activation.
5. Complete mailbox-owner password tests, real complaint chain and actual Android/iPhone checks on that preview. Record evidence without secrets.

Only after these critical checks pass should the owner approve the controlled pilot. Existing users, complaints, evidence, identity mappings and migrations remain preserved. No Clerk migration, native app build or pilot activation occurred.

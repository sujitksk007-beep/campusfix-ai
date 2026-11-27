# Email signup repair — 23 October 2026

Continuation 24 October: the owner explicitly selected keeping Supabase and prohibited Clerk migration. Browser dashboard confirms Confirm email OFF, email provider ON, and Require current password when updating OFF. No provider settings were changed without a functioning authorized sender. Latest checks after CSV import support: 152 regression tests and production build PASS (`test-results/release/checks.json`). See `CAMPUS_FIX_UNBLOCK_REPORT.md` for remaining external dependencies.

The exact Google warning originates in `app/api/auth/google/route.ts`, after a live Supabase settings check. It is a custom error reporting a disabled provider, not a Clerk error. The former button called a real OAuth endpoint. Google is now removed from both public login and signup; its unused backend integration remains for a future fully configured rollout.

Live settings evidence: `test-results/signup-provider.json`: active provider Supabase, Google false, email true, signup enabled, automatic email confirmation true, application email-delivery readiness false. Installed Clerk is historical; `lib/auth-provider.ts` explicitly rejects it. Switching back requires an explicit migration decision, not a UI change. No provider or user records were changed by this repair.

Email registration currently remains BLOCKED by `requireEmailDelivery()` before provider submission. Removing Google alone does not fix email delivery. Supabase retention is confirmed; the missing prerequisite is an authorized, functioning SMTP sender.

With Supabase retained: inspect Email provider confirmation settings and approved SMTP delivery, disable automatic confirmation, verify signup/magic-link templates and exact callback allowlist, then enable AUTH_EMAIL_DELIVERY_READY only after validating actual delivery. Do not paste SMTP secrets in chat. Use provider links (`ConfirmationURL` or documented token-hash callback), never a manually entered OTP or fake verification. Local callbacks are `/auth/callback` and `/auth/email-session`; first-password page is `/auth/setup-password`.

Existing backend already requires trusted one-time email proof, exact nitp.ac.in domain, active student identity, authenticated password enrollment via `updateUser`, and confirmed provider password storage before completing onboarding. It creates no second password database, requires no roster, and preserves profile UUIDs. Existing passwords are not overwritten by the setup retry flow.

Browser tests passed 320/390/1280 widths against the real local pages: Google button absent, email-only signup, invalid Gmail rejected, recovery/invitation forms and no horizontal overflow. Evidence: `test-results/signup-browser.log`. Earlier owner confirmed email delivery and setup-screen entry, but first-password completion, subsequent login and real recovery have not been observed. No new email was sent in this repair because authorized SMTP delivery remains unavailable.

Official provider references: [Supabase passwordless email](https://supabase.com/docs/guides/auth/auth-email-passwordless), [password enrollment](https://supabase.com/docs/guides/auth/passwords), [SMTP limitations](https://supabase.com/docs/guides/auth/auth-smtp). Supabase default SMTP is restricted and is not evidence of reliable general student delivery.

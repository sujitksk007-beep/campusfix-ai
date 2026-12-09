# Campus Fix setup and release checks

This guide reflects the local code reviewed on 2 December 2026. Older setup notes described a different Clerk/alias/credential flow and are superseded. No deployment or hosted database changes were made during this review.

## Run locally

Use Node 22 or newer and install from the lockfile:

```text
npm ci
npm run dev
```

Copy required values from `.env.zero-cost.example` into a private local environment file. Keep the Supabase service-role key server-only. Use the exact app origin in `APP_URL`; production must use HTTPS. Never commit `.env.local`, `.safety`, `.runtime`, build outputs, or user data exports.

## Authentication and email

- Supabase Auth is the active provider. Use the current routes in `app/api/auth`; do not use old browser-side Clerk or internal `.invalid` alias instructions.
- Students sign up with an exact `@nitp.ac.in` email. A provider-confirmed email link is required before account provisioning; password setup follows verification.
- Current eligibility proves ownership of the college domain, not current enrollment. Add an enrollment-roster check before release if the product requires student-only access.
- Staff are added through an administrator-issued, single-use invitation. Public role selection and admin signup are disabled.
- Keep `AUTH_EMAIL_DELIVERY_READY=false` until an authorized SMTP sender is configured in Supabase and a test mailbox successfully completes signup, recovery, and secure email change. The application then requires `true` to open those email flows.
- Configure email confirmation, secure email change, the exact `/auth/callback` allowlist, and provider token-hash templates. Confirm provider settings in the intended hosted project before enabling real users.

## Database and deployment

The local migration directory is not proof of the hosted schema. Before any deployment, authenticate to the intended Supabase project, inspect its migration ledger and schema, take an approved backup, rehearse the exact unapplied migrations, and verify preservation. Never run `db reset`, manually mark migrations applied, use old generated SQL bundles, or bootstrap a replacement admin to bypass a problem. Deployment changes are outside the local checks in this review.

Deploy the Next.js server application with a host that supports its route handlers, cookies, and image processing. Set the public Supabase URL and anon key in the client build environment; set the service-role key and other secrets only on the server. Set `APP_URL` to the deployed HTTPS origin (for example, the production `*.vercel.app` address). Staff invitation and password recovery links use this public origin; production rejects loopback origins so `127.0.0.1`/`localhost` links are never emailed. In Supabase Auth URL Configuration, allow the deployed URL and the exact callback redirects used by the app. Verify the chosen host's current billing limits, build adapter, runtime, and image support directly before relying on a free-tier claim.

## Release acceptance

Run the repository's local checks:

```text
npm test
npm run typecheck
npm run lint
npm run build
```

Before inviting users, test provider email delivery and password recovery, existing-account handling, all roles, logout/session revocation, private complaint/photo access, and staff assignment scope on the intended hosted deployment. Test the PWA on real phones, including camera/gallery capture, offline navigation, updates, and absence of private records in browser cache. This repository produces a server-backed web app/PWA; it does not by itself produce an APK or IPA.

For the current login steps and known student eligibility limit, see [the login guide](../CAMPUS_FIX_LOGIN_GUIDE.md). For the dated migration and hosted evidence, see [the NIT Patna authentication record](NITP-AUTH-IMPLEMENTATION.md) and [release progress](../CAMPUS_FIX_PROGRESS.md).

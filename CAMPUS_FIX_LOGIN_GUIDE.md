# Campus Fix — current login and app guide

Last updated: 2 December 2026. This guide describes the local code in this repository. It does not claim a new hosted deployment or a native Android/iOS package.

## Before enabling email accounts

Student registration, recovery, and email re-verification remain closed while `AUTH_EMAIL_DELIVERY_READY=false`. Keep it false until an authorized SMTP sender is configured in Supabase and a real test mailbox receives and completes signup, recovery, and secure email-change links. Use the deployed HTTPS origin in `APP_URL`, enable email confirmation and secure email change, and allow only the exact `/auth/callback` redirect. Never place SMTP or service-role credentials in browser-visible variables or commit them.

The app accepts only an exact `@nitp.ac.in` student address. Current eligibility checks verified domain ownership; it does not consult an enrollment roster. Because other members of the institute may also have that domain, email ownership alone does not prove current student enrollment. If enrollment-only access is required, add an approved roster check before opening registration to users.

## Student

1. Open `/signup`, enter your name and official college email, and request a verification link.
2. Open the secure link from the same inbox. Set your first password after email verification.
3. Sign in at `/login`; the app selects the stored role automatically.
4. Use **Forgot Password?** to request a provider recovery link. Password changes require that verified link; the app does not accept a password-only reset request.
5. If your account uses an old address, choose **Existing student with a different email?**. Enter the current password and new `@nitp.ac.in` address, confirm both inboxes, then ask an administrator to link the verified email to the existing profile. The student UUID and complaint history stay the same.

## Staff and administrators

Staff accounts are created from an administrator-issued invitation. The administrator sends the private single-use invitation through an approved channel; Campus Fix does not send invitation emails. The staff member sets a password while accepting the invitation, then uses the common login page.

Administrator accounts are provisioned privately. There is no public admin signup or role selector. Do not create a replacement administrator to recover an existing account.

## App installation and release checks

The repository builds a server-backed Next.js app and public-only PWA. A native APK/IPA has not been produced. Before a campus launch, test installation on real Android and iOS devices, physical camera/gallery capture, offline behavior, update flow, private photo access, account recovery, and role-scoped actions against the intended hosted project.

For current code setup, release checks, and deployment-specific evidence, see [README](README.md), [NIT Patna authentication implementation](docs/NITP-AUTH-IMPLEMENTATION.md), and [release progress](CAMPUS_FIX_PROGRESS.md). Historical setup reports may describe older auth flows; do not use old alias/bootstrap instructions.

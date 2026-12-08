# CampusFix Podman audit setup checkpoint

Updated: 2026-12-04

## Current phase

The official Podman Desktop app is installed, and Windows has enabled the WSL and Virtual Machine Platform optional features. Each DISM enablement operation returned exit code `3010`, which requires a Windows restart. The machine has **not** been restarted automatically. Resume this setup after Windows is restarted and the user returns.

## Verified setup evidence

- Podman Desktop 1.31.0 came from the official `containers/podman-desktop` GitHub release for `v1.31.0`, as listed by the official WinGet `RedHat.Podman-Desktop` manifest.
- The downloaded installer SHA-256 matched the WinGet manifest: `ede10a7e779c166bc7332ca790c82e17e2a74a249c40dedee145700d547254b1`.
- Windows Authenticode reported `Valid`, signed by `Red Hat, LLC`.
- Podman Desktop is installed per-user at `%LOCALAPPDATA%\Programs\Podman Desktop`; WinGet reports version 1.31.0.
- The attempted `winget install --scope user` path reported “No applicable installer found”; the verified official installer was then run and installed at the current user's path.
- The Windows account was not an administrator. `wsl --status` originally reported WSL absent. WSL 3.0.5.0 and kernel 6.1.58.1 are now installed.
- Firmware virtualization and the Windows hypervisor were previously detected as enabled. WSL status then reported that the Virtual Machine Platform component was not enabled and WSL2 could not start.
- Standard UAC elevation was requested for DISM to enable `Microsoft-Windows-Subsystem-Linux` and `VirtualMachinePlatform`, each with `/NoRestart`. Each operation returned `3010` (success with restart required); no forced restart was performed.

## Supabase isolation configuration

- The sole active config in `supabase/` is `config.jsonc`; no `config.json` or `config.toml` is present.
- `npm.cmd exec supabase -- --version` returned `3.5.0`.
- `npm.cmd exec supabase -- config validate` returned `valid: true`, `complete: true`, and `file: supabase\\config.jsonc`.
- Project ID: `campusfix-auth-audit-local-20261204`.
- Configured local ports: API 55431, database 55432, Studio 55433, email capture UI 55434, SMTP 55435, shadow database 55430, pooler 55439.
- App site URL and redirects point only to `127.0.0.1:3110` and `localhost:3110`.
- Seed loading is disabled and `sql_paths` is empty.
- Local email capture and Storage are enabled.
- `supabase start` has **not** succeeded. Before Podman installation, it reported no Docker/Podman runtime. No containers, database, or Auth identities have been created.

## Resume after restart

1. Recheck `wsl --status`, `wsl --version`, and the WSL/Virtual Machine Platform feature state. If Windows requests another restart or administrator action, stop and report it; do not force a restart or bypass UAC.
2. Verify Podman Desktop and obtain/install its Podman CLI through the official user-scope route. Verify `podman --version`, `podman machine list`, initialize/start the WSL2 machine, and check `podman info` and the Docker-compatible API socket.
3. Re-run `supabase config validate` and confirm the config and all configured ports before starting anything.
4. Start only the local stack with the pinned local Supabase CLI. Verify PostgreSQL, Auth, Storage, local email capture, migrations, and service health. Do not run `supabase link`, `db push`, or any remote command.
5. Apply existing migrations only after confirming the CLI is using this local project. Provision disposable synthetic roles, then run authenticated Student, Staff, and Admin production-runtime browser workflows and security checks.
6. Record exact outcomes and blockers in this checkpoint and the existing implementation audit. Do not commit.

## Not yet completed

## Resumption completed (4 December 2026)

The prior pending-state notes above are historical. Podman 6.2.0/6.2.1 and Podman Desktop 1.31.0 are installed and verified; the WSL2 Podman machine is running. The user restarted Windows after authorized WSL and VirtualMachinePlatform feature enablement. Docker Desktop was not installed.

The isolated Supabase 3.5.0 stack for `campusfix-auth-audit-local-20261204` is running through Podman's Docker-compatible API. All services are healthy/up; API and Storage health checks return HTTP 200; Mailpit is reachable; the migration ledger is 24/24. Only `config.jsonc` is active, config validation reports no remotes, and seeding remains disabled. Windows listener bindings for ports 55431–55435 are loopback-only; WSL NAT has no explicit LAN portproxy.

Production-runtime Admin and Staff workflows passed through real password sessions and the Admin-issued one-time invitation. Student registration delivered to local Mailpit and the one-time provider link was consumed, but Chromium's navigation to the app callback failed with `ERR_SSL_PROTOCOL_ERROR` through the temporary local TLS proxy. A confirmed-email Student profile was then prepared using the trusted local service role solely to continue complaint and role authorization tests; browser callback/password enrollment remains unverified. The Admin CLI bootstrap function is revoked from service_role, so the existing bootstrap script cannot provision the first Admin.

Authenticated complaint lifecycle passed: Student submitted a private photo complaint; Admin assigned and approved; Staff transitioned through work_started, in_progress and resolved; Student verified. Admin endpoints denied Student and Staff with 403; anonymous private-object access was rejected; logout removed protected Student access. The authorized signed photo was deleted by verified-closure cleanup. All public tables had RLS enabled, the evidence bucket was private, and local data had no orphan profiles/Auth users.

Final regression: 161 tests passed; typecheck, lint, six-viewport production browser suite, and production build passed. PGlite database benchmark passed (10,000 profiles and 5,000 complaints). It is an embedded sequential benchmark, not a live PostgreSQL or concurrency capacity test. No hosted operations or commits occurred. See the [existing implementation audit](./EXISTING-IMPLEMENTATION-AUDIT-2026-12-04.md) for full results and blockers.

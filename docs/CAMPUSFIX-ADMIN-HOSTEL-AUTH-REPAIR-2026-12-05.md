# CampusFix Admin Hostel Authentication Repair

Date: 2026-12-05

## Root cause

The Admin shell and page used the CampusFix Auth.js/PostgreSQL identity, but the hostel API used `requireUser()` from the legacy Supabase auth helper. That helper expects a Supabase Auth session. A valid CampusFix session therefore reached `/api/admin/hostels` and was rejected with HTTP 401 (`Sign in to continue.`).

## Repaired and reviewed scope

The hostel, floor, and room API paths now authorize with `currentCampusContext()` and query/update the local PostgreSQL schema. Hostel creation writes the hostel and its eight floor records in one transaction. Room imports and resident reassignment use parameterized database operations. Archiving is checked in the API and guarded by a PostgreSQL trigger against active complaints or active resident assignments. The Admin hostel page now handles loading, empty, error, duplicate-submit, edit, archive, and restore states with responsive layouts.

Follow-up work also moved the Admin settings and complaint statistics endpoints to the same Auth.js identity and PostgreSQL context. These endpoints no longer call the legacy Supabase auth helper.

## Verification

- Unit suite: 165 passed.
- Typecheck, lint, and production build: passed.
- Production Playwright suite on a disposable PostgreSQL clone: passed, including Admin hostel creation/edit/archive/restore, eight-floor creation, room creation, floor label update, duplicate rejection, Student denial, and 320/390/768/1280 pixel viewports.
- Live local app at `http://127.0.0.1:3000`: Admin browser login passed against `127.0.0.1:55441/campusfix2`; the existing account ID was preserved. Header displayed `Sujit Kumar / Admin`; `/admin/hostels` loaded; password recovery and hostel APIs both returned 200; no browser page errors were observed.
- Follow-up live check after rebuilding/restarting the app: the same genuine Admin session received HTTP 200 from `/api/admin/settings` and `/api/complaints/stats`; no browser page errors were observed.
- Database benchmark: passed on the isolated benchmark fixture.
- `npm audit --omit=dev`: zero known production dependency vulnerabilities.
- `git diff --check`: passed.

The live primary database had no hostel records before this verification. The full hostel mutation workflow ran against a disposable clone; no synthetic hostel data was added to the primary database.

## Remaining audit findings

The auth mismatch is broader than Hostel Management. These routes still import the legacy `requireUser()` helper and have not been migrated or fully authenticated against CampusFix Auth.js/PostgreSQL:

- Admin: accounts, activation, staff, storage, and student-link.
- Other operations: complaints creation/detail/photo, issues, and call dispatch.

Several of these are coupled to Supabase queries or stored procedures that have no local PostgreSQL equivalent in the numbered CampusFix 2.0 migrations. Replacing only their identity guard would leave the route unusable after login, so they require coordinated data-layer migration rather than an auth-only shim.

Consequently this repair does not establish consistent authentication across the entire Admin system. Staff-role workflows and those remaining endpoints require a separate migration and browser verification. Do not interpret this document as a production-readiness certification.

## Repository state

No commit was created. The working tree contains extensive pre-existing user changes as well as the repair; all of them were preserved.

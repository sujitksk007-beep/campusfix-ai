# CampusFix AI — Readiness Audit Report (Phase 1)
**Date:** October 18, 2026  
**Environment:** Next.js 16.3.4 (Turbopack) | React 19.3.0 | Node.js v24.21.0 | Supabase PostgreSQL & Storage  
**Scope:** Architecture, Security, RLS, Workflow, Baseline Performance, Test Coverage & Readiness  

---

## 1. Executive Summary

A comprehensive repository audit of the **CampusFix** issue reporting and maintenance platform was conducted. The application baseline was inspected across its routes, database migrations, security policies, API endpoints, and test suites.

* **Build & Typecheck:** `npm run build` and `npm run typecheck` both exit with **0 errors**.
* **Test Suite Baseline:** 78 native unit/integration tests: **67 passed, 9 failed, 2 skipped**.
* **Browser Smoke Tests:** Playwright end-to-end test failed on login page header mismatch.
* **Linting:** ESLint found **6 errors** and **42 warnings**.
* **Core Strengths:** Robust deterministic priority classification, strict student complaint isolation in PostgreSQL RLS, protected admin bootstrapping via server-verified email ownership, and unselected mandatory hostel selection on complaint submission.
* **Key Vulnerabilities / Blockers:**
  1. `lib/calls.ts` references `TWILIO_WHATSAPP_NUMBER` instead of `TWILIO_FROM_NUMBER`, breaking 8 automated voice dispatch unit tests.
  2. `app/auth/callback/route.ts` throws an unhandled error when tokens are absent due to calling `auth.auth.getSession()` on an incomplete mock/client.
  3. `lib/workflow.ts`'s `canReadComplaint` fails to verify staff hostel assignment, differing from the database RLS join against `staff_hostels`.
  4. `app/login/page.tsx` was converted to password authentication, conflicting with the email OTP/Magic Link architecture and breaking browser smoke tests.
  5. Staff dashboard and API currently expose status change mutations (`work_started`, `in_progress`, `resolved`), which conflicts with the updated view-only staff requirement.

---

## 2. Architecture & Inventory

### 2.1 Technology Stack & Versions
* **Frontend Framework:** Next.js `16.3.4` (App Router, Turbopack enabled)
* **UI Library:** React `19.2.0` (resolved `19.3.0`), React DOM `19.3.0`
* **Icons & Styling:** Lucide React `^0.468.0`, Vanilla CSS ([app/globals.css](file:///c:/Users/sujit/Downloads/campusfix-ai-starter/campusfix-ai/app/globals.css))
* **Database & Auth Client:** Supabase SSR `@supabase/ssr@0.12.7`, `@supabase/supabase-js@2.116.0`
* **Telephony / Voice:** Twilio SDK `^6.1.1`
* **Testing Libraries:** `@electric-sql/pglite@0.5.8`, `playwright-core@1.63.0`, Node.js native test runner (`node:test`)
* **Unused Dependencies:** `@clerk/nextjs@^7.9.4` is present in `package.json` and `.env.local` keys, but is not imported or used anywhere in application code.

### 2.2 Environment Variables (Names Only)
The application relies on the following environment variable names (values kept secure and omitted):
* Application: `APP_URL`
* Supabase: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`
* Administration: `ADMIN_EMAILS`
* Telephony: `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER`, `TWILIO_WHATSAPP_NUMBER`
* Worker & Cron: `CRON_SECRET`
* Clerk (Dead configuration): `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`, `NEXT_PUBLIC_CLERK_SIGN_IN_URL`, `NEXT_PUBLIC_CLERK_SIGN_UP_URL`, `NEXT_PUBLIC_CLERK_AFTER_SIGN_IN_URL`, `NEXT_PUBLIC_CLERK_AFTER_SIGN_UP_URL`, `NEXT_PUBLIC_CLERK_FRONTEND_API`

### 2.3 Route & API Inventory
* **Public Pages:** `/` (Landing), `/login` (Sign in / Sign up), `/resolved` (Public resolved complaints with 1m ISR), `/_not-found`
* **Student Pages:** `/student` (Dashboard), `/student/new-complaint` (Submission form), `/student/complaints/[id]` (Detail & feedback)
* **Staff Pages:** `/staff` (Work queue & task cards)
* **Admin Pages:** `/admin` (Operations dashboard), `/admin/hostels` (Hostel manager), `/admin/staff` (Staff directory & invites), `/admin/settings` (System status)
* **API Handlers:**
  * Authentication: `/api/auth/login`, `/api/auth/logout`, `/api/auth/verify`, `/auth/callback`
  * Account & User: `/api/me`
  * Complaints: `/api/complaints`, `/api/complaints/[id]`, `/api/ai/classify`
  * Hostels: `/api/hostels`, `/api/hostels/[id]`
  * Admin Management: `/api/admin/staff`, `/api/admin/hostels`, `/api/admin/settings`
  * Notifications & Jobs: `/api/notifications`, `/api/jobs/dispatch`
  * Voice / Telephony: `/api/calls/dispatch`, `/api/calls/status`
  * Uploads / Storage: `/api/uploads`
* **Proxy / Middleware:** [proxy.ts](file:///c:/Users/sujit/Downloads/campusfix-ai-starter/campusfix-ai/proxy.ts) executes on incoming requests to refresh Supabase sessions and redirect unauthenticated access.

---

## 3. Database Schema, Migrations & Policies

### 3.1 Migration History & Table Structure
1. `202609100001_campusfix_secure.sql`:
   - Tables: `profiles`, `departments`, `hostels`, `complaints`, `complaint_updates`, `notifications`, `call_jobs`, `duplicate_links`.
   - Constraints: Foreign keys on reporter, department, assigned staff; unique idempotency index on `complaints(reporter_id, request_id)`.
   - Triggers: `campusfix_complaint_events` automatically creates timeline rows, queues notifications, and schedules call jobs upon insert or priority escalation.
2. `202609100002_staff_management.sql`:
   - Adds `staff_invites` table and `upsert_staff` RPC.
3. `20260917000000_whatsapp_schema.sql`:
   - Outbox extensions for WhatsApp notifications.
4. `20260918000001_sprint_backlog.sql`:
   - Adds junction table `staff_hostels (profile_id, hostel_id)`.
   - Rewrites `campusfix_can_read_complaint` to enforce matching both `department` AND `staff_hostels`.
   - Adds `claim_message_jobs` RPC and messaging outbox columns on `notifications`.
5. `202609210001_add_hostel_to_profiles.sql` & `202609210002_rls_policies.sql`:
   - Loosened `campusfix_can_read_complaint` with `(p.hostel_id IS NULL OR c.hostel_id = p.hostel_id)`. *Note: This conflicts with strict dual-matching requirement.*

### 3.2 Security & Storage Rules
* **Row-Level Security:** Enabled on all tables (`complaints`, `profiles`, `notifications`, `call_jobs`, `staff_invites`, `storage.objects`).
* **Service Key Isolation:** `SUPABASE_SERVICE_ROLE_KEY` is loaded only in `lib/supabase-server.ts` guarded by `import "server-only"`. Browser code only accesses public anon keys.
* **Storage Protection:** `complaint-evidence` bucket is private; files must be stored under `${profile.id}/${uuid}.${ext}`. Read access requires short-lived signed URLs (300s).

---

## 4. Core Feature Readiness Classification

| Feature / Domain | Classification | File References & Repository Evidence |
| :--- | :--- | :--- |
| **Email Sign-in & Zero Role Self-Grant** | **Implemented and verified** | [lib/auth.ts](file:///c:/Users/sujit/Downloads/campusfix-ai-starter/campusfix-ai/lib/auth.ts#L40), [tests/auth-security.test.mjs](file:///c:/Users/sujit/Downloads/campusfix-ai-starter/campusfix-ai/tests/auth-security.test.mjs#L104). Verified in unit tests: external domains are accepted, default role is strictly `student`, and student-controlled metadata is ignored. |
| **Initial Admin Bootstrapping** | **Implemented and verified** | [lib/auth.ts](file:///c:/Users/sujit/Downloads/campusfix-ai-starter/campusfix-ai/lib/auth.ts#L20), `tests/database.test.mjs:138`. Email must match `ADMIN_EMAILS` (`sujitksk007@gmail.com`) and require real email ownership verification via `provision_verified_profile`. Direct role updates fail with `permission denied`. |
| **Student Complaint Isolation** | **Implemented and verified** | `tests/database.test.mjs:86`, [app/api/complaints/route.ts](file:///c:/Users/sujit/Downloads/campusfix-ai-starter/campusfix-ai/app/api/complaints/route.ts#L20). Students only see complaints where `reporter_id = user.id`. |
| **Hostel Unselected Start & Persistence** | **Implemented and verified** | [app/student/new-complaint/page.tsx](file:///c:/Users/sujit/Downloads/campusfix-ai-starter/campusfix-ai/app/student/new-complaint/page.tsx#L18), [app/api/complaints/route.ts](file:///c:/Users/sujit/Downloads/campusfix-ai-starter/campusfix-ai/app/api/complaints/route.ts#L63). Starts unselected (`building: ""`), displays disabled "Select hostel" placeholder, prevents submission when empty, and persists unchanged to `complaints.hostel_id`. |
| **Deterministic Priority Classifier** | **Implemented and verified** | [lib/priority.ts](file:///c:/Users/sujit/Downloads/campusfix-ai-starter/campusfix-ai/lib/priority.ts), [tests/priority.test.mjs](file:///c:/Users/sujit/Downloads/campusfix-ai-starter/campusfix-ai/tests/priority.test.mjs). All 18 tests pass covering multilingual keywords, safety hazards, electrical rules, and daytime/nighttime boundaries. |
| **Admin Complaint Oversight & Staff Management** | **Implemented and verified** | [app/api/admin/staff/route.ts](file:///c:/Users/sujit/Downloads/campusfix-ai-starter/campusfix-ai/app/api/admin/staff/route.ts), `tests/routes.test.mjs`. Admins can view all reports, re-route departments, assign staff, and manage staff invites. |
| **In-App Notifications** | **Implemented and verified** | [app/api/notifications/route.ts](file:///c:/Users/sujit/Downloads/campusfix-ai-starter/campusfix-ai/app/api/notifications/route.ts), `tests/database.test.mjs:73`. In-app notifications generated by database trigger on submission, updates, and resolution. |
| **Staff Hostel & Department Matching** | **Partially working** | [supabase/migrations/20260918000001_sprint_backlog.sql](file:///c:/Users/sujit/Downloads/campusfix-ai-starter/campusfix-ai/supabase/migrations/20260918000001_sprint_backlog.sql#L220), [lib/workflow.ts](file:///c:/Users/sujit/Downloads/campusfix-ai-starter/campusfix-ai/lib/workflow.ts#L3). The database migration joins `staff_hostels`, but the TypeScript helper `canReadComplaint` in `lib/workflow.ts` only checks `department` without checking `hostel_id`. |
| **Staff View-Only Permissions** | **Partially working** | [app/staff/page.tsx](file:///c:/Users/sujit/Downloads/campusfix-ai-starter/campusfix-ai/app/staff/page.tsx#L43-L75), [app/api/complaints/[id]/route.ts](file:///c:/Users/sujit/Downloads/campusfix-ai-starter/campusfix-ai/app/api/complaints/[id]/route.ts#L51). Staff UI and API currently allow staff to update status (`work_started`, `in_progress`, `resolved`). Policy requires view-only access unless an explicit approved requirement establishes status-update permission. |
| **Session Restoration & Callback** | **Partially working** | [app/auth/callback/route.ts](file:///c:/Users/sujit/Downloads/campusfix-ai-starter/campusfix-ai/app/auth/callback/route.ts#L37). Calling `/auth/callback` without query tokens crashes with an unhandled error because `auth.auth.getSession()` is called without parameter pre-validation, failing unit test `auth-security.test.mjs:222`. |
| **Staff Invitation & Outbox Delivery** | **Partially working** | [app/api/admin/staff/route.ts](file:///c:/Users/sujit/Downloads/campusfix-ai-starter/campusfix-ai/app/api/admin/staff/route.ts#L90), [lib/whatsapp.ts](file:///c:/Users/sujit/Downloads/campusfix-ai-starter/campusfix-ai/lib/whatsapp.ts). Staff directory row is saved and Supabase user created with fallback password `StaffPassword123!`. WhatsApp delivery attempts occur, but delivery results are not verified end-to-end and rely on unverified numbers. |
| **Automated Voice Calls (Twilio)** | **Broken** | [lib/calls.ts](file:///c:/Users/sujit/Downloads/campusfix-ai-starter/campusfix-ai/lib/calls.ts#L27), [tests/calls.test.mjs](file:///c:/Users/sujit/Downloads/campusfix-ai-starter/campusfix-ai/tests/calls.test.mjs). `getVoiceConfig()` reads `TWILIO_WHATSAPP_NUMBER` instead of `TWILIO_FROM_NUMBER`, resulting in `config: null` and causing 8 out of 9 unit tests to fail. |
| **Browser Smoke Testing (Playwright)** | **Broken** | [tests/browser-smoke.mjs](file:///c:/Users/sujit/Downloads/campusfix-ai-starter/campusfix-ai/tests/browser-smoke.mjs#L22), [app/login/page.tsx](file:///c:/Users/sujit/Downloads/campusfix-ai-starter/campusfix-ai/app/login/page.tsx#L90). Test runner times out waiting for `/Sign in/i` heading because UI renders `Welcome Back` and renders a password form instead of the expected magic link flow. |

---

## 5. Measured Baseline Performance & Metrics

Metrics measured directly on the local Windows environment:

### 5.1 HTTP Latencies & Route Responses
* `GET http://localhost:3000/` (Landing page): **200 OK — 114ms**
* `GET http://localhost:3000/login` (Login page): **200 OK — 204ms**
* `GET http://localhost:3000/student` (Unauthenticated request): **307 Temporary Redirect — 14ms** (Redirects to `/login`)
* `GET http://localhost:3000/api/complaints` (Unauthenticated API): **401 Unauthorized — 213ms**

### 5.2 Build Output & Client Bundles
* `npm run build` compilation time: **4.3s** (Turbopack production build)
* Static route generation: **29 routes generated in 50s**
* Largest client chunks:
  1. `27bs5f9va7d0e.js`: **355.5 KB** (Next.js Turbopack runtime / React 19 core)
  2. `1mh6a-0e61pyc.js`: **229.1 KB** (Supabase SSR & vendor libraries)
  3. `0su56bdno13v1.js`: **165.7 KB** (Shared framework chunk)
  4. `0cz1d0mv5g_q7.js`: **112.6 KB** (App shell & UI components)
* **Total uncompressed JS payload:** ~860 KB

### 5.3 Static vs Dynamic Route Distribution
* **Static (○):** `/`, `/_not-found`, `/admin`, `/admin/hostels`, `/admin/settings`, `/admin/staff`, `/login`, `/notifications`, `/staff`, `/student`, `/student/new-complaint`
* **ISR (○ 1m):** `/resolved`
* **Dynamic (ƒ):** All `/api/*` endpoints, `/auth/callback`, `/student/complaints/[id]`, `proxy.ts` (Middleware)

### 5.4 Test Suite Status
* **Typecheck (`tsc --noEmit`):** **0 errors**
* **ESLint (`eslint .`):** **6 errors, 42 warnings**
  - 3 errors: `@typescript-eslint/no-explicit-any` in `app/admin/page.tsx`, `student/complaints/[id]/page.tsx`, `lib/whatsapp.ts`
  - 2 errors: `react-hooks/set-state-in-effect` in `app/staff/page.tsx`, `components/AppShell.tsx`
* **Native Unit/Integration Tests (`npm test`):**
  - Total: 78 | Pass: 67 | Fail: 9 | Skip: 2
  - Failures:
    1. `tests/auth-security.test.mjs:222` (Missing token error redirect assertion)
    2. `tests/calls.test.mjs` (8 tests failing due to missing `TWILIO_FROM_NUMBER` in voice config)
* **Browser Smoke Test (`node tests/browser-smoke.mjs`):**
  - Timed out on line 22 waiting for `/Sign in/i` heading.

---

## 6. Prioritized Work Ranking (P0 – P3)

Items are ranked according to user impact, security/data risk, frequency, affected roles, dependencies, and regression risk.

### Priority P0 — Security, Data Protection & Authentication Blockers
1. **P0-1: Auth Callback Unhandled Crash on Missing Tokens**
   - **Rationale:** High frequency & user impact. Any user landing on `/auth/callback` without valid parameters receives an unexpected 500 error instead of a clean redirect to `/login?error=Missing+sign-in+token`.
   - **Affected Roles:** All users (Student, Staff, Admin).
   - **Risk:** High (Authentication disruption).
2. **P0-2: Staff Hostel Isolation Discrepancy in `lib/workflow.ts`**
   - **Rationale:** Security/data risk. `lib/workflow.ts:canReadComplaint` currently verifies only department match, omitting the `hostel_id` match required by project rules. If client or server code relies on this helper, staff could view complaints outside their assigned hostel.
   - **Affected Roles:** Staff, Students.
   - **Risk:** High (Unauthorized cross-hostel data access).
3. **P0-3: Reconciliation of RLS Migration Policies for Staff Hostels**
   - **Rationale:** Security/data risk. Migration `202609210002_rls_policies.sql` reintroduced `p.hostel_id IS NULL`, which conflicts with the strict dual-matching requirement enforced in `20260918000001_sprint_backlog.sql` using the `staff_hostels` junction table.
   - **Affected Roles:** Staff, Students.
   - **Risk:** High (Data breach across hostels).

### Priority P1 — Functional Failures & Integration Inconsistencies
1. **P1-1: Twilio Voice Caller Configuration Mismatch**
   - **Rationale:** Functional blocker. `lib/calls.ts:27` expects `TWILIO_WHATSAPP_NUMBER` rather than `TWILIO_FROM_NUMBER`, breaking voice configuration and failing 8 unit tests in `tests/calls.test.mjs`.
   - **Affected Roles:** Staff on call duty, Admins.
   - **Risk:** Medium (Automated emergency escalation fails).
2. **P1-2: Login Page UI Alignment with OTP & Browser Tests**
   - **Rationale:** End-to-end testing blocker. [app/login/page.tsx](file:///c:/Users/sujit/Downloads/campusfix-ai-starter/campusfix-ai/app/login/page.tsx) renders "Welcome Back" with password inputs, while tests and project specifications require email OTP/Magic Link and heading matching `/Sign in/i`.
   - **Affected Roles:** Students, Staff, Admins, Automated QA.
   - **Risk:** Medium (Regression in automated smoke tests).
3. **P1-3: Staff View-Only Enforcement**
   - **Rationale:** Requirement compliance. Project Rule 6 mandates staff access is view-only unless explicitly approved. Status transition actions in `app/staff/page.tsx` and permissions in `app/api/complaints/[id]/route.ts` must be aligned to view-only.
   - **Affected Roles:** Staff.
   - **Risk:** Medium (Unauthorized state mutations).
4. **P1-4: Staff Invitation End-to-End Verification**
   - **Rationale:** Operational integrity. Admin staff invitation currently falls back to `StaffPassword123!` and attempts WhatsApp messages without verifying delivery receipt. Needs clear email/in-app fallback and accurate status feedback.
   - **Affected Roles:** Admin, invited Staff.
   - **Risk:** Medium (False invitation success reporting).

### Priority P2 — Linting Errors & Code Health
1. **P2-1: React Hook & Type Errors (ESLint)**
   - **Rationale:** Resolves 6 errors (`react-hooks/set-state-in-effect` in `AppShell.tsx` and `app/staff/page.tsx`; `@typescript-eslint/no-explicit-any` in admin, student, and WhatsApp modules).
   - **Affected Roles:** Developers, UI stability.
   - **Risk:** Low.
2. **P2-2: Unused Variables & Dead Imports**
   - **Rationale:** Resolves 42 ESLint warnings across route files and components.
   - **Affected Roles:** Code maintainability.
   - **Risk:** Low.

### Priority P3 — Cosmetic, Media Optimization & Dead Config Cleanup
1. **P3-1: Next.js Image Optimization**
   - **Rationale:** Replace raw `<img>` tags with Next.js `<Image />` in public and dashboard components to optimize LCP and bandwidth.
   - **Risk:** Very low.
2. **P3-2: Dead Clerk Dependency Pruning**
   - **Rationale:** Remove `@clerk/nextjs` from `package.json` and prune unused Clerk keys from environment templates.
   - **Risk:** Very low.

---

## 7. Recommended Safe Phase Order for Fixing P0/P1 Items

To ensure that existing passing tests remain unbroken and no regressions are introduced, fixes should proceed in the following sequence:

1. **Phase 2A — Voice Calling & Configuration Fix (P1-1):**
   - Edit [lib/calls.ts](file:///c:/Users/sujit/Downloads/campusfix-ai-starter/campusfix-ai/lib/calls.ts#L27) to support `TWILIO_FROM_NUMBER` (with fallback to `TWILIO_WHATSAPP_NUMBER`).
   - *Validation:* Run `node --test tests/calls.test.mjs` to ensure all 9 voice tests pass.
2. **Phase 2B — Auth Callback Missing Token Guard (P0-1):**
   - Edit [app/auth/callback/route.ts](file:///c:/Users/sujit/Downloads/campusfix-ai-starter/campusfix-ai/app/auth/callback/route.ts) to validate `token_hash` and `code` before invoking session calls, returning `Missing+sign-in+token` redirect on absence.
   - *Validation:* Run `node --test tests/auth-security.test.mjs` to achieve 13/13 passing tests.
3. **Phase 2C — Staff Hostel Dual-Matching Alignment (P0-2 & P0-3):**
   - Update `lib/workflow.ts:canReadComplaint` to check both department and assigned hostel ID.
   - Verify that PostgreSQL RLS policy relies strictly on `staff_hostels` junction table.
   - *Validation:* Run `node --test tests/workflow.test.mjs` and `node --test tests/database.test.mjs`.
4. **Phase 2D — Staff View-Only Permissions Alignment (P1-3):**
   - Audit and enforce view-only access in `app/api/complaints/[id]/route.ts` and `app/staff/page.tsx` as per Rule 6.
   - *Validation:* Verify that unauthorized staff status PATCH attempts return 403 Forbidden.
5. **Phase 2E — Login Screen & Smoke Test Alignment (P1-2):**
   - Align [app/login/page.tsx](file:///c:/Users/sujit/Downloads/campusfix-ai-starter/campusfix-ai/app/login/page.tsx) headings and OTP interaction to conform with both the student specification and [tests/browser-smoke.mjs](file:///c:/Users/sujit/Downloads/campusfix-ai-starter/campusfix-ai/tests/browser-smoke.mjs).
   - *Validation:* Run `npm run test:browser` to verify end-to-end browser smoke test passage.
6. **Phase 2F — Staff Invitation Feedback & Fallback (P1-4):**
   - Ensure `app/api/admin/staff/route.ts` records real invitation status and does not falsely claim delivery success.
   - *Validation:* Run `node --test tests/routes.test.mjs`.

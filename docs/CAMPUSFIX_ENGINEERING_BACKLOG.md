# CampusFix Engineering Backlog Prioritization Report

**Generated:** 2026-10-17T20:36:01.424Z  
**Basis:** Verified CampusFix Readiness Audit, Capacity Report, and Phase 4 Feature Evidence.  
**Guiding Constraint:** Security exposure, data loss, and login/session breakdowns are strictly P0. Cosmetic changes cannot outrank functional defects.

## 1. Summary of Ranked Backlog

| Rank | ID | Title | Tier | Score | Approval Type |
| :---: | :--- | :--- | :---: | :---: | :--- |
| 1 | `TASK-05` | Automate Staging-to-Production Migration Verification & Schema Rollback Plan | **P0** | 56.4 | ⚠️ Needs Human Decision |
| 2 | `TASK-01` | Production Custom SMTP Integration to Bypass Default Supabase OTP Rate Limits | **P0** | 54.6 | ⚠️ Needs Human Decision |
| 3 | `TASK-04` | Reverse-Proxy Twilio Webhook Signature Validation Behind Public Tunnel/CDN | **P0** | 52.3 | ✅ Automatic Safe |
| 4 | `TASK-03` | Production Twilio Voice CPS Smoothing & Queue Dispatcher Worker | **P0** | 51.2 | ✅ Automatic Safe |
| 5 | `TASK-02` | Supavisor Connection Pooling Configuration for 10,000-Session Concurrent Load | **P1** | 58.3 | ⚠️ Needs Human Decision |
| 6 | `TASK-06` | AI Stacking & Duplicate Incident Detection Threshold Calibration | **P2** | 33.3 | ✅ Automatic Safe |
| 7 | `TASK-07` | Real-time Notification WebSocket Resilience with Polling Fallback | **P2** | 28.7 | ✅ Automatic Safe |
| 8 | `TASK-08` | Dashboard Micro-Interactions, Status Badges & Dark Mode Polish | **P3** | 19.4 | ✅ Automatic Safe |

*Distribution:* **4 P0 (Blockers)** · **1 P1 (Critical)** · **2 P2 (Hardening)** · **1 P3 (Polish)**

---

## 2. Detailed Task Breakdown & Implementation Playbook

### 1. [P0] Automate Staging-to-Production Migration Verification & Schema Rollback Plan (`TASK-05`)

- **Category:** Database / DevOps
- **Priority Tier:** **P0** (Urgency: 67.8, Friction: 11.4, Net Score: **56.4**)
- **Decision Gate:** **Needs Human Decision** (Modifying production database schema or applying migrations requires administrator authorization.)
- **Repository / Test Evidence:**
  > docs/CAMPUSFIX_FEATURE_EVIDENCE.md: 3 migrations (202609100001, 202609180001, 202610180001) must be applied in exact order to enforce RLS.
- **Priority Reason:** Production database must maintain identical indexes, triggers, and RLS policies as verified in the PGlite test suite.
- **Dependencies & Regression Risk:** Dependencies Level: 3/10 · Regression Risk: 5/10 · Estimated Effort: ~6 hours
- **Smallest Safe Implementation Step:**
  Run supabase db diff and prepare down-migration scripts for all performance indexes.
- **Tests Required to Prove:**
  `Execute node --test tests/database.test.mjs on fresh schema; verify 18/18 database assertions pass.`

### 2. [P0] Production Custom SMTP Integration to Bypass Default Supabase OTP Rate Limits (`TASK-01`)

- **Category:** Auth / Infrastructure
- **Priority Tier:** **P0** (Urgency: 64.6, Friction: 10, Net Score: **54.6**)
- **Decision Gate:** **Needs Human Decision** (Requires paid third-party transactional email account and custom DNS MX/SPF verification.)
- **Repository / Test Evidence:**
  > docs/CAMPUSFIX_CAPACITY_REPORT.md Scenario B: Supabase default email limits cap at 30 OTPs/hour, causing 99.7% failure during a 10,000-user rush.
- **Priority Reason:** A login system that fails under enrollment or emergency rush prevents all campus roles from reporting or responding to incidents.
- **Dependencies & Regression Risk:** Dependencies Level: 4/10 · Regression Risk: 3/10 · Estimated Effort: ~6 hours
- **Smallest Safe Implementation Step:**
  Configure dedicated transactional SMTP provider (Resend/AWS SES) in Supabase dashboard and test with synthetic domain.
- **Tests Required to Prove:**
  `Run node --test tests/auth-security.test.mjs with custom SMTP credentials in staging; verify 100 consecutive OTP requests without 429.`

### 3. [P0] Reverse-Proxy Twilio Webhook Signature Validation Behind Public Tunnel/CDN (`TASK-04`)

- **Category:** Security / Webhooks
- **Priority Tier:** **P0** (Urgency: 59.5, Friction: 7.2, Net Score: **52.3**)
- **Decision Gate:** **Can Proceed Automatically** (Pure internal code hardening with unit test vector validation.)
- **Repository / Test Evidence:**
  > app/api/calls/status/route.ts & tests/calls.test.mjs: Webhook verifier requires exact reconstructed public HTTPS URL including all POST body parameters.
- **Priority Reason:** Prevents attackers from spoofing Twilio call completion or failure events to hide safety emergencies.
- **Dependencies & Regression Risk:** Dependencies Level: 2/10 · Regression Risk: 3/10 · Estimated Effort: ~4 hours
- **Smallest Safe Implementation Step:**
  Add header normalization middleware in proxy.ts to ensure request.url reflects external public HTTPS origin.
- **Tests Required to Prove:**
  `Execute node --test tests/calls.test.mjs; run signature verification with simulated proxy headers.`

### 4. [P0] Production Twilio Voice CPS Smoothing & Queue Dispatcher Worker (`TASK-03`)

- **Category:** Emergency Alerts / Twilio
- **Priority Tier:** **P0** (Urgency: 64.2, Friction: 13, Net Score: **51.2**)
- **Decision Gate:** **Can Proceed Automatically** (Applies existing database RPC locks without altering third-party provider billing.)
- **Repository / Test Evidence:**
  > docs/CAMPUSFIX_CAPACITY_REPORT.md Scenario C & tests/calls.test.mjs: Twilio standard account enforces 1 Call-Per-Second limit; 134 burst calls take ~2.2 minutes without queue smoothing.
- **Priority Reason:** Critical safety hazards (gas leak, electrical fire) require guaranteed prompt delivery to wardens and technicians.
- **Dependencies & Regression Risk:** Dependencies Level: 5/10 · Regression Risk: 4/10 · Estimated Effort: ~8 hours
- **Smallest Safe Implementation Step:**
  Implement an automated cron worker invoking /api/calls/dispatch every 15s with claim_call_jobs lock.
- **Tests Required to Prove:**
  `Run node --test tests/calls.test.mjs to verify queue progression, duplicate suppression, and 3-attempt limit.`

### 5. [P1] Supavisor Connection Pooling Configuration for 10,000-Session Concurrent Load (`TASK-02`)

- **Category:** Database / Scalability
- **Priority Tier:** **P1** (Urgency: 65.3, Friction: 7, Net Score: **58.3**)
- **Decision Gate:** **Needs Human Decision** (Requires updating Supabase database connection pooler settings in project console.)
- **Repository / Test Evidence:**
  > docs/CAMPUSFIX_CAPACITY_REPORT.md Scenario A: Direct connections exceed PostgreSQL max_connections (default 60-100). Supavisor transaction pooler supports 10,000+ sessions.
- **Priority Reason:** Prevents total database connection exhaustion when campus-wide incident occurs.
- **Dependencies & Regression Risk:** Dependencies Level: 3/10 · Regression Risk: 2/10 · Estimated Effort: ~4 hours
- **Smallest Safe Implementation Step:**
  Point backend service clients to Supavisor transaction pooler URL (port 6543) in staging environment.
- **Tests Required to Prove:**
  `Execute node tests/capacity-benchmark.mjs against pooled staging connection; verify zero connection drops.`

### 6. [P2] AI Stacking & Duplicate Incident Detection Threshold Calibration (`TASK-06`)

- **Category:** AI / Workflow
- **Priority Tier:** **P2** (Urgency: 40.9, Friction: 7.6, Net Score: **33.3**)
- **Decision Gate:** **Can Proceed Automatically** (Internal routing logic refinement covered by automated unit tests.)
- **Repository / Test Evidence:**
  > app/api/complaints/route.ts: Smart stacking matches on (hostel_id, category). If 2 students report distinct issues in same category, they may stack.
- **Priority Reason:** Refining stacking to include floor/room proximity avoids merging unrelated problems into a single ticket.
- **Dependencies & Regression Risk:** Dependencies Level: 2/10 · Regression Risk: 3/10 · Estimated Effort: ~5 hours
- **Smallest Safe Implementation Step:**
  Include sub-location comparison (floor matching) before incrementing stacked_count.
- **Tests Required to Prove:**
  `Run node --test tests/priority.test.mjs with synthetic complaints from same hostel but different rooms.`

### 7. [P2] Real-time Notification WebSocket Resilience with Polling Fallback (`TASK-07`)

- **Category:** Frontend / UX
- **Priority Tier:** **P2** (Urgency: 34.7, Friction: 6, Net Score: **28.7**)
- **Decision Gate:** **Can Proceed Automatically** (Client-side resilience improvement without backend or infrastructure changes.)
- **Repository / Test Evidence:**
  > components/AppShell.tsx: useApi periodically polls /api/notifications. Realtime channel adds instant alert toasts.
- **Priority Reason:** Ensures staff work queue and student notifications update immediately even on spotty campus Wi-Fi.
- **Dependencies & Regression Risk:** Dependencies Level: 2/10 · Regression Risk: 2/10 · Estimated Effort: ~4 hours
- **Smallest Safe Implementation Step:**
  Implement auto-reconnect with jitter in Realtime listener within AppShell.
- **Tests Required to Prove:**
  `Run tests/browser-smoke.mjs with intercepted network disconnect/reconnect.`

### 8. [P3] Dashboard Micro-Interactions, Status Badges & Dark Mode Polish (`TASK-08`)

- **Category:** Cosmetics / Polish
- **Priority Tier:** **P3** (Urgency: 22.8, Friction: 3.4, Net Score: **19.4**)
- **Decision Gate:** **Can Proceed Automatically** (Cosmetic presentation improvement that preserves all existing functional behavior.)
- **Repository / Test Evidence:**
  > test-results/*.png: All role screens render cleanly without overflow; minor CSS animation refinements possible.
- **Priority Reason:** Enhances modern feel and perceived responsiveness of the application.
- **Dependencies & Regression Risk:** Dependencies Level: 1/10 · Regression Risk: 1/10 · Estimated Effort: ~3 hours
- **Smallest Safe Implementation Step:**
  Refine CSS button transition timing and badge border radii in globals.css.
- **Tests Required to Prove:**
  `Run node tests/browser-smoke.mjs to verify zero horizontal overflow on 390px mobile.`

---

## 3. Governance Rules for Execution

1. **No Autonomous Infrastructure Changes:** Tasks marked **Needs Human Decision** (e.g., SMTP billing, database connection pooler switches, production schema migrations) require explicit human sign-off before applying.
2. **One Phase at a Time:** Complete implementation and verification of a task before proceeding to the next ranked item.
3. **Evidence-Driven Re-Ranking:** When new test runs or benchmark reports are generated, re-run `node scripts/prioritize-backlog.mjs` to automatically recompute priority tiers.
4. **Zero Training on Private Data:** Backlog prioritization operates strictly on architectural, functional, and performance evidence.

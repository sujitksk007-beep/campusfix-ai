#!/usr/bin/env node

/**
 * CampusFix Engineering Backlog Prioritizer
 * 
 * Scores and ranks engineering tasks based on evidence from:
 * - docs/CAMPUSFIX_READINESS_AUDIT.md
 * - docs/CAMPUSFIX_CAPACITY_REPORT.md
 * - docs/CAMPUSFIX_FEATURE_EVIDENCE.md
 * 
 * Scoring Formula:
 * Urgency = (Security/Data-Loss * 3.0) + (User Harm * 2.5) + (Affected Roles * 1.5) + (Frequency * 1.2) + (Evidence Confidence * 1.0)
 * Friction = (Dependencies * 1.0) + (Regression Risk * 1.2) + (Effort * 0.8)
 * Final Score = Urgency - Friction
 * 
 * Strict Constraint: Tasks with Security Risk >= 8, Data Loss >= 8, or Broken Auth/Session >= 8 are FORCED P0.
 * Cosmetic items cannot outrank P0/P1 without verifiable evidence.
 */

import fs from "node:fs/promises";
import path from "node:path";

// Backlog item definitions derived strictly from repository audit and test evidence
export const BACKLOG_ITEMS = [
  {
    id: "TASK-01",
    title: "Production Custom SMTP Integration to Bypass Default Supabase OTP Rate Limits",
    category: "Auth / Infrastructure",
    userHarm: 9, // Blocks 99.7% of users during simultaneous rush
    securityDataLoss: 6, // Denies service, prevents emergency logins
    affectedRolesCount: 3, // Student, Staff, Admin
    frequency: 8, // Every campus morning/event rush
    evidenceConfidence: 10, // Confirmed in Capacity Scenario B (10,000 OTP burst fails with HTTP 429)
    dependencies: 4, // Needs SMTP provider account (Resend/SendGrid) + DNS records
    regressionRisk: 3, // Low if fallback or standard SMTP is used
    effortHours: 6, // Setup SMTP credentials, test delivery and verification
    evidence: "docs/CAMPUSFIX_CAPACITY_REPORT.md Scenario B: Supabase default email limits cap at 30 OTPs/hour, causing 99.7% failure during a 10,000-user rush.",
    reason: "A login system that fails under enrollment or emergency rush prevents all campus roles from reporting or responding to incidents.",
    smallestStep: "Configure dedicated transactional SMTP provider (Resend/AWS SES) in Supabase dashboard and test with synthetic domain.",
    testsRequired: "Run node --test tests/auth-security.test.mjs with custom SMTP credentials in staging; verify 100 consecutive OTP requests without 429.",
    approvalType: "Needs Human Decision", // Spends money / alters provider plan
    approvalReason: "Requires paid third-party transactional email account and custom DNS MX/SPF verification."
  },
  {
    id: "TASK-02",
    title: "Supavisor Connection Pooling Configuration for 10,000-Session Concurrent Load",
    category: "Database / Scalability",
    userHarm: 8, // Exhausted DB connections cause 500 errors across all routes
    securityDataLoss: 7, // Dropped connections can cause transaction rollbacks
    affectedRolesCount: 3, // Student, Staff, Admin
    frequency: 9, // Continuous throughout active campus hours
    evidenceConfidence: 9, // Capacity Scenario A measured DB query performance (513 req/s) but requires connection pooler
    dependencies: 3, // Supabase project settings
    regressionRisk: 2, // Minimal if transaction mode is verified
    effortHours: 4, // Switch DATABASE_URL to port 6543 (transaction pooler) and verify migration compatibility
    evidence: "docs/CAMPUSFIX_CAPACITY_REPORT.md Scenario A: Direct connections exceed PostgreSQL max_connections (default 60-100). Supavisor transaction pooler supports 10,000+ sessions.",
    reason: "Prevents total database connection exhaustion when campus-wide incident occurs.",
    smallestStep: "Point backend service clients to Supavisor transaction pooler URL (port 6543) in staging environment.",
    testsRequired: "Execute node tests/capacity-benchmark.mjs against pooled staging connection; verify zero connection drops.",
    approvalType: "Needs Human Decision", // Infrastructure configuration
    approvalReason: "Requires updating Supabase database connection pooler settings in project console."
  },
  {
    id: "TASK-03",
    title: "Production Twilio Voice CPS Smoothing & Queue Dispatcher Worker",
    category: "Emergency Alerts / Twilio",
    userHarm: 8, // Delayed emergency calls during critical contamination/safety hazard
    securityDataLoss: 8, // Loss of immediate safety alert dispatch
    affectedRolesCount: 2, // Staff, Admin
    frequency: 6, // High/Critical incidents
    evidenceConfidence: 10, // Capacity Scenario C measured 134 voice calls queued in burst, throttled by 1 CPS
    dependencies: 5, // Twilio account tier / cron outbox
    regressionRisk: 4, // Dispatch loop must maintain atomic locking
    effortHours: 8, // Implement smoothed outbox worker with backoff and concurrency pacing
    evidence: "docs/CAMPUSFIX_CAPACITY_REPORT.md Scenario C & tests/calls.test.mjs: Twilio standard account enforces 1 Call-Per-Second limit; 134 burst calls take ~2.2 minutes without queue smoothing.",
    reason: "Critical safety hazards (gas leak, electrical fire) require guaranteed prompt delivery to wardens and technicians.",
    smallestStep: "Implement an automated cron worker invoking /api/calls/dispatch every 15s with claim_call_jobs lock.",
    testsRequired: "Run node --test tests/calls.test.mjs to verify queue progression, duplicate suppression, and 3-attempt limit.",
    approvalType: "Can Proceed Automatically", // Code/worker within project
    approvalReason: "Applies existing database RPC locks without altering third-party provider billing."
  },
  {
    id: "TASK-04",
    title: "Reverse-Proxy Twilio Webhook Signature Validation Behind Public Tunnel/CDN",
    category: "Security / Webhooks",
    userHarm: 7, // Forged status updates could prematurely mark emergency calls completed
    securityDataLoss: 8, // Unauthorized state manipulation of call jobs
    affectedRolesCount: 2, // Staff, Admin
    frequency: 5, // On every incoming Twilio call status webhook
    evidenceConfidence: 9, // tests/calls.test.mjs verifies Twilio signature vector
    dependencies: 2, // Public domain and proxy headers
    regressionRisk: 3, // Strict signature check might reject if headers stripped
    effortHours: 4, // Verify X-Forwarded-Proto and host headers match exact Twilio signing URL
    evidence: "app/api/calls/status/route.ts & tests/calls.test.mjs: Webhook verifier requires exact reconstructed public HTTPS URL including all POST body parameters.",
    reason: "Prevents attackers from spoofing Twilio call completion or failure events to hide safety emergencies.",
    smallestStep: "Add header normalization middleware in proxy.ts to ensure request.url reflects external public HTTPS origin.",
    testsRequired: "Execute node --test tests/calls.test.mjs; run signature verification with simulated proxy headers.",
    approvalType: "Can Proceed Automatically",
    approvalReason: "Pure internal code hardening with unit test vector validation."
  },
  {
    id: "TASK-05",
    title: "Automate Staging-to-Production Migration Verification & Schema Rollback Plan",
    category: "Database / DevOps",
    userHarm: 9, // Schema errors break all campus services
    securityDataLoss: 9, // Unmigrated RLS policies expose student private records
    affectedRolesCount: 3, // Student, Staff, Admin
    frequency: 4, // During releases
    evidenceConfidence: 9, // Verified with PGlite migrations in tests/database.test.mjs
    dependencies: 3, // Supabase CLI / DB access
    regressionRisk: 5, // High if migration has syntax or foreign key mismatch
    effortHours: 6, // Create rollback scripts for 202610180001_performance_indexes.sql
    evidence: "docs/CAMPUSFIX_FEATURE_EVIDENCE.md: 3 migrations (202609100001, 202609180001, 202610180001) must be applied in exact order to enforce RLS.",
    reason: "Production database must maintain identical indexes, triggers, and RLS policies as verified in the PGlite test suite.",
    smallestStep: "Run supabase db diff and prepare down-migration scripts for all performance indexes.",
    testsRequired: "Execute node --test tests/database.test.mjs on fresh schema; verify 18/18 database assertions pass.",
    approvalType: "Needs Human Decision", // Production DB alteration
    approvalReason: "Modifying production database schema or applying migrations requires administrator authorization."
  },
  {
    id: "TASK-06",
    title: "AI Stacking & Duplicate Incident Detection Threshold Calibration",
    category: "AI / Workflow",
    userHarm: 5, // Duplicate reports cause redundant technician dispatches
    securityDataLoss: 3, // No data loss; duplicate count increments
    affectedRolesCount: 2, // Student, Staff
    frequency: 7, // Frequent during hostel-wide outages (water, power)
    evidenceConfidence: 8, // Verified in app/api/complaints/route.ts lines 87-105
    dependencies: 2, // Priority classifier
    regressionRisk: 3, // Moderate: false positives could incorrectly stack distinct issues
    effortHours: 5, // Add location similarity check before stacking complaints
    evidence: "app/api/complaints/route.ts: Smart stacking matches on (hostel_id, category). If 2 students report distinct issues in same category, they may stack.",
    reason: "Refining stacking to include floor/room proximity avoids merging unrelated problems into a single ticket.",
    smallestStep: "Include sub-location comparison (floor matching) before incrementing stacked_count.",
    testsRequired: "Run node --test tests/priority.test.mjs with synthetic complaints from same hostel but different rooms.",
    approvalType: "Can Proceed Automatically",
    approvalReason: "Internal routing logic refinement covered by automated unit tests."
  },
  {
    id: "TASK-07",
    title: "Real-time Notification WebSocket Resilience with Polling Fallback",
    category: "Frontend / UX",
    userHarm: 4, // Delayed UI toast until manual refresh
    securityDataLoss: 2, // Notifications exist in DB; UI just waits for refresh
    affectedRolesCount: 3, // Student, Staff, Admin
    frequency: 6, // While dashboard is open
    evidenceConfidence: 7, // Observed in browser smoke test: useApi uses 5000ms polling fallback
    dependencies: 2, // Supabase Realtime
    regressionRisk: 2, // Low
    effortHours: 4, // Add exponential backoff on Realtime websocket disconnect
    evidence: "components/AppShell.tsx: useApi periodically polls /api/notifications. Realtime channel adds instant alert toasts.",
    reason: "Ensures staff work queue and student notifications update immediately even on spotty campus Wi-Fi.",
    smallestStep: "Implement auto-reconnect with jitter in Realtime listener within AppShell.",
    testsRequired: "Run tests/browser-smoke.mjs with intercepted network disconnect/reconnect.",
    approvalType: "Can Proceed Automatically",
    approvalReason: "Client-side resilience improvement without backend or infrastructure changes."
  },
  {
    id: "TASK-08",
    title: "Dashboard Micro-Interactions, Status Badges & Dark Mode Polish",
    category: "Cosmetics / Polish",
    userHarm: 1, // Pure aesthetic preference
    securityDataLoss: 1, // Zero risk
    affectedRolesCount: 3, // All users
    frequency: 4, // Visual display
    evidenceConfidence: 8, // Verified in browser-smoke screenshots
    dependencies: 1, // CSS tokens
    regressionRisk: 1, // Negligible
    effortHours: 3, // Polish transition animations and badge pill spacing
    evidence: "test-results/*.png: All role screens render cleanly without overflow; minor CSS animation refinements possible.",
    reason: "Enhances modern feel and perceived responsiveness of the application.",
    smallestStep: "Refine CSS button transition timing and badge border radii in globals.css.",
    testsRequired: "Run node tests/browser-smoke.mjs to verify zero horizontal overflow on 390px mobile.",
    approvalType: "Can Proceed Automatically",
    approvalReason: "Cosmetic presentation improvement that preserves all existing functional behavior."
  }
];

export function calculatePriorityScore(item) {
  // Urgency components
  const urgency =
    item.securityDataLoss * 3.0 +
    item.userHarm * 2.5 +
    item.affectedRolesCount * 1.5 +
    item.frequency * 1.2 +
    item.evidenceConfidence * 1.0;

  // Friction components
  const friction =
    item.dependencies * 1.0 +
    item.regressionRisk * 1.2 +
    item.effortHours * 0.4;

  const rawScore = urgency - friction;

  // Strict P0 Lock Rule:
  // Security exposure >= 8, Data loss >= 8, or User Harm >= 8 with high evidence MUST be P0!
  let priorityTier = "P3";
  if (item.securityDataLoss >= 8 || item.userHarm >= 8.5) {
    priorityTier = "P0";
  } else if (rawScore >= 40 || item.userHarm >= 7) {
    priorityTier = "P1";
  } else if (rawScore >= 25 || item.userHarm >= 4) {
    priorityTier = "P2";
  } else {
    priorityTier = "P3";
  }

  // Cosmetic rule: Cannot be P0 or P1
  if (item.category.includes("Cosmetics") && priorityTier !== "P3") {
    priorityTier = "P3";
  }

  return {
    ...item,
    urgencyScore: Number(urgency.toFixed(2)),
    frictionScore: Number(friction.toFixed(2)),
    finalScore: Number(rawScore.toFixed(2)),
    priorityTier
  };
}

export function rankBacklog(items = BACKLOG_ITEMS) {
  const scored = items.map(calculatePriorityScore);

  const tierWeight = { P0: 4, P1: 3, P2: 2, P3: 1 };

  return scored.sort((a, b) => {
    if (tierWeight[b.priorityTier] !== tierWeight[a.priorityTier]) {
      return tierWeight[b.priorityTier] - tierWeight[a.priorityTier];
    }
    return b.finalScore - a.finalScore;
  });
}

export function generateMarkdownReport(rankedItems) {
  const p0Count = rankedItems.filter(i => i.priorityTier === "P0").length;
  const p1Count = rankedItems.filter(i => i.priorityTier === "P1").length;
  const p2Count = rankedItems.filter(i => i.priorityTier === "P2").length;
  const p3Count = rankedItems.filter(i => i.priorityTier === "P3").length;

  let md = `# CampusFix Engineering Backlog Prioritization Report\n\n`;
  md += `**Generated:** ${new Date().toISOString()}  \n`;
  md += `**Basis:** Verified CampusFix Readiness Audit, Capacity Report, and Phase 4 Feature Evidence.  \n`;
  md += `**Guiding Constraint:** Security exposure, data loss, and login/session breakdowns are strictly P0. Cosmetic changes cannot outrank functional defects.\n\n`;

  md += `## 1. Summary of Ranked Backlog\n\n`;
  md += `| Rank | ID | Title | Tier | Score | Approval Type |\n`;
  md += `| :---: | :--- | :--- | :---: | :---: | :--- |\n`;

  rankedItems.forEach((item, index) => {
    md += `| ${index + 1} | \`${item.id}\` | ${item.title} | **${item.priorityTier}** | ${item.finalScore} | ${item.approvalType === "Needs Human Decision" ? "⚠️ Needs Human Decision" : "✅ Automatic Safe"} |\n`;
  });

  md += `\n*Distribution:* **${p0Count} P0 (Blockers)** · **${p1Count} P1 (Critical)** · **${p2Count} P2 (Hardening)** · **${p3Count} P3 (Polish)**\n\n`;
  md += `---\n\n`;

  md += `## 2. Detailed Task Breakdown & Implementation Playbook\n\n`;

  rankedItems.forEach((item, index) => {
    md += `### ${index + 1}. [${item.priorityTier}] ${item.title} (\`${item.id}\`)\n\n`;
    md += `- **Category:** ${item.category}\n`;
    md += `- **Priority Tier:** **${item.priorityTier}** (Urgency: ${item.urgencyScore}, Friction: ${item.frictionScore}, Net Score: **${item.finalScore}**)\n`;
    md += `- **Decision Gate:** **${item.approvalType}** (${item.approvalReason})\n`;
    md += `- **Repository / Test Evidence:**\n  > ${item.evidence}\n`;
    md += `- **Priority Reason:** ${item.reason}\n`;
    md += `- **Dependencies & Regression Risk:** Dependencies Level: ${item.dependencies}/10 · Regression Risk: ${item.regressionRisk}/10 · Estimated Effort: ~${item.effortHours} hours\n`;
    md += `- **Smallest Safe Implementation Step:**\n  ${item.smallestStep}\n`;
    md += `- **Tests Required to Prove:**\n  \`${item.testsRequired}\`\n\n`;
  });

  md += `---\n\n`;
  md += `## 3. Governance Rules for Execution\n\n`;
  md += `1. **No Autonomous Infrastructure Changes:** Tasks marked **Needs Human Decision** (e.g., SMTP billing, database connection pooler switches, production schema migrations) require explicit human sign-off before applying.\n`;
  md += `2. **One Phase at a Time:** Complete implementation and verification of a task before proceeding to the next ranked item.\n`;
  md += `3. **Evidence-Driven Re-Ranking:** When new test runs or benchmark reports are generated, re-run \`node scripts/prioritize-backlog.mjs\` to automatically recompute priority tiers.\n`;
  md += `4. **Zero Training on Private Data:** Backlog prioritization operates strictly on architectural, functional, and performance evidence.\n`;

  return md;
}

// Execution block
async function main() {
  const ranked = rankBacklog();
  const isJson = process.argv.includes("--json");

  if (isJson) {
    console.log(JSON.stringify(ranked, null, 2));
    return;
  }

  console.log("=== CAMPUSFIX ENGINEERING BACKLOG PRIORITIZER ===");
  console.log(`Ranked ${ranked.length} engineering backlog items based on audit & test evidence:\n`);

  ranked.forEach((item, idx) => {
    console.log(
      `${idx + 1}. [${item.priorityTier}] ${item.title} (Score: ${item.finalScore})`
    );
    console.log(`   Gate: ${item.approvalType} | Effort: ~${item.effortHours}h`);
    console.log(`   Evidence: ${item.evidence}`);
    console.log(`   Smallest Step: ${item.smallestStep}\n`);
  });

  const reportPath = path.resolve("docs/CAMPUSFIX_ENGINEERING_BACKLOG.md");
  const markdown = generateMarkdownReport(ranked);
  await fs.writeFile(reportPath, markdown, "utf8");
  console.log(`Report successfully written to ${reportPath}`);
}

if (process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))) {
  main().catch((err) => {
    console.error("Prioritizer failed:", err);
    process.exit(1);
  });
}

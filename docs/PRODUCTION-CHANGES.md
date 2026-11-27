# Actual changed-file inventory

Compared with the source-only safety snapshot taken before this overhaul. Environment secrets, dependencies, generated builds and test artifacts are excluded. No Git repository was available.

| File | Change | Purpose |
|---|---|---|
| `.env.example` | Modified | Error handling, loading or supporting configuration |
| `README.md` | Modified | Current deployment, recovery and evidence documentation |
| `app/account/layout.tsx` | Added | Provider authentication, verified identity and session lifecycle |
| `app/account/page.tsx` | Added | Provider authentication, verified identity and session lifecycle |
| `app/admin/layout.tsx` | Added | Error handling, loading or supporting configuration |
| `app/admin/page.tsx` | Modified | Bounded complaint lists, persistence or responsive workflow |
| `app/api/admin/staff/route.ts` | Modified | Error handling, loading or supporting configuration |
| `app/api/auth/login/route.ts` | Modified | Provider authentication, verified identity and session lifecycle |
| `app/api/auth/logout/route.ts` | Modified | Provider authentication, verified identity and session lifecycle |
| `app/api/auth/session/route.ts` | Modified | Provider authentication, verified identity and session lifecycle |
| `app/api/auth/verify/route.ts` | Modified | Provider authentication, verified identity and session lifecycle |
| `app/api/complaints/[id]/route.ts` | Modified | Bounded complaint lists, persistence or responsive workflow |
| `app/api/complaints/route.ts` | Modified | Bounded complaint lists, persistence or responsive workflow |
| `app/api/complaints/stats/route.ts` | Added | Bounded complaint lists, persistence or responsive workflow |
| `app/api/hostels/route.ts` | Modified | Error handling, loading or supporting configuration |
| `app/api/jobs/dispatch/route.ts` | Modified | Tracked private uploads and cleanup |
| `app/api/notifications/route.ts` | Modified | Error handling, loading or supporting configuration |
| `app/api/uploads/route.ts` | Modified | Tracked private uploads and cleanup |
| `app/auth/callback/route.ts` | Modified | Provider authentication, verified identity and session lifecycle |
| `app/auth/complete/page.tsx` | Added | Provider authentication, verified identity and session lifecycle |
| `app/error.tsx` | Added | Error handling, loading or supporting configuration |
| `app/globals.css` | Modified | Error handling, loading or supporting configuration |
| `app/login/page.tsx` | Modified | Provider authentication, verified identity and session lifecycle |
| `app/notifications/layout.tsx` | Added | Error handling, loading or supporting configuration |
| `app/page.tsx` | Modified | Error handling, loading or supporting configuration |
| `app/signup/page.tsx` | Added | Provider authentication, verified identity and session lifecycle |
| `app/staff/layout.tsx` | Added | Error handling, loading or supporting configuration |
| `app/staff/page.tsx` | Modified | Bounded complaint lists, persistence or responsive workflow |
| `app/student/complaints/[id]/loading.tsx` | Added | Bounded complaint lists, persistence or responsive workflow |
| `app/student/layout.tsx` | Added | Bounded complaint lists, persistence or responsive workflow |
| `app/student/loading.tsx` | Added | Bounded complaint lists, persistence or responsive workflow |
| `app/student/new-complaint/page.tsx` | Modified | Bounded complaint lists, persistence or responsive workflow |
| `app/student/page.tsx` | Modified | Bounded complaint lists, persistence or responsive workflow |
| `components/ApiProvider.tsx` | Added | Deduplicated session-scoped reads and cache invalidation |
| `components/AppShell.tsx` | Modified | Deduplicated session-scoped reads and cache invalidation |
| `components/AuthFrame.tsx` | Added | Error handling, loading or supporting configuration |
| `components/AuthLoading.tsx` | Added | Error handling, loading or supporting configuration |
| `components/ClerkSession.tsx` | Added | Provider authentication, verified identity and session lifecycle |
| `components/ComplaintPagination.tsx` | Added | Bounded complaint lists, persistence or responsive workflow |
| `components/LegacyLogin.tsx` | Added | Provider authentication, verified identity and session lifecycle |
| `components/LegacyLoginEntry.tsx` | Added | Provider authentication, verified identity and session lifecycle |
| `components/PageSkeleton.tsx` | Added | Error handling, loading or supporting configuration |
| `components/SignOutContext.tsx` | Added | Provider authentication, verified identity and session lifecycle |
| `components/WorkspaceLayout.tsx` | Added | Provider authentication, verified identity and session lifecycle |
| `components/api.ts` | Modified | Deduplicated session-scoped reads and cache invalidation |
| `docs/PRODUCTION-ENGINEERING-REPORT.md` | Added | Current deployment, recovery and evidence documentation |
| `docs/PRODUCTION-ROLLOUT.md` | Added | Current deployment, recovery and evidence documentation |
| `docs/SETUP-HINDI.md` | Modified | Current deployment, recovery and evidence documentation |
| `eslint.config.mjs` | Modified | Exclude generated test artifacts from lint |
| `lib/attachments.ts` | Added | Tracked private uploads and cleanup |
| `lib/auth-provider.ts` | Added | Provider authentication, verified identity and session lifecycle |
| `lib/auth.ts` | Modified | Provider authentication, verified identity and session lifecycle |
| `lib/clerk-auth.ts` | Added | Provider authentication, verified identity and session lifecycle |
| `lib/client-cache.ts` | Added | Deduplicated session-scoped reads and cache invalidation |
| `lib/complaint-list.ts` | Added | Bounded complaint lists, persistence or responsive workflow |
| `lib/http.ts` | Modified | Error handling, loading or supporting configuration |
| `lib/supabase-server.ts` | Modified | Error handling, loading or supporting configuration |
| `lib/validation.ts` | Modified | Error handling, loading or supporting configuration |
| `package.json` | Modified | Reproducible verification commands |
| `proxy.ts` | Modified | Provider authentication, verified identity and session lifecycle |
| `supabase/README.md` | Modified | Current deployment, recovery and evidence documentation |
| `supabase/migrations/202610210001_pagination_audit_storage.sql` | Added | Incremental persistence, indexed pagination and Clerk/RLS identity support |
| `supabase/migrations/202610210002_clerk_identity.sql` | Added | Incremental persistence, indexed pagination and Clerk/RLS identity support |
| `tests/auth-loading-browser.mjs` | Added | Regression, browser or measured performance verification |
| `tests/auth-security.test.mjs` | Modified | Regression, browser or measured performance verification |
| `tests/backend-preflight.mjs` | Added | Regression, browser or measured performance verification |
| `tests/browser-smoke.mjs` | Modified | Regression, browser or measured performance verification |
| `tests/capacity-benchmark.mjs` | Modified | Regression, browser or measured performance verification |
| `tests/clerk-and-cache.test.mjs` | Added | Regression, browser or measured performance verification |
| `tests/database-fixture.mjs` | Added | Regression, browser or measured performance verification |
| `tests/feature-flows.test.mjs` | Modified | Regression, browser or measured performance verification |
| `tests/migrations.test.mjs` | Modified | Regression, browser or measured performance verification |
| `tests/performance-browser.mjs` | Added | Regression, browser or measured performance verification |
| `tests/persistence.test.mjs` | Added | Regression, browser or measured performance verification |
| `tests/routes.test.mjs` | Modified | Regression, browser or measured performance verification |
| `tests/security-browser.mjs` | Modified | Regression, browser or measured performance verification |
| `tests/security-regressions.test.mjs` | Modified | Regression, browser or measured performance verification |
| `tests/storage.test.mjs` | Added | Regression, browser or measured performance verification |
| `tests/ui-entry.tsx` | Added | Regression, browser or measured performance verification |
| `tests/ui-harness-loader.mjs` | Added | Regression, browser or measured performance verification |
| `tests/ui-harness.mjs` | Added | Regression, browser or measured performance verification |
| `tests/ui-navigation.mjs` | Added | Regression, browser or measured performance verification |

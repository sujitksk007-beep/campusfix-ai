# CampusFix zero-cost delivery — 23 October 2026

Recovery follow-up: see [the current progress and authentication audit](../CAMPUS_FIX_PROGRESS.md). A later source audit repaired staff onboarding/alias synchronization, stale activation authorization, refreshed-session revocation and the staff dashboard's 320px layout. The historical measurements below remain scoped to their recorded run; the recovery report contains the new verification results.

This is a repository implementation and local verification report, not confirmation of a live production deployment. No provider account, payment method, subscription, production database or existing student record was changed. The college has confirmed that no institution-managed server is available.

## 1. Architecture and reuse

The existing application is Next.js 16.3.4 / React 19 with App Router handlers, Supabase PostgreSQL and private Storage. It had a staged Clerk authentication cutover, Supabase legacy authentication, separate role dashboards, CSV admission imports, staff invitations, pagination, RLS, complaint timelines and in-app notifications. Twilio voice/WhatsApp delivery conflicted with this request. Existing uploads checked magic bytes but had no hard budget, compression or verified-resolution deletion. Hostel creation existed; visible archive/restore controls were missing. Mobile navigation was hidden and the header overflowed at 320px.

The implementation reuses those workflows. New migrations are additive. The selected deployment is **Netlify Free for Next.js + the existing Supabase Free backend**. Do not migrate existing data into a new provider. No ML inference service, SMTP, SMS, voice provider, purchased domain, billing API or paid scheduler is selected. Existing explicit Clerk settings are preserved until an operator performs a controlled identity cutover; the default for unconfigured/new installations is Supabase.

## 2. Cost and official limits

Checked 2026-10-23. Provider terms can change; check the account dashboards during setup. Never accept a payment-method prompt, upgrade, trial, credit purchase or auto-recharge option.

| Service | Purpose | Free limit | Payment method required? | Possible charge in selected configuration? | Selected? |
|---|---|---|---|---|---|
| Supabase Free | PostgreSQL, Auth, private photos | 500 MB database, 1 GB files, 50,000 MAU, 5 GB egress + 5 GB cached egress, 500,000 Edge invocations; API requests unmetered but compute limited | No for Free; verify existing organization plan | No paid plan or add-on selected; excess usage can restrict service | Yes, ₹0/month |
| Netlify current Free | Next.js server, static assets, HTTPS, netlify.app address | Recurring 300-unit monthly allowance, hard stop; 15 units/production deploy, 20/GB bandwidth, 2/10,000 requests, 10/GB-hour compute | No | Free cannot buy overage units or auto-recharge; projects pause | Yes, ₹0/month |
| Netlify scheduled function | Hourly cleanup retry | Shares the same hard allowance | No | Cannot exceed Free allowance | Yes, ₹0/month |
| Browser Canvas + local Sharp | Compression / content sanitization | Device memory and hosting compute allowance | No | No separate service | Yes, ₹0/month |
| Rule-based triage | Classification, grouping, score explanation | Hosting/database capacity | No | No paid inference | Yes, ₹0/month |
| Cloudflare Pages / Workers / D1 Free | Evaluated alternative | Pages 500 builds/month; Workers 100,000 requests/day and 10ms CPU; D1 5M rows read/day, 100K written/day, 5 GB storage | Workers workshop documents no card | Free limits stop/restrict usage | No: existing Node backend and Sharp need adaptation; no reason to replace PostgreSQL |
| Clerk / Twilio / commercial AI / SMTP | Previous or rejected integrations | Not relied upon for the zero-cost deployment | Irrelevant to selected stack | Can incur charges outside this configuration | No; delivery is blocked in code |
| College server | Self-hosting | None available | — | — | No |

Netlify's monthly units are its normal, renewing Free-plan usage allowance, **not promotional credits or a trial**. Running out pauses all projects on that team until reset. Do not enable its AI Gateway, agent runners, database or other optional products. Supabase may pause an inactive project after one week; Free has two active projects and no automatic-backup promise. Its default email delivery is currently limited to two messages/hour and restricted recipients, so onboarding does not use it.

Official references: [Supabase pricing](https://supabase.com/pricing), [Free quota behavior](https://supabase.com/docs/guides/platform/billing-faq), [Supabase no-card statement](https://supabase.com/blog/observability-for-every-supabase-project-with-grafana-cloud), [SMTP restrictions](https://supabase.com/docs/guides/auth/auth-smtp), [Netlify Free no-card policy](https://www.netlify.com/blog/introducing-netlify-free-plan/), [Netlify current quotas](https://docs.netlify.com/manage/accounts-and-billing/billing/billing-for-credit-based-plans/credit-based-pricing-plans/), [pause behavior](https://docs.netlify.com/manage/accounts-and-billing/billing/billing-for-credit-based-plans/billing-faq-for-credit-based-plans/), [Next.js support](https://docs.netlify.com/build/frameworks/framework-setup-guides/nextjs/overview/), [scheduled functions](https://docs.netlify.com/build/functions/scheduled-functions/), [Cloudflare Workers](https://developers.cloudflare.com/workers/platform/limits/), [D1](https://developers.cloudflare.com/d1/platform/pricing/), [Pages](https://developers.cloudflare.com/pages/platform/limits/), [no-card Workers setup](https://developers.cloudflare.com/labs/workers).

## 3. Implemented workflows

- Unified college password login; role comes from the stored profile. Approved roster import is reused. Administrators issue 256-bit credentials, stored as SHA-256 hashes, expiring after 48 hours and atomically consumed once. Staff require active administrator-created invitations. Recovery uses a new credential after college identity verification. Server-side and database session cutoffs invalidate older access tokens.
- Synthetic `@login.campusfix.invalid` identifiers are internal usernames. Supabase's confirmation flag enables password authentication for these non-deliverable aliases; it **does not verify a student's real email address**. Real contact emails in the roster are not claimed verified.
- No public admin registration. Operator bootstrap is locked after the first administrator exists. Existing Clerk-linked/enrollment identities are not silently duplicated or overwritten.
- English/Hindi/Hinglish deterministic triage, added electrical-spark and major-leak/sewage cases, human-review explanations and emergency guidance. Fan failure alone is not treated as a nighttime lighting outage.
- Conservative same-asset grouping within one institution/project, hostel, block, floor and room. Different assets, mixed/unknown assets, inactive issues and reports older than seven days are not automatically matched. Admins can merge/separate active groups, assign/approve the group, and staff can start/complete shared work. Individual complaint records and verification remain separate. Group counts are database-computed; report details are paginated.
- Camera/gallery inputs, preview/removal, 1280px browser compression, target approximately 100–200 KB, hard 512 KB upload limit, server decoding and metadata-stripping WebP re-encoding. One photo per complaint. Text-only submission is available when photos are blocked.
- Atomic upload reservations, 700 MB default budget (maximum configurable 750 MB), default 70% warning / 90% critical thresholds. Existing storage must be reconciled before uploads are enabled. This is an application safety budget, not a provider billing control.
- Only **verified** closures schedule evidence deletion; staff marking resolved does not. Default grace is zero, configurable up to seven days. Leased batches, retries, provider-confirmed deletion, reference clearing and deletion history are implemented. Workflow operations and the hourly Netlify function retry jobs; admin can also run cleanup. Abandoned uploads expire after 24 hours. If all execution is paused, cleanup resumes when service resumes; an offline site cannot delete objects on schedule.
- Hostel edit/archive/restore, archive checks for assigned active residents and unresolved reports, room/block/floor records, room availability and resident hostel reassignment. History is preserved. Permanent deletion is deliberately not exposed. Rooms are maintained administratively; the complaint form still allows descriptive room/area entry for common areas rather than requiring a rigid room inventory match.
- Storage dashboard, responsive navigation, protected role detail pages, PWA manifest/icons, offline fallback and user-controlled update activation. The service worker caches only public offline/icon assets; it never caches APIs, private images or authenticated HTML. A real Android/iOS install and hardware camera test remain necessary.
- Encrypted operator-initiated application exports and a health endpoint. Existing server error logging includes request IDs. No paid monitoring product is connected.

## 4. AI and priority explanation

**No ML model is loaded.** [Transformers.js](https://huggingface.co/docs/transformers.js/index) supports browser inference, but a multilingual embedding model requires model downloads, memory and device benchmarking not established for these phones and free resources. The implemented fallback is explicitly deterministic smart triage. It does not claim semantic understanding or image diagnosis.

Priority categories come from safety/service rules. Review scores add bounded age, report-count and affected-person contributions to severity; weights are in `lib/priority-score.ts`. The grouped UI shows severity, age and report-count explanations. A low-severity complaint cannot become critical through volume alone. Affected-person counts are not inferred from photos. Unknown language and ambiguous reports need human review. Text is not sent to any AI provider.

## 5. Storage and privacy

PostgreSQL stores profiles, complaints, hashes, metadata and object references. Supabase's private `complaint-evidence` bucket stores image bytes; SQL contains no base64 image payloads. Existing authorized detail routes issue five-minute signed URLs after RLS and application access checks. Students cannot read other reporters' records or photos. Staff access is restricted by department/hostel, with grouped mutations also checking assignment.

Storage reservations serialize on the policy row, include pending uploads, and reject concurrent uploads before the budget can be exceeded. Reconciliation uses actual `storage.objects` size metadata and refuses unknown owners/missing sizes; it never deletes unexplained evidence. New uploads are sanitized with Sharp even if a caller bypasses browser compression. No paid image-transformation API is used. Deleting an SQL reference alone is never counted as reclaimed storage.

One Supabase project is one institution. Do not mix unrelated colleges in this deployment: there is no multi-tenant institution-management interface. Use separately configured Free projects within provider limits if operating another college.

## 6. Security review and remaining operational risks

New sensitive tables have RLS with no browser grants; credential, quota, cleanup and administration RPCs are service-role-only. Cookie-authenticated mutations check Origin. IDs, sizes and text inputs are validated. Tokens are cryptographically random; failed claims do not consume a valid token. Per-identifier authentication attempts are limited to 10 per 15 minutes, with a global cap of 300 per 15 minutes independent of spoofable forwarding headers. This deliberately rejects excess login traffic, and attackers can temporarily exhaust that global allowance; it is a safety limit, not DDoS protection. Configure free host firewall controls if needed.

Supabase handles password hashing/session refresh. Recovery advances both API and RLS session cutoffs; new sessions wait past the one-second JWT timestamp boundary. Failed provisioning can be retried with a reissued credential by finding the existing internal auth alias. Supabase sessions use the project's existing SSR cookie integration; passwords are never persisted in local storage. Secrets remain server-only. No live penetration test or hosted Auth/Storage acceptance test was performed.

The operator backup command encrypts application rows using scrypt + AES-256-GCM. It is not a full transactional database backup: Auth password hashes, objects and a tested full restore are not included. For disaster recovery, make an encrypted local `pg_dump` export of the actual project and preserve required active media through an approved institutional policy. There is no invented free automatic backup guarantee. Store the passphrase separately and keep encrypted exports off the same device when an existing approved location is available.

## 7. Executed verification

- 124 automated tests passed, including the full additive migration chain, existing RLS tests, credential replay/privilege boundaries, quota rejection, same/different issue grouping, verified-only cleanup/retry and archive safeguards. Archived Twilio adapter behavior is tested under an explicit test-only policy override; separate tests verify production never sends even when configured.
- Production build succeeded. Type checking succeeded. Lint has zero errors and 35 existing/style warnings.
- Browser fixture tests passed on 320, 390, 430 and 1280px: storage, activation, rooms, grouping and hostel screens, plus complaint form/photo compression/submission. These private screens use isolated fixtures, not fake backend implementation or live test users.
- Synthetic 2400×1800 flat-color JPEG: 25,693 input bytes → 2,738 browser-upload bytes; measured compression 140 ms in the final recorded run. This unusually compressible test image does not establish real-camera image quality or normal photo size. Physical capture and hosted upload/deletion are not claimed tested.
- Actual local production server: home and login passed at 320, 390 and 1280px without horizontal overflow. Four protected APIs returned 401 without a session; a foreign-Origin login request returned 403. Standalone manifest, offline navigation fallback and a cache restricted to the offline page/icon passed. Local home DOMContentLoaded measured 926–1,518 ms, login 31–55 ms; decoded JavaScript resource sizes were about 466 KB and 666 KB respectively. These are local browser observations, not mobile-network performance guarantees.
- Local PGlite workload started with 10,000 profiles and 5,000 complaints, then performed 1,000 additional provisioning/write samples. Indexed 20-item page: median 1.93 ms / p95 2.39 ms, about 24 KB payload. Deliberately unpaginated comparator: median 284 ms / p95 308 ms, about 6.06 MB. Complaint writes: p95 4.06 ms; scoped student reads: p95 1.56 ms. These are sequential local SQL measurements on this computer, not Supabase network performance or 10,000 concurrent users. The existing paginated strategy is retained; these numbers are not a claim that this turn alone caused that speedup.

Evidence: `test-results/zero-cost-tests.log`, `zero-cost-lint.log`, `zero-cost-build.log`, `zero-cost-browser.json`, `zero-cost-public.json`, `zero-cost-public.log`, `zero-cost-capacity.log`, and `overhaul/capacity-after.json`.

## 8. Conservative capacity scenarios

Planning assumptions, not hosted measurements: 30–80 MB for 10,000 real profiles/auth records and indexes must be validated after onboarding; 6–20 KB per complaint including indexes/history/notifications; 200 KB per photo; 2 MB of host delivery per active session. Model inference demand is zero; rules run on small bounded strings.

| Scenario | Estimate / bottleneck | Zero-cost behavior |
|---|---|---|
| A: 10,000 registered, 100 daily active, 10 reports/day | 300 reports/month: roughly 2–6 MB database growth; 60 MB new photos/month. Seven-day resolution averages ~14 MB active media. Illustrative host budget: 6 GB bandwidth=120 units, 60K requests=12, 1.4 GB-hours=14, four deploys=60 → 206/300 units. Auth MAU below 50K. | Plausible controlled pilot; validate actual traffic and database overhead. |
| B: 2,000 students arrive in one hour | ~4 GB cold-session delivery alone=80 host units, plus requests/compute. New login cap is 300/15 min; existing sessions reduce login load. | Excess logins receive 429; account-level host cap can pause the whole site. Use direct campus channels during outages. |
| C: 500 reports in a burst | ~100 MB media, ~3–10 MB rows/history; network, DB connections and server compute untested concurrently. | Per-user submission/upload limits, atomic reservation and text-only option. No simultaneous-capacity guarantee. |
| D: 5,000 retained images | At 200 KB each, ~1 GB, above the 700 MB app budget. About 3,500 average photos fit, or only ~1,367 at the hard per-file maximum. | Stop new photos; preserve unresolved evidence; clean only verified/expired temporary objects. |
| E: provider limits approached | Supabase database/egress and Netlify allowance are separate from the media budget. A 700 MB image budget does not protect 5 GB egress from repeated viewing. | Warning dashboards and provider usage screens; provider restriction/pause; no upgrade. Text-only works while backend capacity remains, but cannot work during a full provider outage/read-only limit. |

## 9. Manual setup and acceptance

Follow `ZERO-COST-SETUP.md`. Only account access, secret entry, existing-identity cutover decisions, migration application and deployment acceptance remain outside local execution. No account or payment action is performed by this implementation. The Netlify adapter and scheduled function must be verified in the real Free account before campus rollout.

## 10. Final cost audit

Selected recurring subscriptions total **₹0 / $0** when both accounts stay on the specified Free plans. No payment credentials or billing activation is required by the implementation. Provider dashboard state has not been independently inspected. This is a bounded free application with possible suspension, not unlimited hosting, guaranteed uptime, a guaranteed simultaneous 10,000-user system, or an emergency response service.

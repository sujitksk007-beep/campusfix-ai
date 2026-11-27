# CampusFix AI — Complete Major Project Blueprint

## 1. Final project title
**CampusFix AI — Intelligent Campus Issue Reporting & Resolution Platform**

## 2. Problem statement
Campus maintenance complaints are often reported through informal channels such as phone calls, messages, emails, or paper registers. This makes it difficult to track ownership, urgency, duplicate reports, response times, and recurring problem locations. CampusFix AI centralizes issue reporting and uses AI-assisted classification and routing to help departments respond efficiently.

## 3. User roles
### Student
- Sign up / sign in
- Report complaint with title, description, category/location and image
- Receive complaint ID
- Track status and timeline
- View staff resolution evidence
- Confirm resolution or reopen issue
- View complaint history and notifications

### Staff
- Sign in to assigned department
- View prioritized complaint queue
- Accept / assign complaint
- Change status: Pending → Assigned → In Progress → Resolved
- Add work notes
- Upload resolution image
- See duplicate/related complaints
- View personal/department workload

### Admin
- View all complaints
- Manage departments and users
- Assign/reassign complaints
- Monitor critical and overdue issues
- View analytics by location/category/department
- View average resolution time and resolution rate
- See AI-generated operational insights
- Export reports

## 4. Core workflow
1. Student submits issue.
2. Backend validates input and stores image.
3. AI service returns category, priority, summary, and suggested department.
4. Duplicate engine compares the issue with active complaints.
5. Complaint is created and routed.
6. Department/staff receives notification.
7. Staff acknowledges and updates work status.
8. Staff uploads resolution notes/evidence.
9. Student verifies resolution.
10. Admin analytics update automatically.

## 5. Pages/screens
### Public
- `/` Landing page
- `/login` Login / demo role selector
- `/signup` Student registration (production phase)

### Student
- `/student` Dashboard
- `/student/new-complaint` Complaint form + AI preview
- `/student/complaints` All complaints
- `/student/complaints/[id]` Detail + timeline
- `/student/notifications` Notifications
- `/student/profile` Profile

### Staff
- `/staff` Assigned work queue
- `/staff/complaints/[id]` Task detail
- `/staff/history` Completed work
- `/staff/profile` Profile

### Admin
- `/admin` Operations dashboard
- `/admin/complaints` All complaint management
- `/admin/departments` Departments
- `/admin/users` User/role management
- `/admin/analytics` Advanced analytics
- `/admin/incidents` AI duplicate clusters / major incidents
- `/admin/settings` System settings

## 6. Database tables
- `profiles`
- `departments`
- `complaints`
- `complaint_updates`
- `duplicate_links`
- `notifications`
- Later: `incident_clusters`, `feedback`, `audit_logs`

See `supabase/schema.sql` for starter SQL.

## 7. Complaint fields
- UUID internal ID
- Public complaint ID, e.g. `CF-2026-1047`
- Reporter ID
- Title
- Description
- Category
- Location name
- Optional latitude / longitude
- Image URL
- AI priority
- Status
- Assigned department
- Assigned staff
- AI summary
- AI confidence
- Created / updated / resolved / verified timestamps

## 8. AI modules
### A. Classification
Input: complaint description + location
Output: category

### B. Priority estimation
Output: Low / Medium / High / Critical
Use impact, safety keywords, affected area and recurrence as signals.

### C. Department routing
Maps complaint to IT, Civil, Electrical, Housekeeping, Security, or Administration.

### D. Summarization
Creates a concise staff-facing issue summary.

### E. Duplicate detection
Production approach:
- Generate text embeddings for new and active complaints.
- Filter candidates by campus/location/category/time window.
- Compute similarity.
- If similarity exceeds threshold, link related complaints.
- Admin can merge reports into one incident without deleting original student reports.

### F. Operations insight
Aggregate complaint data and generate short admin observations such as recurring locations, sudden spikes or SLA risks.

## 9. AI safety and reliability rules
- AI suggests; workflow data remains authoritative.
- Critical safety complaints can be escalated using deterministic keyword/rule checks in addition to AI.
- Never auto-delete duplicate complaints.
- Keep student-visible statuses based on database workflow, not AI text.
- Log AI outputs used for routing decisions.
- API key remains server-side.

## 10. Production architecture
```text
Browser
  ├─ Student Portal
  ├─ Staff Portal
  └─ Admin Portal
        |
        v
Next.js Application
  ├─ UI / Server Components
  ├─ Route Handlers / API layer
  ├─ Auth guards
  └─ Validation
        |
        +--------------------+
        |                    |
        v                    v
Supabase                 AI Service
  ├─ PostgreSQL            ├─ classify
  ├─ Auth                  ├─ prioritize
  ├─ Storage               ├─ summarize
  └─ Realtime              └─ duplicate similarity
        |
        v
Analytics + Notifications
```

## 11. Role security
### Student
- Can create own complaints.
- Can read own complaints and notifications.
- Cannot set staff/admin fields.

### Staff
- Can read complaints assigned to their department.
- Can update workflow/status fields they are authorized to change.
- Cannot promote users or change admin settings.

### Admin
- Can manage all complaints, departments, users and analytics.

Use Supabase Row Level Security rather than hiding buttons only in the frontend.

## 12. Image upload design
- Student selects image.
- Frontend validates type/size.
- Upload to Supabase Storage bucket.
- Save returned storage path in complaint record.
- Use signed/private access if images may contain personal or sensitive campus information.

## 13. Analytics KPIs
- Total open complaints
- Critical complaints
- Complaints created today/week/month
- Resolution rate
- Average resolution time
- SLA breach count
- Top complaint categories
- Top problematic locations
- Department backlog
- Staff workload
- Duplicate cluster count
- Reopened complaints

## 14. Major incident logic
Example: 17 students report Hostel 5 Wi-Fi outage.

Instead of deleting 16 reports:
- Keep all student reports.
- Link them to one incident cluster.
- Assign one operational incident to IT.
- Send status updates to every linked reporter.
- Analytics count both affected users and the single incident correctly.

## 15. Build order
### Phase 1 — Scaffold (included now)
- Landing page
- Demo role selector
- Student dashboard
- Student issue form
- AI-ready classification endpoint
- Staff queue
- Admin dashboard
- Database schema

### Phase 2 — Real backend
- Supabase project
- Auth
- Profiles and roles
- Real CRUD
- Row Level Security

### Phase 3 — Workflow
- Staff assignment
- Status history
- Resolution evidence
- Student verification/reopen
- Notifications

### Phase 4 — AI
- Live AI classification
- Priority rules
- AI summary
- Embeddings + duplicate detection
- Major incident clustering

### Phase 5 — Analytics
- Real aggregate queries
- Charts
- Filters
- SLA metrics
- Location/category trends

### Phase 6 — Final product
- Mobile polish
- Error/loading/empty states
- Automated tests
- Security review
- Deployment
- Demo data seeding

### Phase 7 — College submission package
- Abstract
- Problem statement
- Objectives
- Literature survey
- SRS
- ER diagram
- DFD
- Architecture diagram
- Methodology
- Testing table
- Result screenshots
- Future scope
- PPT
- Viva questions and answers

## 16. Suggested viva explanation
**Why AI?**
AI is used where unstructured complaint text needs interpretation: category prediction, urgency suggestion, summarization and semantic similarity. Deterministic database workflow is used for identity, permissions, status and auditability.

**Why backend AI calls?**
Secrets must not be shipped to browser JavaScript. The server validates the request, calls the AI provider, normalizes the output and controls fallbacks.

**Why duplicate detection?**
Many users can report the same physical incident. Semantic matching groups related reports so operations teams do not perform duplicate work while each student still retains an individual report and notification trail.

**Why role-based access?**
Students, maintenance workers and administrators require different data access and mutation permissions. Production enforcement must happen in the database/API layer, not only through UI visibility.

## 17. Definition of “final working project”
The project is not considered finished until:
- Authentication works for all three roles.
- A student can create a real persistent complaint.
- Image is stored successfully.
- Staff can receive and resolve the complaint.
- Student can view the status change.
- Admin analytics use real database data.
- Unauthorized access is blocked.
- AI failure has a safe fallback.
- Duplicate detection is tested.
- The site is deployed to a public URL.
- A fresh demo account can complete the full flow without manual database edits.

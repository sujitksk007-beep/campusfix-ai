-- Idempotent backfill from legacy public.* tables into app.* for CampusFix 2.0.
-- Preserves all public.* tables and auth.users identities without modification.
-- Migrated accounts receive a non-loginable password_hash sentinel and password_reset_required = true
-- so they set an Argon2id password via email OTP / recovery link / admin reset.
BEGIN;

INSERT INTO app.hostels(id, name, description, active, floor_numbering, created_at)
SELECT id, name, description, active, coalesce(floor_numbering, 'ground'), coalesce(created_at, now())
FROM public.hostels
ON CONFLICT (id) DO NOTHING;

INSERT INTO app.hostel_floors(id, hostel_id, ordinal, label)
SELECT id, hostel_id, ordinal, label
FROM public.hostel_floors
ON CONFLICT (id) DO NOTHING;

INSERT INTO app.hostel_rooms(id, hostel_id, floor_id, block, floor, room, active, location_review_required)
SELECT id, hostel_id, floor_id, block, floor, room, active, coalesce(location_review_required, true)
FROM public.hostel_rooms
ON CONFLICT (id) DO NOTHING;

INSERT INTO app.profiles(
  id, username, full_name, password_hash, role, account_status, identity_status,
  roll_number, department, phone, call_enabled, hostel_id, session_version,
  password_reset_required, created_at, updated_at
)
SELECT
  id,
  lower(email),
  left(coalesce(nullif(trim(full_name), ''), split_part(email, '@', 1)), 120),
  '!migrated-reset-required',
  role,
  CASE WHEN active THEN 'ACTIVE' ELSE 'DISABLED' END,
  'VERIFIED',
  roll_number,
  CASE WHEN role = 'staff' THEN coalesce(nullif(trim(department), ''), 'General Administration') ELSE department END,
  phone,
  coalesce(call_enabled, false),
  hostel_id,
  0,
  true,
  coalesce(created_at, now()),
  coalesce(updated_at, now())
FROM public.profiles
ON CONFLICT (id) DO NOTHING;

INSERT INTO app.staff_hostels(profile_id, hostel_id, created_at)
SELECT profile_id, hostel_id, created_at
FROM public.staff_hostels
ON CONFLICT (profile_id, hostel_id) DO NOTHING;

INSERT INTO app.complaints(
  id, public_id, request_id, reporter_id, title, description, hostel_id, floor_id, room_id, room_number,
  location, category, department, priority, priority_reason, status, assigned_staff_id, summary,
  image_path, resolution_note, last_actor_id, created_at, updated_at, resolved_at, eta, stacked_count, location_review_required
)
SELECT
  id, public_id, request_id, reporter_id, title, description, hostel_id, floor_id, room_id, NULL::text,
  location, category, department, priority, priority_reason, status, assigned_staff_id, summary,
  image_path, resolution_note, last_actor_id, created_at, updated_at, resolved_at, eta,
  coalesce(stacked_count, 1), coalesce(location_review_required, true)
FROM public.complaints
ON CONFLICT (id) DO NOTHING;

INSERT INTO app.complaint_updates(id, complaint_id, actor_id, status, note, created_at)
SELECT id, complaint_id, actor_id, status, note, created_at
FROM public.complaint_updates
ON CONFLICT (id) DO NOTHING;

INSERT INTO app.notifications(id, user_id, complaint_id, title, body, is_read, created_at)
SELECT id, user_id, complaint_id, title, body, is_read, created_at
FROM public.notifications
ON CONFLICT (id) DO NOTHING;

INSERT INTO app.call_jobs(
  id, complaint_id, recipient_id, phone, status, attempts, provider_sid, callback_sequence,
  last_error, available_at, claimed_at, issue_title, location, priority, created_at, updated_at
)
SELECT
  id, complaint_id, recipient_id, phone, status, attempts, provider_sid, callback_sequence,
  last_error, available_at, claimed_at, issue_title, location, priority, created_at, updated_at
FROM public.call_jobs
ON CONFLICT (id) DO NOTHING;

INSERT INTO app.complaint_assignments(id, complaint_id, staff_id, assigned_by, assigned_at, ended_at)
SELECT id, complaint_id, staff_id, assigned_by, assigned_at, ended_at
FROM public.complaint_assignments
ON CONFLICT (id) DO NOTHING;

INSERT INTO app.complaint_attachments(id, owner_id, complaint_id, storage_path, content_type, byte_size, state, created_at)
SELECT id, owner_id, complaint_id, storage_path, content_type, byte_size, state, created_at
FROM public.complaint_attachments
ON CONFLICT (id) DO NOTHING;

INSERT INTO app.account_audit(id, actor_id, action, target, details, created_at)
SELECT id, actor_id, action, target, details, coalesce(created_at, now())
FROM public.account_audit
ON CONFLICT (id) DO NOTHING;

SELECT setval(
  pg_get_serial_sequence('app.account_audit', 'id'),
  coalesce((SELECT max(id) FROM app.account_audit), 1),
  (SELECT count(*) > 0 FROM app.account_audit)
);

INSERT INTO app.auth_attempts(key, window_start, attempts)
SELECT key, window_start, attempts
FROM public.auth_attempts
ON CONFLICT (key) DO NOTHING;

INSERT INTO app.institution_settings(id, name, support_email, admission_instructions)
SELECT true, name, coalesce(support_email, ''), coalesce(admission_instructions, '')
FROM public.institution_settings
LIMIT 1
ON CONFLICT (id) DO NOTHING;

INSERT INTO app.storage_policy(id, policy)
SELECT
  1,
  jsonb_build_object(
    'budget_bytes', budget_bytes,
    'max_photo_bytes', max_photo_bytes,
    'warning_percent', warning_percent,
    'critical_percent', critical_percent,
    'grace_hours', grace_hours,
    'reconciled', reconciled
  )
FROM public.storage_policy
ON CONFLICT (id) DO NOTHING;

INSERT INTO app.student_admissions(email, enrollment_number, full_name, status, requested_subject, requested_issuer, reviewed_by, created_at, updated_at)
SELECT email, enrollment_number, full_name, status, requested_subject, requested_issuer, reviewed_by, created_at, updated_at
FROM public.student_admissions
ON CONFLICT (email) DO NOTHING;

INSERT INTO app.staff_invites(email, full_name, department, phone, call_enabled, active, created_at, hostel_ids)
SELECT email, full_name, department, phone, call_enabled, active, created_at, coalesce(hostel_ids, '{}')
FROM public.staff_invites
ON CONFLICT (email) DO NOTHING;

INSERT INTO app.college_credentials(identifier, login_alias, full_name, role, department, token_hash, expires_at, consumed_at, user_id, issued_by)
SELECT identifier, login_alias, full_name, role, department, token_hash, expires_at, consumed_at, user_id, issued_by
FROM public.college_credentials
ON CONFLICT (identifier) DO NOTHING;

INSERT INTO app.student_identity_verifications(id, user_id, status, created_at, details)
SELECT
  gen_random_uuid(),
  v.user_id,
  CASE WHEN v.onboarding_complete THEN 'verified' ELSE 'pending' END,
  coalesce(v.verified_at, now()),
  jsonb_build_object(
    'email', v.email,
    'method', v.method,
    'provider_subject', v.provider_subject,
    'onboarding_complete', v.onboarding_complete
  )
FROM public.student_identity_verifications v
WHERE NOT EXISTS (
  SELECT 1 FROM app.student_identity_verifications existing WHERE existing.user_id = v.user_id
);

INSERT INTO app.evidence_cleanup(id, complaint_id, storage_path, byte_size, due_at, lease_until, attempts, last_error, deleted_at)
SELECT id, complaint_id, storage_path, byte_size, due_at, lease_until, attempts, last_error, deleted_at
FROM public.evidence_cleanup
ON CONFLICT (id) DO NOTHING;

COMMIT;

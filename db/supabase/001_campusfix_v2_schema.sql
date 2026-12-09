-- Supabase-compatible CampusFix 2.0 schema (consolidates db/migrations 001..008).
-- Does NOT require CREATE ROLE campusfix_owner / SET ROLE campusfix_owner.
-- Uses Supabase's built-in non-BYPASSRLS `authenticated` role for RLS-enforced runtime access.
BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE SCHEMA IF NOT EXISTS private;
CREATE SCHEMA IF NOT EXISTS app;

CREATE OR REPLACE FUNCTION private.hmac(data text, secret text, algorithm text)
RETURNS bytea
LANGUAGE sql
IMMUTABLE
SET search_path = extensions, public, pg_catalog
AS $$
  SELECT hmac(convert_to(data, 'utf8'), convert_to(secret, 'utf8'), algorithm);
$$;
REVOKE ALL ON FUNCTION private.hmac(text, text, text) FROM PUBLIC;

CREATE TABLE IF NOT EXISTS app.profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  username text NOT NULL UNIQUE,
  full_name text NOT NULL CHECK (length(trim(full_name)) BETWEEN 1 AND 120),
  password_hash text NOT NULL,
  role text NOT NULL CHECK (role IN ('student', 'staff', 'admin')),
  account_status text NOT NULL DEFAULT 'ACTIVE' CHECK (account_status IN ('ACTIVE', 'DISABLED')),
  identity_status text NOT NULL DEFAULT 'SELF_REGISTERED_UNVERIFIED' CHECK (identity_status IN ('SELF_REGISTERED_UNVERIFIED', 'VERIFIED')),
  roll_number text,
  department text,
  phone text,
  call_enabled boolean NOT NULL DEFAULT false,
  hostel_id uuid,
  session_version integer NOT NULL DEFAULT 0,
  password_reset_required boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (role <> 'staff' OR department IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS app.hostels (
  id uuid PRIMARY KEY,
  name text NOT NULL UNIQUE,
  description text,
  active boolean NOT NULL,
  floor_numbering text NOT NULL DEFAULT 'ground',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS app.hostel_floors (
  id uuid PRIMARY KEY,
  hostel_id uuid NOT NULL REFERENCES app.hostels(id),
  ordinal smallint NOT NULL,
  label text NOT NULL,
  UNIQUE (hostel_id, ordinal)
);

CREATE TABLE IF NOT EXISTS app.hostel_rooms (
  id uuid PRIMARY KEY,
  hostel_id uuid NOT NULL REFERENCES app.hostels(id),
  floor_id uuid REFERENCES app.hostel_floors(id),
  block text NOT NULL,
  floor text NOT NULL,
  room text NOT NULL,
  active boolean NOT NULL,
  location_review_required boolean NOT NULL DEFAULT true,
  UNIQUE (hostel_id, block, floor, room)
);

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'profile_hostel_fk' AND connamespace = 'app'::regnamespace
  ) THEN
    ALTER TABLE app.profiles ADD CONSTRAINT profile_hostel_fk FOREIGN KEY (hostel_id) REFERENCES app.hostels(id);
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS app.staff_hostels (
  profile_id uuid NOT NULL REFERENCES app.profiles(id),
  hostel_id uuid NOT NULL REFERENCES app.hostels(id),
  created_at timestamptz,
  PRIMARY KEY (profile_id, hostel_id)
);

CREATE TABLE IF NOT EXISTS app.complaints (
  id uuid PRIMARY KEY,
  public_id text NOT NULL UNIQUE,
  request_id uuid NOT NULL,
  reporter_id uuid NOT NULL REFERENCES app.profiles(id),
  title text NOT NULL,
  description text NOT NULL,
  hostel_id uuid REFERENCES app.hostels(id),
  floor_id uuid REFERENCES app.hostel_floors(id),
  room_id uuid,
  room_number text,
  location text NOT NULL,
  category text NOT NULL,
  department text NOT NULL,
  priority text NOT NULL,
  priority_reason text NOT NULL,
  status text NOT NULL,
  assigned_staff_id uuid REFERENCES app.profiles(id),
  summary text,
  image_path text,
  resolution_image_path text,
  resolution_note text,
  last_actor_id uuid REFERENCES app.profiles(id),
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  resolved_at timestamptz,
  eta text,
  stacked_count integer NOT NULL DEFAULT 1,
  location_review_required boolean NOT NULL DEFAULT true,
  UNIQUE (reporter_id, request_id)
);

CREATE INDEX IF NOT EXISTS complaints_reporter_created ON app.complaints(reporter_id, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS complaints_department_queue ON app.complaints(department, status, priority, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS complaints_newest ON app.complaints(created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS complaints_hostel_active_status ON app.complaints(hostel_id, status)
  WHERE status IN ('pending_approval', 'approved', 'work_started', 'in_progress', 'resolved');
CREATE INDEX IF NOT EXISTS profiles_active_hostel ON app.profiles(hostel_id)
  WHERE account_status = 'ACTIVE';

CREATE TABLE IF NOT EXISTS app.complaint_updates (
  id uuid PRIMARY KEY,
  complaint_id uuid NOT NULL REFERENCES app.complaints(id),
  actor_id uuid REFERENCES app.profiles(id),
  status text NOT NULL,
  note text NOT NULL,
  created_at timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS app.notifications (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES app.profiles(id),
  complaint_id uuid REFERENCES app.complaints(id),
  title text NOT NULL,
  body text NOT NULL,
  is_read boolean NOT NULL,
  created_at timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS app.call_jobs (
  id uuid PRIMARY KEY,
  complaint_id uuid NOT NULL REFERENCES app.complaints(id),
  recipient_id uuid NOT NULL REFERENCES app.profiles(id),
  phone text,
  status text NOT NULL,
  attempts integer NOT NULL,
  provider_sid text,
  callback_sequence integer NOT NULL,
  last_error text,
  available_at timestamptz NOT NULL,
  claimed_at timestamptz,
  issue_title text NOT NULL,
  location text NOT NULL,
  priority text NOT NULL,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS app.complaint_assignments (
  id uuid PRIMARY KEY,
  complaint_id uuid NOT NULL REFERENCES app.complaints(id),
  staff_id uuid NOT NULL REFERENCES app.profiles(id),
  assigned_by uuid REFERENCES app.profiles(id),
  assigned_at timestamptz NOT NULL,
  ended_at timestamptz
);

CREATE TABLE IF NOT EXISTS app.complaint_attachments (
  id uuid PRIMARY KEY,
  owner_id uuid NOT NULL REFERENCES app.profiles(id),
  complaint_id uuid REFERENCES app.complaints(id),
  storage_path text NOT NULL UNIQUE,
  content_type text NOT NULL,
  byte_size integer NOT NULL,
  state text NOT NULL,
  created_at timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS app.account_audit (
  id bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  actor_id uuid REFERENCES app.profiles(id),
  action text NOT NULL,
  target text,
  details jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS app.auth_attempts (
  key text PRIMARY KEY,
  window_start timestamptz NOT NULL,
  attempts integer NOT NULL
);

CREATE TABLE IF NOT EXISTS app.institution_settings (
  id boolean PRIMARY KEY,
  name text NOT NULL,
  support_email text NOT NULL DEFAULT '',
  admission_instructions text NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS app.student_admissions (
  email text PRIMARY KEY,
  enrollment_number text NOT NULL,
  full_name text NOT NULL,
  status text NOT NULL,
  requested_subject text,
  requested_issuer text,
  reviewed_by uuid REFERENCES app.profiles(id),
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS app.staff_invites (
  email text PRIMARY KEY,
  full_name text NOT NULL,
  department text NOT NULL,
  phone text,
  call_enabled boolean NOT NULL,
  active boolean NOT NULL,
  created_at timestamptz NOT NULL,
  hostel_ids uuid[] NOT NULL DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS app.college_credentials (
  identifier text PRIMARY KEY,
  login_alias text NOT NULL,
  full_name text NOT NULL,
  role text NOT NULL,
  department text,
  token_hash text NOT NULL,
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  user_id uuid REFERENCES app.profiles(id),
  issued_by uuid REFERENCES app.profiles(id)
);

CREATE TABLE IF NOT EXISTS app.student_identity_verifications (
  id uuid PRIMARY KEY,
  user_id uuid REFERENCES app.profiles(id),
  status text NOT NULL,
  created_at timestamptz NOT NULL,
  details jsonb NOT NULL DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS app.storage_policy (
  id integer PRIMARY KEY,
  policy jsonb NOT NULL DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS app.evidence_cleanup (
  id uuid PRIMARY KEY,
  complaint_id uuid REFERENCES app.complaints(id),
  storage_path text NOT NULL,
  byte_size integer NOT NULL DEFAULT 0,
  due_at timestamptz NOT NULL,
  lease_until timestamptz,
  attempts integer NOT NULL DEFAULT 0,
  last_error text,
  deleted_at timestamptz
);

CREATE TABLE IF NOT EXISTS app.password_reset_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES app.profiles(id),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'completed', 'revoked', 'expired')),
  requested_at timestamptz NOT NULL DEFAULT now(),
  reviewed_by uuid REFERENCES app.profiles(id),
  reviewed_at timestamptz,
  completed_at timestamptz
);
CREATE INDEX IF NOT EXISTS password_reset_requests_user_history ON app.password_reset_requests(user_id, requested_at DESC);
CREATE INDEX IF NOT EXISTS password_reset_requests_pending ON app.password_reset_requests(requested_at DESC) WHERE status = 'pending';
CREATE UNIQUE INDEX IF NOT EXISTS password_reset_one_active_request ON app.password_reset_requests(user_id) WHERE status IN ('pending', 'approved');

CREATE TABLE IF NOT EXISTS app.password_reset_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES app.profiles(id),
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  issued_by uuid REFERENCES app.profiles(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  request_id uuid REFERENCES app.password_reset_requests(id)
);
CREATE UNIQUE INDEX IF NOT EXISTS password_reset_one_unused_code ON app.password_reset_tokens(user_id) WHERE consumed_at IS NULL AND request_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS app.password_reset_attempts (
  id bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  username_hash text NOT NULL CHECK (username_hash ~ '^[a-f0-9]{64}$'),
  user_id uuid REFERENCES app.profiles(id),
  outcome text NOT NULL CHECK (outcome IN ('rejected', 'throttled', 'succeeded')),
  attempted_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS password_reset_attempts_recent ON app.password_reset_attempts(attempted_at DESC);

CREATE TABLE IF NOT EXISTS app.staff_setup_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES app.profiles(id),
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS private.context_key (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  secret text NOT NULL
);

CREATE OR REPLACE FUNCTION private.check_context(p_uid uuid, p_role text, p_ver integer, p_sig text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM private.context_key k
    JOIN app.profiles p ON p.id = p_uid
    WHERE k.id
      AND p.account_status = 'ACTIVE'
      AND p.role = p_role
      AND p.session_version = p_ver
      AND p_sig = encode(private.hmac(p_uid::text || ':' || p_role || ':' || p_ver::text, k.secret, 'sha256'), 'hex')
  )
$$;
REVOKE ALL ON FUNCTION private.check_context(uuid, text, integer, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION private.check_context(uuid, text, integer, text) TO authenticated;

CREATE OR REPLACE FUNCTION private.current_user_id()
RETURNS uuid
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT CASE
    WHEN private.check_context(
      nullif(current_setting('campusfix.uid', true), '')::uuid,
      current_setting('campusfix.role', true),
      nullif(current_setting('campusfix.version', true), '')::integer,
      current_setting('campusfix.sig', true)
    )
    THEN nullif(current_setting('campusfix.uid', true), '')::uuid
  END
$$;

CREATE OR REPLACE FUNCTION private.current_role()
RETURNS text
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT CASE
    WHEN private.current_user_id() IS NOT NULL THEN current_setting('campusfix.role', true)
  END
$$;

CREATE OR REPLACE FUNCTION app.bootstrap_admin(p_username text, p_name text, p_hash text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE new_id uuid;
BEGIN
  PERFORM pg_advisory_xact_lock(89377211);
  IF EXISTS (SELECT 1 FROM app.profiles WHERE role = 'admin') THEN
    RAISE EXCEPTION 'An administrator already exists';
  END IF;
  INSERT INTO app.profiles(username, full_name, password_hash, role, account_status, identity_status)
  VALUES (lower(p_username), p_name, p_hash, 'admin', 'ACTIVE', 'SELF_REGISTERED_UNVERIFIED')
  RETURNING id INTO new_id;
  INSERT INTO app.account_audit(actor_id, action, target) VALUES (new_id, 'bootstrap_admin', lower(p_username));
  RETURN new_id;
END $$;
REVOKE ALL ON FUNCTION app.bootstrap_admin(text, text, text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION app.register_student(p_username text, p_name text, p_hash text, p_roll text, p_department text, p_semester integer)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE new_id uuid;
BEGIN
  INSERT INTO app.profiles(username, full_name, password_hash, role, account_status, identity_status, roll_number, department)
  VALUES (
    lower(p_username),
    p_name,
    p_hash,
    'student',
    'ACTIVE',
    'SELF_REGISTERED_UNVERIFIED',
    nullif(p_roll, ''),
    concat_ws(' / ', nullif(p_department, ''), CASE WHEN p_semester IS NULL THEN NULL ELSE 'semester ' || p_semester::text END)
  )
  RETURNING id INTO new_id;
  RETURN new_id;
END $$;
REVOKE ALL ON FUNCTION app.register_student(text, text, text, text, text, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.register_student(text, text, text, text, text, integer) TO authenticated;

CREATE OR REPLACE FUNCTION app.lookup_login(p_username text)
RETURNS TABLE(id uuid, username text, full_name text, password_hash text, role text, account_status text, session_version integer, password_reset_required boolean)
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT p.id, p.username, p.full_name, p.password_hash, p.role, p.account_status, p.session_version, p.password_reset_required
  FROM app.profiles p
  WHERE p.username = lower(p_username)
$$;
REVOKE ALL ON FUNCTION app.lookup_login(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.lookup_login(text) TO authenticated;

CREATE OR REPLACE FUNCTION app.allow_login_attempt(p_key text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE n integer;
BEGIN
  IF p_key !~ '^[a-f0-9]{64}$' THEN RETURN false; END IF;
  DELETE FROM app.auth_attempts WHERE window_start < now() - interval '1 day';
  INSERT INTO app.auth_attempts(key, window_start, attempts) VALUES (p_key, now(), 1)
  ON CONFLICT (key) DO UPDATE SET
    attempts = CASE WHEN app.auth_attempts.window_start < now() - interval '15 minutes' THEN 1 ELSE app.auth_attempts.attempts + 1 END,
    window_start = CASE WHEN app.auth_attempts.window_start < now() - interval '15 minutes' THEN now() ELSE app.auth_attempts.window_start END
  RETURNING attempts INTO n;
  RETURN n <= 10;
END $$;
REVOKE ALL ON FUNCTION app.allow_login_attempt(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.allow_login_attempt(text) TO authenticated;

CREATE OR REPLACE FUNCTION app.set_request_context(p_uid uuid, p_role text, p_ver integer, p_sig text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT private.check_context(p_uid, p_role, p_ver, p_sig) THEN
    RAISE EXCEPTION 'Invalid request context' USING ERRCODE = '42501';
  END IF;
  PERFORM set_config('campusfix.uid', p_uid::text, true);
  PERFORM set_config('campusfix.role', p_role, true);
  PERFORM set_config('campusfix.version', p_ver::text, true);
  PERFORM set_config('campusfix.sig', p_sig, true);
END $$;
REVOKE ALL ON FUNCTION app.set_request_context(uuid, text, integer, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.set_request_context(uuid, text, integer, text) TO authenticated;

CREATE OR REPLACE FUNCTION app.request_password_reset(p_username text, p_rate_key text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE v_attempts integer; target_id uuid; global_key text; global_attempts integer;
BEGIN
  IF p_rate_key !~ '^[a-f0-9]{64}$' OR p_username !~ '^[a-z0-9][a-z0-9._@-]{2,63}$' THEN RETURN; END IF;
  DELETE FROM app.auth_attempts WHERE window_start < now() - interval '1 day';
  INSERT INTO app.auth_attempts AS auth_rate(key, window_start, attempts) VALUES (p_rate_key, now(), 1)
  ON CONFLICT (key) DO UPDATE SET
    attempts = CASE WHEN auth_rate.window_start < now() - interval '15 minutes' THEN 1 ELSE auth_rate.attempts + 1 END,
    window_start = CASE WHEN auth_rate.window_start < now() - interval '15 minutes' THEN now() ELSE auth_rate.window_start END
  RETURNING auth_rate.attempts INTO v_attempts;
  IF v_attempts > 3 THEN RETURN; END IF;
  SELECT encode(private.hmac('password-reset-global', k.secret, 'sha256'), 'hex') INTO global_key FROM private.context_key k WHERE k.id;
  INSERT INTO app.auth_attempts(key, window_start, attempts) VALUES (global_key, now(), 1)
  ON CONFLICT (key) DO UPDATE SET
    attempts = CASE WHEN app.auth_attempts.window_start < now() - interval '15 minutes' THEN 1 ELSE app.auth_attempts.attempts + 1 END,
    window_start = CASE WHEN app.auth_attempts.window_start < now() - interval '15 minutes' THEN now() ELSE app.auth_attempts.window_start END
  RETURNING attempts INTO global_attempts;
  IF global_attempts > 300 THEN RETURN; END IF;

  SELECT id INTO target_id FROM app.profiles WHERE username = lower(p_username) AND account_status = 'ACTIVE';
  IF target_id IS NULL THEN RETURN; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(target_id::text, 6611));
  UPDATE app.password_reset_requests r SET status = 'expired'
    WHERE r.user_id = target_id AND r.status = 'approved'
      AND EXISTS (SELECT 1 FROM app.password_reset_tokens t WHERE t.request_id = r.id AND t.consumed_at IS NULL AND t.expires_at <= now());
  IF EXISTS (SELECT 1 FROM app.password_reset_requests WHERE user_id = target_id AND status IN ('pending', 'approved')) THEN RETURN; END IF;
  INSERT INTO app.password_reset_requests(user_id, status) VALUES (target_id, 'pending');
END $$;
REVOKE ALL ON FUNCTION app.request_password_reset(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.request_password_reset(text, text) TO authenticated;

CREATE OR REPLACE FUNCTION app.allow_password_reset_attempt(p_username text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE key_hash text; v_attempts integer; allowed boolean;
BEGIN
  SELECT encode(private.hmac('password-reset:' || lower(p_username), k.secret, 'sha256'), 'hex') INTO key_hash FROM private.context_key k WHERE k.id;
  IF key_hash IS NULL THEN RETURN false; END IF;
  DELETE FROM app.auth_attempts WHERE window_start < now() - interval '1 day';
  INSERT INTO app.auth_attempts AS auth_rate(key, window_start, attempts) VALUES (key_hash, now(), 1)
  ON CONFLICT (key) DO UPDATE SET
    attempts = CASE WHEN auth_rate.window_start < now() - interval '15 minutes' THEN 1 ELSE auth_rate.attempts + 1 END,
    window_start = CASE WHEN auth_rate.window_start < now() - interval '15 minutes' THEN now() ELSE auth_rate.window_start END
  RETURNING auth_rate.attempts INTO v_attempts;
  allowed := v_attempts <= 5;
  IF NOT allowed THEN INSERT INTO app.password_reset_attempts(username_hash, outcome) VALUES (key_hash, 'throttled'); END IF;
  DELETE FROM app.password_reset_attempts WHERE attempted_at < now() - interval '90 days';
  RETURN allowed;
END $$;
REVOKE ALL ON FUNCTION app.allow_password_reset_attempt(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.allow_password_reset_attempt(text) TO authenticated;

CREATE OR REPLACE FUNCTION app.issue_password_reset(p_request_id uuid, p_token_hash text, p_ttl_seconds integer)
RETURNS timestamptz
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE target_id uuid; actor_id uuid; expiry timestamptz;
BEGIN
  actor_id := private.current_user_id();
  IF actor_id IS NULL OR private.current_role() <> 'admin' THEN RAISE EXCEPTION 'Administrator permission required' USING ERRCODE = '42501'; END IF;
  IF p_token_hash !~ '^[a-f0-9]{64}$' OR p_ttl_seconds < 60 OR p_ttl_seconds > 900 THEN RAISE EXCEPTION 'Invalid reset code'; END IF;
  SELECT user_id INTO target_id FROM app.password_reset_requests WHERE id = p_request_id AND status = 'pending' FOR UPDATE;
  IF target_id IS NULL OR NOT EXISTS (SELECT 1 FROM app.profiles WHERE id = target_id AND account_status = 'ACTIVE') THEN RAISE EXCEPTION 'Request is no longer pending' USING ERRCODE = 'P0002'; END IF;
  UPDATE app.password_reset_tokens SET consumed_at = coalesce(consumed_at, now()) WHERE user_id = target_id AND consumed_at IS NULL;
  expiry := now() + make_interval(secs => p_ttl_seconds);
  INSERT INTO app.password_reset_tokens(user_id, token_hash, expires_at, issued_by, request_id)
    VALUES (target_id, p_token_hash, expiry, actor_id, p_request_id);
  UPDATE app.password_reset_requests SET status = 'approved', reviewed_by = actor_id, reviewed_at = now() WHERE id = p_request_id;
  INSERT INTO app.account_audit(actor_id, action, target, details)
    SELECT actor_id, 'password_reset_code_issued', p.username, jsonb_build_object('request_id', p_request_id, 'expires_at', expiry)
    FROM app.profiles p WHERE p.id = target_id;
  RETURN expiry;
END $$;
REVOKE ALL ON FUNCTION app.issue_password_reset(uuid, text, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.issue_password_reset(uuid, text, integer) TO authenticated;

CREATE OR REPLACE FUNCTION app.reject_password_reset(p_request_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE actor_id uuid;
BEGIN
  actor_id := private.current_user_id();
  IF actor_id IS NULL OR private.current_role() <> 'admin' THEN RAISE EXCEPTION 'Administrator permission required' USING ERRCODE = '42501'; END IF;
  UPDATE app.password_reset_requests SET status = 'rejected', reviewed_by = actor_id, reviewed_at = now()
    WHERE id = p_request_id AND status = 'pending';
  IF NOT FOUND THEN RETURN false; END IF;
  INSERT INTO app.account_audit(actor_id, action, target, details)
    SELECT actor_id, 'password_reset_request_rejected', p.username, jsonb_build_object('request_id', p_request_id)
    FROM app.profiles p JOIN app.password_reset_requests r ON r.user_id = p.id WHERE r.id = p_request_id;
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION app.reject_password_reset(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.reject_password_reset(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION app.revoke_password_reset(p_request_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE actor_id uuid; target_id uuid;
BEGIN
  actor_id := private.current_user_id();
  IF actor_id IS NULL OR private.current_role() <> 'admin' THEN RAISE EXCEPTION 'Administrator permission required' USING ERRCODE = '42501'; END IF;
  SELECT user_id INTO target_id FROM app.password_reset_requests WHERE id = p_request_id AND status = 'approved' FOR UPDATE;
  IF target_id IS NULL THEN RETURN false; END IF;
  UPDATE app.password_reset_tokens SET consumed_at = coalesce(consumed_at, now()) WHERE request_id = p_request_id AND consumed_at IS NULL;
  UPDATE app.password_reset_requests SET status = 'revoked', reviewed_by = actor_id, reviewed_at = now() WHERE id = p_request_id;
  INSERT INTO app.account_audit(actor_id, action, target, details)
    SELECT actor_id, 'password_reset_code_revoked', p.username, jsonb_build_object('request_id', p_request_id)
    FROM app.profiles p WHERE p.id = target_id;
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION app.revoke_password_reset(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.revoke_password_reset(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION app.consume_password_reset(p_username text, p_token_hash text, p_password_hash text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE target_id uuid; token_id uuid; request_id uuid; role_name text; version integer; context_secret text;
BEGIN
  SELECT p.id, p.role, p.session_version, t.id, t.request_id INTO target_id, role_name, version, token_id, request_id
    FROM app.profiles p
    JOIN app.password_reset_tokens t ON t.user_id = p.id
    JOIN app.password_reset_requests r ON r.id = t.request_id AND r.user_id = p.id
    WHERE p.username = lower(p_username) AND p.account_status = 'ACTIVE' AND r.status = 'approved'
      AND t.token_hash = p_token_hash AND t.consumed_at IS NULL AND t.expires_at > now()
    FOR UPDATE OF p, t, r;
  IF target_id IS NULL OR p_token_hash !~ '^[a-f0-9]{64}$' OR p_password_hash !~ '^\$argon2id\$' THEN
    SELECT encode(private.hmac('password-reset:' || lower(p_username), k.secret, 'sha256'), 'hex') INTO context_secret FROM private.context_key k WHERE k.id;
    INSERT INTO app.password_reset_attempts(username_hash, outcome) VALUES (context_secret, 'rejected');
    RETURN false;
  END IF;
  SELECT secret INTO context_secret FROM private.context_key WHERE id;
  PERFORM set_config('campusfix.uid', target_id::text, true);
  PERFORM set_config('campusfix.role', role_name, true);
  PERFORM set_config('campusfix.version', version::text, true);
  PERFORM set_config('campusfix.sig', encode(private.hmac(target_id::text || ':' || role_name || ':' || version::text, context_secret, 'sha256'), 'hex'), true);
  UPDATE app.profiles SET password_hash = p_password_hash, session_version = session_version + 1, password_reset_required = false, updated_at = now() WHERE id = target_id;
  UPDATE app.password_reset_tokens SET consumed_at = now() WHERE id = token_id AND consumed_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Reset code was already consumed'; END IF;
  UPDATE app.password_reset_requests SET status = 'completed', completed_at = now() WHERE id = request_id AND status = 'approved';
  INSERT INTO app.password_reset_attempts(username_hash, user_id, outcome)
    VALUES (encode(private.hmac('password-reset:' || lower(p_username), context_secret, 'sha256'), 'hex'), target_id, 'succeeded');
  INSERT INTO app.account_audit(actor_id, action, target, details)
    VALUES (target_id, 'password_reset_completed', p_username, jsonb_build_object('request_id', request_id));
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION app.consume_password_reset(text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.consume_password_reset(text, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION app.operator_recover_last_admin(p_username text, p_password_hash text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE target_id uuid; active_admins integer;
BEGIN
  IF p_username !~ '^[a-z0-9][a-z0-9._@-]{2,63}$' OR p_password_hash !~ '^\$argon2id\$' THEN RAISE EXCEPTION 'Invalid recovery input'; END IF;
  SELECT count(*) INTO active_admins FROM app.profiles WHERE role = 'admin' AND account_status = 'ACTIVE';
  IF active_admins <> 1 THEN RAISE EXCEPTION 'Operator recovery is available only for the sole active administrator'; END IF;
  SELECT id INTO target_id FROM app.profiles WHERE username = lower(p_username) AND role = 'admin' AND account_status = 'ACTIVE' FOR UPDATE;
  IF target_id IS NULL THEN RAISE EXCEPTION 'No matching active administrator'; END IF;
  UPDATE app.profiles SET password_hash = p_password_hash, session_version = session_version + 1, password_reset_required = false, updated_at = now() WHERE id = target_id;
  INSERT INTO app.account_audit(actor_id, action, target, details)
    VALUES (target_id, 'operator_last_admin_password_recovery', lower(p_username), jsonb_build_object('session_version_incremented', true));
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION app.operator_recover_last_admin(text, text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION app.guard_hostel_archive()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF OLD.active AND NOT NEW.active AND (
    EXISTS (
      SELECT 1 FROM app.complaints
      WHERE hostel_id = NEW.id AND status IN ('pending_approval', 'approved', 'work_started', 'in_progress', 'resolved')
    )
    OR EXISTS (
      SELECT 1 FROM app.profiles
      WHERE hostel_id = NEW.id AND account_status = 'ACTIVE'
    )
  ) THEN
    RAISE EXCEPTION 'Resolve active reports and reassign residents before archiving this hostel.' USING ERRCODE = 'P0409';
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS hostels_archive_guard ON app.hostels;
CREATE TRIGGER hostels_archive_guard
  BEFORE UPDATE OF active ON app.hostels
  FOR EACH ROW EXECUTE FUNCTION app.guard_hostel_archive();

CREATE OR REPLACE FUNCTION app.admin_issue_password_reset(
  p_username text,
  p_token_hash text,
  p_ttl_seconds integer
) RETURNS TABLE(reset_request_id uuid, expires_at timestamptz, username text, full_name text, role text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  actor_id uuid;
  target_id uuid;
  request_id uuid;
  expiry timestamptz;
BEGIN
  actor_id := private.current_user_id();
  IF actor_id IS NULL OR private.current_role() <> 'admin' THEN
    RAISE EXCEPTION 'Administrator permission required' USING ERRCODE = '42501';
  END IF;
  IF p_username IS NULL OR length(p_username) > 64 OR p_username !~ '^[a-z0-9][a-z0-9._@-]{2,63}$'
    OR p_token_hash IS NULL OR p_token_hash !~ '^[a-f0-9]{64}$'
    OR p_ttl_seconds NOT BETWEEN 60 AND 900 THEN
    RAISE EXCEPTION 'Invalid password reset request' USING ERRCODE = '22023';
  END IF;

  SELECT p.id INTO target_id
    FROM app.profiles p
    WHERE p.username = lower(p_username)
      AND p.account_status = 'ACTIVE'
      AND p.role IN ('student', 'staff')
    FOR UPDATE;
  IF target_id IS NULL THEN RETURN; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(target_id::text, 6611));

  UPDATE app.password_reset_tokens SET consumed_at = coalesce(consumed_at, now())
    WHERE user_id = target_id AND consumed_at IS NULL;
  UPDATE app.password_reset_requests SET status = 'revoked', reviewed_by = actor_id, reviewed_at = now()
    WHERE user_id = target_id AND status IN ('pending', 'approved');

  INSERT INTO app.password_reset_requests(user_id, status) VALUES (target_id, 'pending') RETURNING id INTO request_id;
  expiry := app.issue_password_reset(request_id, p_token_hash, p_ttl_seconds);

  INSERT INTO app.account_audit(actor_id, action, target, details)
    SELECT actor_id, 'admin_initiated_password_reset', p.username,
      jsonb_build_object('request_id', request_id, 'target_role', p.role, 'expires_at', expiry)
    FROM app.profiles p WHERE p.id = target_id;

  RETURN QUERY SELECT request_id, expiry, p.username, p.full_name, p.role
    FROM app.profiles p WHERE p.id = target_id;
END $$;
REVOKE ALL ON FUNCTION app.admin_issue_password_reset(text, text, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.admin_issue_password_reset(text, text, integer) TO authenticated;

CREATE OR REPLACE FUNCTION app.consume_staff_setup(
  p_token_hash text,
  p_password_hash text
) RETURNS TABLE(username text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE target_id uuid;
BEGIN
  IF p_token_hash IS NULL OR p_token_hash !~ '^[a-f0-9]{64}$'
     OR p_password_hash IS NULL OR p_password_hash NOT LIKE '$argon2id$%' THEN
    RAISE EXCEPTION 'Invalid staff setup request' USING ERRCODE = '22023';
  END IF;

  SELECT p.id INTO target_id
  FROM app.staff_setup_tokens t
  JOIN app.profiles p ON p.id = t.user_id
  WHERE t.token_hash = p_token_hash
    AND t.consumed_at IS NULL AND t.expires_at > now()
    AND p.role = 'staff'
  FOR UPDATE OF t, p;

  IF target_id IS NULL THEN RETURN; END IF;

  UPDATE app.staff_setup_tokens SET consumed_at = now()
  WHERE token_hash = p_token_hash AND consumed_at IS NULL;

  UPDATE app.profiles
  SET password_hash = p_password_hash,
      account_status = 'ACTIVE',
      identity_status = 'VERIFIED',
      password_reset_required = false,
      session_version = session_version + 1,
      updated_at = now()
  WHERE id = target_id AND role = 'staff'
  RETURNING app.profiles.username INTO username;

  RETURN NEXT;
END $$;
REVOKE ALL ON FUNCTION app.consume_staff_setup(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.consume_staff_setup(text, text) TO authenticated;

CREATE OR REPLACE FUNCTION app.staff_matches_department(p_uid uuid, p_dept text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM app.profiles p
    WHERE p.id = p_uid
      AND p.role = 'staff'
      AND p.account_status = 'ACTIVE'
      AND (p.department = p_dept OR p.department = 'All Departments')
  )
$$;
REVOKE ALL ON FUNCTION app.staff_matches_department(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.staff_matches_department(uuid, text) TO authenticated;

-- RLS policies on all app.* tables
DO $$
DECLARE t text; read_expr text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'profiles', 'hostels', 'hostel_floors', 'hostel_rooms', 'staff_hostels',
    'complaints', 'complaint_updates', 'notifications', 'call_jobs',
    'complaint_assignments', 'complaint_attachments', 'account_audit', 'auth_attempts',
    'institution_settings', 'student_admissions', 'staff_invites', 'college_credentials',
    'student_identity_verifications', 'storage_policy', 'evidence_cleanup',
    'password_reset_tokens', 'staff_setup_tokens'
  ] LOOP
    EXECUTE format('ALTER TABLE app.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE app.%I FORCE ROW LEVEL SECURITY', t);
    read_expr := CASE t
      WHEN 'profiles' THEN 'id=private.current_user_id()'
      WHEN 'complaints' THEN '(reporter_id=private.current_user_id() OR private.current_role()=''admin'' OR (private.current_role()=''staff'' AND app.staff_matches_department(private.current_user_id(), department)))'
      WHEN 'complaint_updates' THEN '(EXISTS(SELECT 1 FROM app.complaints c WHERE c.id=complaint_id AND (c.reporter_id=private.current_user_id() OR private.current_role()=''admin'' OR (private.current_role()=''staff'' AND app.staff_matches_department(private.current_user_id(), c.department)))))'
      WHEN 'notifications' THEN 'user_id=private.current_user_id()'
      WHEN 'call_jobs' THEN '(recipient_id=private.current_user_id() OR private.current_role()=''admin'')'
      WHEN 'complaint_attachments' THEN '(owner_id=private.current_user_id() OR private.current_role()=''admin'')'
      WHEN 'staff_hostels' THEN '(profile_id=private.current_user_id() OR private.current_role()=''admin'')'
      WHEN 'complaint_assignments' THEN '(staff_id=private.current_user_id() OR private.current_role()=''admin'')'
      WHEN 'password_reset_tokens' THEN '(user_id=private.current_user_id() OR private.current_role()=''admin'')'
      WHEN 'staff_setup_tokens' THEN '(user_id=private.current_user_id() OR private.current_role()=''admin'')'
      ELSE 'private.current_role()=''admin'''
    END;
    EXECUTE format('DROP POLICY IF EXISTS app_access ON app.%I', t);
    EXECUTE format('CREATE POLICY app_access ON app.%I FOR SELECT TO authenticated USING (private.current_role()=''admin'' OR (%s))', t, read_expr);
    EXECUTE format('DROP POLICY IF EXISTS app_admin_write ON app.%I', t);
    EXECUTE format('CREATE POLICY app_admin_write ON app.%I FOR ALL TO authenticated USING (private.current_role()=''admin'') WITH CHECK (private.current_role()=''admin'')', t);
  END LOOP;
END $$;

ALTER TABLE app.password_reset_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.password_reset_requests FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS password_reset_requests_admin_read ON app.password_reset_requests;
CREATE POLICY password_reset_requests_admin_read ON app.password_reset_requests
  FOR SELECT TO authenticated USING (private.current_role() = 'admin');

ALTER TABLE app.password_reset_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.password_reset_attempts FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS password_reset_attempts_admin_read ON app.password_reset_attempts;
CREATE POLICY password_reset_attempts_admin_read ON app.password_reset_attempts
  FOR SELECT TO authenticated USING (private.current_role() = 'admin');

DROP POLICY IF EXISTS notifications_owner_update ON app.notifications;
CREATE POLICY notifications_owner_update
  ON app.notifications
  FOR UPDATE TO authenticated
  USING (user_id = private.current_user_id())
  WITH CHECK (user_id = private.current_user_id());

DROP POLICY IF EXISTS active_hostels_read ON app.hostels;
CREATE POLICY active_hostels_read
  ON app.hostels FOR SELECT TO authenticated
  USING (active OR private.current_role() = 'admin');

DROP POLICY IF EXISTS active_floors_read ON app.hostel_floors;
CREATE POLICY active_floors_read
  ON app.hostel_floors FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM app.hostels h WHERE h.id = hostel_id AND h.active));

DROP POLICY IF EXISTS active_rooms_read ON app.hostel_rooms;
CREATE POLICY active_rooms_read
  ON app.hostel_rooms FOR SELECT TO authenticated
  USING (active AND EXISTS (SELECT 1 FROM app.hostels h WHERE h.id = hostel_id AND h.active));

DROP POLICY IF EXISTS complaints_staff_hostel_scope ON app.complaints;
CREATE POLICY complaints_staff_hostel_scope
  ON app.complaints AS RESTRICTIVE
  FOR SELECT TO authenticated
  USING (
    coalesce(private.current_role(), '') <> 'staff'
    OR hostel_id IS NULL
    OR EXISTS (
      SELECT 1 FROM app.staff_hostels sh
      WHERE sh.profile_id = private.current_user_id()
        AND sh.hostel_id = app.complaints.hostel_id
    )
  );

DROP POLICY IF EXISTS complaints_student_insert ON app.complaints;
CREATE POLICY complaints_student_insert
  ON app.complaints
  FOR INSERT TO authenticated
  WITH CHECK (
    private.current_role() = 'student'
    AND reporter_id = private.current_user_id()
    AND last_actor_id = private.current_user_id()
    AND status = 'pending_approval'
    AND assigned_staff_id IS NULL
    AND resolved_at IS NULL
    AND EXISTS (
      SELECT 1 FROM app.hostels h
      WHERE h.id = hostel_id AND h.active
    )
    AND EXISTS (
      SELECT 1 FROM app.hostel_floors f
      WHERE f.id = floor_id AND f.hostel_id = hostel_id
    )
    AND (
      room_id IS NULL OR EXISTS (
        SELECT 1 FROM app.hostel_rooms r
        WHERE r.id = room_id AND r.hostel_id = hostel_id
          AND r.floor_id = floor_id AND r.active
      )
    )
  );

DROP POLICY IF EXISTS complaint_attachment_student_insert ON app.complaint_attachments;
CREATE POLICY complaint_attachment_student_insert
  ON app.complaint_attachments
  FOR INSERT TO authenticated
  WITH CHECK (
    private.current_role() = 'student'
    AND owner_id = private.current_user_id()
    AND complaint_id IS NULL
    AND state = 'uploaded'
    AND byte_size BETWEEN 1 AND 512000
    AND storage_path LIKE owner_id::text || '/%'
  );

DROP POLICY IF EXISTS complaint_attachment_student_attach ON app.complaint_attachments;
CREATE POLICY complaint_attachment_student_attach
  ON app.complaint_attachments
  FOR UPDATE TO authenticated
  USING (private.current_role() = 'student' AND owner_id = private.current_user_id() AND complaint_id IS NULL)
  WITH CHECK (
    private.current_role() = 'student'
    AND owner_id = private.current_user_id()
    AND state = 'uploaded'
    AND storage_path LIKE owner_id::text || '/%'
    AND (complaint_id IS NULL OR EXISTS (
      SELECT 1 FROM app.complaints c WHERE c.id = complaint_id AND c.reporter_id = owner_id
    ))
  );

DROP POLICY IF EXISTS complaint_attachment_staff_insert ON app.complaint_attachments;
CREATE POLICY complaint_attachment_staff_insert
  ON app.complaint_attachments
  FOR INSERT TO authenticated
  WITH CHECK (
    private.current_role() = 'staff'
    AND owner_id = private.current_user_id()
    AND complaint_id IS NULL
    AND state = 'uploaded'
    AND byte_size BETWEEN 1 AND 512000
    AND storage_path LIKE owner_id::text || '/%'
  );

DROP POLICY IF EXISTS complaint_attachment_staff_attach ON app.complaint_attachments;
CREATE POLICY complaint_attachment_staff_attach
  ON app.complaint_attachments
  FOR UPDATE TO authenticated
  USING (private.current_role() = 'staff' AND owner_id = private.current_user_id() AND complaint_id IS NULL)
  WITH CHECK (
    private.current_role() = 'staff'
    AND owner_id = private.current_user_id()
    AND state = 'uploaded'
    AND storage_path LIKE owner_id::text || '/%'
    AND (complaint_id IS NULL OR EXISTS (
      SELECT 1 FROM app.complaints c
      WHERE c.id = complaint_id
        AND app.staff_matches_department(owner_id, c.department)
        AND (
          c.hostel_id IS NULL
          OR EXISTS (
            SELECT 1 FROM app.staff_hostels sh
            WHERE sh.profile_id = owner_id AND sh.hostel_id = c.hostel_id
          )
        )
    ))
  );

-- Schema, table, and column privileges for `authenticated` (and deny `anon` / `PUBLIC`)
REVOKE ALL ON SCHEMA app, private FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA app, private TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA app TO authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA app TO authenticated;

REVOKE UPDATE ON app.notifications FROM authenticated;
GRANT UPDATE (is_read) ON app.notifications TO authenticated;

CREATE OR REPLACE FUNCTION app.guard_complaint_update()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_role text;
  v_uid uuid;
BEGIN
  v_role := private.current_role();
  v_uid := private.current_user_id();

  IF v_role = 'admin' THEN
    RETURN NEW;
  END IF;

  IF v_role IS NULL THEN
    IF current_user IN ('authenticated', 'anon', 'campusfix_app') THEN
      RAISE EXCEPTION 'Authentication context required' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  IF v_uid IS NULL
    OR NEW.id IS DISTINCT FROM OLD.id
    OR NEW.public_id IS DISTINCT FROM OLD.public_id
    OR NEW.request_id IS DISTINCT FROM OLD.request_id
    OR NEW.reporter_id IS DISTINCT FROM OLD.reporter_id
    OR NEW.title IS DISTINCT FROM OLD.title
    OR NEW.description IS DISTINCT FROM OLD.description
    OR NEW.hostel_id IS DISTINCT FROM OLD.hostel_id
    OR NEW.floor_id IS DISTINCT FROM OLD.floor_id
    OR NEW.room_id IS DISTINCT FROM OLD.room_id
    OR NEW.room_number IS DISTINCT FROM OLD.room_number
    OR NEW.location IS DISTINCT FROM OLD.location
    OR NEW.category IS DISTINCT FROM OLD.category
    OR NEW.department IS DISTINCT FROM OLD.department
    OR NEW.priority IS DISTINCT FROM OLD.priority
    OR NEW.priority_reason IS DISTINCT FROM OLD.priority_reason
    OR NEW.image_path IS DISTINCT FROM OLD.image_path
    OR NEW.assigned_staff_id IS DISTINCT FROM OLD.assigned_staff_id
    OR NEW.last_actor_id IS DISTINCT FROM v_uid
  THEN
    RAISE EXCEPTION 'Only an administrator can modify complaint metadata or routing.' USING ERRCODE = '42501';
  END IF;

  IF v_role = 'staff' THEN
    IF (OLD.status = 'approved' AND NEW.status = 'work_started')
      OR (OLD.status = 'work_started' AND NEW.status = 'in_progress')
      OR (OLD.status = 'in_progress' AND NEW.status = 'resolved')
    THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'Invalid staff complaint status transition.' USING ERRCODE = '42501';
  END IF;

  IF v_role = 'student' THEN
    IF NEW.resolution_image_path IS DISTINCT FROM OLD.resolution_image_path THEN
      RAISE EXCEPTION 'Only staff or administrators can attach resolution photos.' USING ERRCODE = '42501';
    END IF;
    IF OLD.reporter_id = v_uid AND OLD.status = 'resolved' AND NEW.status IN ('verified', 'pending_approval') THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'Invalid student complaint status transition.' USING ERRCODE = '42501';
  END IF;

  RAISE EXCEPTION 'Permission denied for complaint update.' USING ERRCODE = '42501';
END $$;

DROP TRIGGER IF EXISTS complaints_update_guard ON app.complaints;
CREATE TRIGGER complaints_update_guard
  BEFORE UPDATE ON app.complaints
  FOR EACH ROW EXECUTE FUNCTION app.guard_complaint_update();

DROP POLICY IF EXISTS complaints_staff_update ON app.complaints;
CREATE POLICY complaints_staff_update
  ON app.complaints
  FOR UPDATE TO authenticated
  USING (
    private.current_role() = 'staff'
    AND app.staff_matches_department(private.current_user_id(), department)
    AND (
      hostel_id IS NULL
      OR EXISTS (
        SELECT 1 FROM app.staff_hostels sh
        WHERE sh.profile_id = private.current_user_id()
          AND sh.hostel_id = app.complaints.hostel_id
      )
    )
    AND status IN ('approved', 'work_started', 'in_progress')
  )
  WITH CHECK (
    private.current_role() = 'staff'
    AND last_actor_id = private.current_user_id()
    AND status IN ('work_started', 'in_progress', 'resolved')
  );

DROP POLICY IF EXISTS complaints_student_update ON app.complaints;
CREATE POLICY complaints_student_update
  ON app.complaints
  FOR UPDATE TO authenticated
  USING (
    private.current_role() = 'student'
    AND reporter_id = private.current_user_id()
    AND status = 'resolved'
  )
  WITH CHECK (
    private.current_role() = 'student'
    AND reporter_id = private.current_user_id()
    AND last_actor_id = private.current_user_id()
    AND status IN ('verified', 'pending_approval')
  );

DROP POLICY IF EXISTS complaint_updates_actor_insert ON app.complaint_updates;
CREATE POLICY complaint_updates_actor_insert
  ON app.complaint_updates
  FOR INSERT TO authenticated
  WITH CHECK (
    actor_id = private.current_user_id()
    AND EXISTS (
      SELECT 1 FROM app.complaints c
      WHERE c.id = complaint_id
        AND (
          c.reporter_id = private.current_user_id()
          OR (
            private.current_role() = 'staff'
            AND app.staff_matches_department(private.current_user_id(), c.department)
            AND (
              c.hostel_id IS NULL
              OR EXISTS (
                SELECT 1 FROM app.staff_hostels sh
                WHERE sh.profile_id = private.current_user_id()
                  AND sh.hostel_id = c.hostel_id
              )
            )
          )
        )
    )
  );

DROP POLICY IF EXISTS notifications_actor_insert ON app.notifications;
CREATE POLICY notifications_actor_insert
  ON app.notifications
  FOR INSERT TO authenticated
  WITH CHECK (
    private.current_role() IN ('staff', 'student')
    AND complaint_id IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM app.complaints c
      WHERE c.id = complaint_id
        AND (user_id = c.reporter_id OR user_id = private.current_user_id())
        AND (
          (private.current_role() = 'student' AND c.reporter_id = private.current_user_id())
          OR (
            private.current_role() = 'staff'
            AND app.staff_matches_department(private.current_user_id(), c.department)
            AND (
              c.hostel_id IS NULL
              OR EXISTS (
                SELECT 1 FROM app.staff_hostels sh
                WHERE sh.profile_id = private.current_user_id()
                  AND sh.hostel_id = c.hostel_id
              )
            )
          )
        )
    )
  );

REVOKE ALL ON app.password_reset_tokens FROM authenticated;
REVOKE ALL ON app.password_reset_attempts FROM authenticated;
REVOKE INSERT, UPDATE, DELETE ON app.password_reset_requests FROM authenticated;
GRANT SELECT (id, request_id, expires_at, consumed_at, created_at) ON app.password_reset_tokens TO authenticated;
GRANT SELECT ON app.password_reset_requests, app.password_reset_attempts TO authenticated;

COMMIT;

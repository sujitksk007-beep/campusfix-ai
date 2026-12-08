BEGIN;

DROP POLICY IF EXISTS complaints_student_insert ON app.complaints;
CREATE POLICY complaints_student_insert
  ON app.complaints
  FOR INSERT TO campusfix_app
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
  FOR INSERT TO campusfix_app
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
  FOR UPDATE TO campusfix_app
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

CREATE OR REPLACE FUNCTION app.consume_staff_setup(
  p_token_hash text,
  p_password_hash text
) RETURNS TABLE(username text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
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
GRANT EXECUTE ON FUNCTION app.consume_staff_setup(text, text) TO campusfix_app;

COMMIT;

-- Allow staff to upload and attach resolution proof photos to complaints.
BEGIN;

ALTER TABLE app.complaints
  ADD COLUMN IF NOT EXISTS resolution_image_path text;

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

COMMIT;

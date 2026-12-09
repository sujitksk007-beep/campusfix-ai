-- Allow scoped staff and student complaint status transitions under RLS while
-- keeping metadata, priority, department, and assignment admin-only via trigger.
BEGIN;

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
  FOR UPDATE TO campusfix_app
  USING (
    private.current_role() = 'staff'
    AND department = (SELECT department FROM app.profiles WHERE id = private.current_user_id())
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
  FOR UPDATE TO campusfix_app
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
  FOR INSERT TO campusfix_app
  WITH CHECK (
    actor_id = private.current_user_id()
    AND EXISTS (
      SELECT 1 FROM app.complaints c
      WHERE c.id = complaint_id
        AND (
          c.reporter_id = private.current_user_id()
          OR (
            private.current_role() = 'staff'
            AND c.department = (SELECT department FROM app.profiles WHERE id = private.current_user_id())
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
  FOR INSERT TO campusfix_app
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
            AND c.department = (SELECT department FROM app.profiles WHERE id = private.current_user_id())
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

COMMIT;

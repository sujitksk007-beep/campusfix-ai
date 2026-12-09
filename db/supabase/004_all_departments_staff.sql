-- Support multi-department staff ("All Departments") across RLS policies.
BEGIN;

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

DROP POLICY IF EXISTS app_access ON app.complaints;
CREATE POLICY app_access ON app.complaints FOR SELECT TO authenticated USING (
  private.current_role() = 'admin'
  OR reporter_id = private.current_user_id()
  OR (private.current_role() = 'staff' AND app.staff_matches_department(private.current_user_id(), department))
);

DROP POLICY IF EXISTS app_access ON app.complaint_updates;
CREATE POLICY app_access ON app.complaint_updates FOR SELECT TO authenticated USING (
  private.current_role() = 'admin'
  OR EXISTS (
    SELECT 1 FROM app.complaints c
    WHERE c.id = complaint_id
      AND (
        c.reporter_id = private.current_user_id()
        OR (private.current_role() = 'staff' AND app.staff_matches_department(private.current_user_id(), c.department))
      )
  )
);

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

COMMIT;

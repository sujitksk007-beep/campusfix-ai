BEGIN;

DROP POLICY IF EXISTS notifications_owner_update ON app.notifications;
CREATE POLICY notifications_owner_update
  ON app.notifications
  FOR UPDATE TO campusfix_app
  USING (user_id = private.current_user_id())
  WITH CHECK (user_id = private.current_user_id());
REVOKE UPDATE ON app.notifications FROM campusfix_app;
GRANT UPDATE (is_read) ON app.notifications TO campusfix_app;

DROP POLICY IF EXISTS active_hostels_read ON app.hostels;
CREATE POLICY active_hostels_read
  ON app.hostels FOR SELECT TO campusfix_app
  USING (active OR private.current_role() = 'admin');

DROP POLICY IF EXISTS active_floors_read ON app.hostel_floors;
CREATE POLICY active_floors_read
  ON app.hostel_floors FOR SELECT TO campusfix_app
  USING (EXISTS (SELECT 1 FROM app.hostels h WHERE h.id = hostel_id AND h.active));

DROP POLICY IF EXISTS active_rooms_read ON app.hostel_rooms;
CREATE POLICY active_rooms_read
  ON app.hostel_rooms FOR SELECT TO campusfix_app
  USING (active AND EXISTS (SELECT 1 FROM app.hostels h WHERE h.id = hostel_id AND h.active));

DROP POLICY IF EXISTS complaints_staff_hostel_scope ON app.complaints;
CREATE POLICY complaints_staff_hostel_scope
  ON app.complaints AS RESTRICTIVE
  FOR SELECT TO campusfix_app
  USING (
    coalesce(private.current_role(), '') <> 'staff'
    OR hostel_id IS NULL
    OR EXISTS (
      SELECT 1 FROM app.staff_hostels sh
      WHERE sh.profile_id = private.current_user_id()
        AND sh.hostel_id = app.complaints.hostel_id
    )
  );

COMMIT;

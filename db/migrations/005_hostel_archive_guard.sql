BEGIN;

CREATE OR REPLACE FUNCTION app.guard_hostel_archive() RETURNS trigger
LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
  IF OLD.active AND NOT NEW.active AND (
    EXISTS (
      SELECT 1 FROM app.complaints
      WHERE hostel_id=NEW.id AND status IN ('pending_approval','approved','work_started','in_progress','resolved')
    )
    OR EXISTS (
      SELECT 1 FROM app.profiles
      WHERE hostel_id=NEW.id AND account_status='ACTIVE'
    )
  ) THEN
    RAISE EXCEPTION 'Resolve active reports and reassign residents before archiving this hostel.' USING ERRCODE='P0409';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER hostels_archive_guard
  BEFORE UPDATE OF active ON app.hostels
  FOR EACH ROW EXECUTE FUNCTION app.guard_hostel_archive();

CREATE INDEX IF NOT EXISTS complaints_hostel_active_status
  ON app.complaints(hostel_id,status)
  WHERE status IN ('pending_approval','approved','work_started','in_progress','resolved');
CREATE INDEX IF NOT EXISTS profiles_active_hostel
  ON app.profiles(hostel_id)
  WHERE account_status='ACTIVE';

COMMIT;

BEGIN;

ALTER TABLE app.complaints
  ADD COLUMN IF NOT EXISTS room_number text;

COMMIT;

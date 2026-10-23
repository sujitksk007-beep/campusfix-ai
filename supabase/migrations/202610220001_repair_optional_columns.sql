-- Some hosted installations recorded the WhatsApp migration without these columns.
-- Add only missing fields; preserve all existing values, identities and policies.
BEGIN;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS whatsapp_number text UNIQUE
  CHECK (whatsapp_number IS NULL OR whatsapp_number ~ '^\+[1-9][0-9]{7,14}$');
ALTER TABLE public.complaints ADD COLUMN IF NOT EXISTS eta timestamptz;
ALTER TABLE public.complaints ADD COLUMN IF NOT EXISTS stacked_count integer NOT NULL DEFAULT 0
  CHECK (stacked_count >= 0);
COMMIT;

-- Add WhatsApp fields without replacing tables, policies, triggers, or existing data.
BEGIN;
ALTER TABLE public.profiles ADD COLUMN whatsapp_number text UNIQUE
  CHECK (whatsapp_number IS NULL OR whatsapp_number ~ '^\+[1-9][0-9]{7,14}$');
ALTER TABLE public.complaints ADD COLUMN eta timestamptz;
ALTER TABLE public.complaints ADD COLUMN stacked_count integer NOT NULL DEFAULT 0 CHECK (stacked_count >= 0);
COMMIT;

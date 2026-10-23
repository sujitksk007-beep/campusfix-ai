-- Migration: Add hostel_id to profiles
-- Applies after the secure schema migration.
BEGIN;
ALTER TABLE public.profiles
  ADD COLUMN hostel_id uuid REFERENCES public.hostels(id);
COMMIT;

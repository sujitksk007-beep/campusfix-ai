BEGIN;

ALTER TABLE public.complaints
  ADD COLUMN IF NOT EXISTS room_number text;

ALTER TABLE public.complaints
  ALTER COLUMN room_id DROP NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid='public.complaints'::regclass AND conname='complaint_room_location'
  ) THEN
    ALTER TABLE public.complaints
      ADD CONSTRAINT complaint_room_location
      FOREIGN KEY(hostel_id,floor_id,room_id)
      REFERENCES public.hostel_rooms(hostel_id,floor_id,id);
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.guard_complaint_location() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
DECLARE floor_label text;
BEGIN
 IF TG_OP='UPDATE' AND new.hostel_id IS NOT DISTINCT FROM old.hostel_id AND new.floor_id IS NOT DISTINCT FROM old.floor_id AND new.room_id IS NOT DISTINCT FROM old.room_id AND new.room_number IS NOT DISTINCT FROM old.room_number AND new.location IS NOT DISTINCT FROM old.location THEN
  new.created_at:=old.created_at;
  RETURN new;
 END IF;
 IF new.hostel_id IS NULL OR NOT EXISTS(SELECT 1 FROM public.hostels h WHERE h.id=new.hostel_id AND h.active) THEN
  RAISE EXCEPTION 'Choose a valid active hostel' USING errcode='22023';
 END IF;
 IF new.floor_id IS NOT NULL THEN
  IF NOT EXISTS(SELECT 1 FROM public.hostel_floors f WHERE f.id=new.floor_id AND f.hostel_id=new.hostel_id) THEN
   RAISE EXCEPTION 'Choose a valid floor' USING errcode='22023';
  END IF;
  SELECT label INTO floor_label FROM public.hostel_floors WHERE id=new.floor_id AND hostel_id=new.hostel_id;
 END IF;
 IF new.room_id IS NOT NULL AND new.floor_id IS NULL THEN
  RAISE EXCEPTION 'A linked room requires a floor' USING errcode='22023';
 END IF;
 IF new.room_id IS NOT NULL THEN
  IF NOT EXISTS(SELECT 1 FROM public.hostel_rooms r WHERE r.id=new.room_id AND r.floor_id=new.floor_id AND r.hostel_id=new.hostel_id AND r.active) THEN
   RAISE EXCEPTION 'Choose a valid active room on the selected floor' USING errcode='22023';
  END IF;
  SELECT r.room INTO new.room_number FROM public.hostel_rooms r WHERE r.id=new.room_id;
 END IF;
 new.location := concat_ws(' · ',(SELECT name FROM public.hostels WHERE id=new.hostel_id),floor_label,CASE WHEN nullif(trim(new.room_number),'') IS NULL THEN NULL ELSE 'Room '||trim(new.room_number) END);
 new.location_review_required:=false;
 IF TG_OP='INSERT' THEN
  new.created_at:=now();
  new.updated_at:=now();
 ELSE
  new.created_at:=old.created_at;
  new.updated_at:=now();
 END IF;
 RETURN new;
END $$;

COMMIT;

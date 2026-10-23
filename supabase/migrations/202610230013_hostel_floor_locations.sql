BEGIN;
ALTER TABLE public.hostels ADD COLUMN floor_numbering text NOT NULL DEFAULT 'ground' CHECK(floor_numbering IN ('ground','one'));
CREATE TABLE public.hostel_floors(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),hostel_id uuid NOT NULL REFERENCES public.hostels(id),
 ordinal smallint NOT NULL CHECK(ordinal BETWEEN 0 AND 7),label text NOT NULL CHECK(length(trim(label)) BETWEEN 1 AND 40),
 UNIQUE(hostel_id,ordinal),UNIQUE(hostel_id,id)
);
ALTER TABLE public.hostel_floors ENABLE ROW LEVEL SECURITY;
GRANT ALL ON public.hostel_floors TO service_role;
GRANT SELECT ON public.hostel_floors TO authenticated;
CREATE POLICY floor_read ON public.hostel_floors FOR SELECT TO authenticated USING(public.campusfix_role() IS NOT NULL);
CREATE FUNCTION public.create_hostel_floors() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 INSERT INTO public.hostel_floors(hostel_id,ordinal,label)
 SELECT new.id,n,CASE WHEN new.floor_numbering='ground' AND n=0 THEN 'Ground Floor' ELSE 'Floor '||(n+CASE WHEN new.floor_numbering='one' THEN 1 ELSE 0 END)::text END FROM generate_series(0,7)n;
 RETURN new;
END $$;
CREATE TRIGGER create_hostel_floors AFTER INSERT ON public.hostels FOR EACH ROW EXECUTE FUNCTION public.create_hostel_floors();
INSERT INTO public.hostel_floors(hostel_id,ordinal,label) SELECT h.id,n,CASE WHEN n=0 THEN 'Ground Floor' ELSE 'Floor '||n::text END FROM public.hostels h CROSS JOIN generate_series(0,7)n;
CREATE FUNCTION public.require_eight_floors() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
DECLARE target uuid;
BEGIN
 target:=CASE WHEN TG_OP='DELETE' THEN old.hostel_id ELSE new.hostel_id END;
 IF EXISTS(SELECT 1 FROM public.hostels WHERE id=target) AND (SELECT count(*) FROM public.hostel_floors WHERE hostel_id=target)<>8 THEN RAISE EXCEPTION 'Each hostel requires exactly eight physical floors' USING errcode='23514'; END IF;
 IF TG_OP='UPDATE' AND old.hostel_id<>new.hostel_id THEN RAISE EXCEPTION 'Floor ownership cannot change' USING errcode='23514'; END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER eight_floors AFTER INSERT OR UPDATE OR DELETE ON public.hostel_floors DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.require_eight_floors();
ALTER TABLE public.hostel_rooms ADD COLUMN floor_id uuid,ADD COLUMN location_review_required boolean NOT NULL DEFAULT true;
ALTER TABLE public.hostel_rooms ADD CONSTRAINT room_floor_hostel FOREIGN KEY(hostel_id,floor_id) REFERENCES public.hostel_floors(hostel_id,id);
ALTER TABLE public.hostel_rooms ADD CONSTRAINT room_location_identity UNIQUE(hostel_id,floor_id,id);
ALTER TABLE public.hostel_rooms ADD CONSTRAINT room_number_per_floor UNIQUE(floor_id,room);
-- No historical floor is inferred from room numbers or free text.
ALTER TABLE public.complaints ADD COLUMN floor_id uuid,ADD COLUMN room_id uuid,ADD COLUMN location_review_required boolean NOT NULL DEFAULT true;
ALTER TABLE public.complaints ADD CONSTRAINT complaint_room_location FOREIGN KEY(hostel_id,floor_id,room_id) REFERENCES public.hostel_rooms(hostel_id,floor_id,id);
CREATE FUNCTION public.guard_room_location() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF new.floor_id IS NULL THEN RAISE EXCEPTION 'Choose a configured floor' USING errcode='22023'; END IF;
 SELECT label INTO new.floor FROM public.hostel_floors WHERE id=new.floor_id AND hostel_id=new.hostel_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Floor does not belong to hostel' USING errcode='22023'; END IF;
 new.location_review_required:=false;RETURN new;
END $$;
CREATE TRIGGER room_location BEFORE INSERT OR UPDATE OF floor_id,hostel_id,room ON public.hostel_rooms FOR EACH ROW EXECUTE FUNCTION public.guard_room_location();
CREATE FUNCTION public.sync_floor_label() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 UPDATE public.hostel_rooms SET floor=new.label WHERE floor_id=new.id;
 RETURN new;
END $$;
CREATE TRIGGER floor_label AFTER UPDATE OF label ON public.hostel_floors FOR EACH ROW EXECUTE FUNCTION public.sync_floor_label();
REVOKE ALL ON FUNCTION public.sync_floor_label() FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.guard_complaint_location() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF TG_OP='INSERT' OR new.hostel_id IS DISTINCT FROM old.hostel_id OR new.floor_id IS DISTINCT FROM old.floor_id OR new.room_id IS DISTINCT FROM old.room_id THEN
  IF new.hostel_id IS NULL OR new.floor_id IS NULL OR new.room_id IS NULL OR NOT EXISTS(SELECT 1 FROM public.hostel_rooms r JOIN public.hostels h ON h.id=r.hostel_id WHERE r.id=new.room_id AND r.floor_id=new.floor_id AND r.hostel_id=new.hostel_id AND r.active AND h.active) THEN RAISE EXCEPTION 'Choose a valid active hostel, floor and room' USING errcode='22023'; END IF;
  new.location_review_required:=false;
 END IF;
 IF TG_OP='INSERT' THEN new.created_at:=now(); ELSE new.created_at:=old.created_at; END IF;
 RETURN new;
END $$;
CREATE TRIGGER complaint_location BEFORE INSERT OR UPDATE ON public.complaints FOR EACH ROW EXECUTE FUNCTION public.guard_complaint_location();
CREATE INDEX complaints_newest ON public.complaints(created_at DESC,id DESC);
CREATE INDEX complaints_room_newest ON public.complaints(hostel_id,floor_id,room_id,created_at DESC,id DESC);
REVOKE ALL ON FUNCTION public.create_hostel_floors(),public.require_eight_floors(),public.guard_room_location(),public.guard_complaint_location() FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.import_hostel_rooms(p_hostel uuid,p_floor uuid,p_block text,p_rooms text[]) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF array_length(p_rooms,1) IS NULL OR array_length(p_rooms,1)>500 OR NOT EXISTS(SELECT 1 FROM public.hostel_floors WHERE id=p_floor AND hostel_id=p_hostel) THEN RAISE EXCEPTION 'Invalid room import' USING errcode='22023'; END IF;
 INSERT INTO public.hostel_rooms(hostel_id,floor_id,block,floor,room) SELECT p_hostel,p_floor,p_block,'Pending',trim(r) FROM unnest(p_rooms)r ON CONFLICT(floor_id,room) DO NOTHING;
END $$;
REVOKE ALL ON FUNCTION public.import_hostel_rooms(uuid,uuid,text,text[]) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.import_hostel_rooms(uuid,uuid,text,text[]) TO service_role;
COMMIT;

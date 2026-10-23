BEGIN;
CREATE TABLE public.hostel_rooms (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),hostel_id uuid NOT NULL REFERENCES public.hostels(id),
 block text NOT NULL CHECK(length(block) BETWEEN 1 AND 40),floor text NOT NULL CHECK(length(floor) BETWEEN 1 AND 40),
 room text NOT NULL CHECK(length(room) BETWEEN 1 AND 40),active boolean NOT NULL DEFAULT true,
 UNIQUE(hostel_id,block,floor,room)
);
CREATE INDEX hostel_rooms_select ON public.hostel_rooms(hostel_id,active,block,floor,room);
ALTER TABLE public.hostel_rooms ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.hostel_rooms FROM PUBLIC,anon,authenticated;
GRANT ALL ON public.hostel_rooms TO service_role;
GRANT SELECT ON public.hostel_rooms TO authenticated;
CREATE POLICY hostel_rooms_read ON public.hostel_rooms FOR SELECT TO authenticated USING(public.campusfix_role() IS NOT NULL AND (active OR public.campusfix_role()='admin'));
CREATE FUNCTION public.guard_new_hostel_reference() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF new.hostel_id IS NOT NULL AND (TG_OP='INSERT' OR new.hostel_id IS DISTINCT FROM old.hostel_id) THEN
 PERFORM 1 FROM public.hostels WHERE id=new.hostel_id AND active FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Choose an active hostel' USING errcode='22023'; END IF;
 END IF;
 RETURN new;
END $$;
CREATE TRIGGER guard_new_complaint_hostel BEFORE INSERT OR UPDATE OF hostel_id ON public.complaints FOR EACH ROW EXECUTE FUNCTION public.guard_new_hostel_reference();
CREATE TRIGGER guard_new_profile_hostel BEFORE INSERT OR UPDATE OF hostel_id ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.guard_new_hostel_reference();
REVOKE ALL ON FUNCTION public.guard_new_hostel_reference() FROM PUBLIC,anon,authenticated;
COMMIT;

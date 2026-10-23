-- Use the same hostel membership rule as the API.
BEGIN;
CREATE OR REPLACE FUNCTION public.campusfix_can_read_complaint(p_complaint_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.complaints c JOIN public.profiles p ON p.id = auth.uid()
    WHERE c.id = p_complaint_id AND public.campusfix_role() IS NOT NULL AND (
      (p.role = 'student' AND c.reporter_id = p.id) OR p.role = 'admin' OR
      (p.role = 'staff' AND p.department = c.department AND
        (c.hostel_id IS NULL OR EXISTS (SELECT 1 FROM public.staff_hostels sh WHERE sh.profile_id = p.id AND sh.hostel_id = c.hostel_id)))
    )
  )
$$;
COMMIT;

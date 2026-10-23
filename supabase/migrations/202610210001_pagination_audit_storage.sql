-- Additive performance and persistence changes. Keep all existing complaint/profile IDs.
BEGIN;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS roll_number text CHECK (char_length(roll_number) <= 40);
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();
CREATE FUNCTION public.campusfix_profile_updated_at() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN new.updated_at:=clock_timestamp(); RETURN new; END $$;
CREATE TRIGGER campusfix_profile_updated_at BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.campusfix_profile_updated_at();
REVOKE ALL ON FUNCTION public.campusfix_profile_updated_at() FROM PUBLIC,anon,authenticated;
ALTER TABLE public.complaints ADD COLUMN queue_rank smallint GENERATED ALWAYS AS (
  (CASE WHEN status IN ('resolved','verified','rejected','duplicate') THEN 4 ELSE 0 END) +
  (CASE priority WHEN 'critical' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END)
) STORED;
CREATE INDEX complaints_queue_page ON public.complaints(queue_rank, created_at, id);
CREATE INDEX complaints_reporter_page ON public.complaints(reporter_id, queue_rank, created_at, id);
CREATE INDEX complaints_department_hostel_page ON public.complaints(department, hostel_id, queue_rank, created_at, id);
CREATE INDEX notifications_user_created ON public.notifications(user_id, created_at DESC);

ALTER TABLE public.complaint_updates ADD COLUMN previous_status text;
CREATE OR REPLACE FUNCTION public.campusfix_complaint_events() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  incident_changed boolean;
  note_text text;
BEGIN
  if TG_OP = 'INSERT' then
    incident_changed := true;
    note_text := 'Complaint submitted. ' || new.priority_reason;
  else
    incident_changed := new.priority is distinct from old.priority
      or new.department is distinct from old.department
      or new.assigned_staff_id is distinct from old.assigned_staff_id;
    note_text := case
      when new.status is distinct from old.status then 'Status changed to ' || replace(new.status, '_', ' ') || '.'
      when new.department is distinct from old.department then 'Department changed to ' || new.department || '. ' || new.priority_reason
      when new.assigned_staff_id is distinct from old.assigned_staff_id then 'Staff assignment updated.'
      when new.priority is distinct from old.priority then 'Priority changed to ' || new.priority || '. ' || new.priority_reason
      else 'Complaint details updated.' end;
    if new.resolution_note is distinct from old.resolution_note and new.resolution_note is not null then
      note_text := note_text || ' ' || new.resolution_note;
    end if;
  end if;

  insert into public.complaint_updates(complaint_id, actor_id, status, note, previous_status)
  values (new.id, new.last_actor_id, new.status, note_text, CASE WHEN TG_OP='UPDATE' THEN old.status ELSE NULL END);

  if TG_OP = 'INSERT' or incident_changed then
    insert into public.notifications(user_id, complaint_id, title, body)
    select p.id, new.id,
      upper(new.priority) || ' · ' || new.public_id,
      new.title || ' — ' || new.location || '. ' || new.priority_reason
    from public.profiles p
    where p.active and (p.role = 'admin' or (p.role = 'staff' and p.department = new.department
      and (new.hostel_id is null or exists(select 1 from public.staff_hostels sh where sh.profile_id = p.id and sh.hostel_id = new.hostel_id))));

    if new.priority in ('high','critical') and new.status in ('pending_approval','approved','work_started','in_progress') then
      insert into public.call_jobs(complaint_id, recipient_id, phone, status, last_error, issue_title, location, priority)
      select new.id, p.id, p.phone,
        case when p.phone is null then 'blocked' else 'queued' end,
        case when p.phone is null then 'No verified contact phone is configured for this recipient.' else null end,
        coalesce(nullif(new.summary, ''), new.title), new.location, new.priority
      from public.profiles p
      where p.active and p.call_enabled and (p.role = 'admin' or (p.role = 'staff' and p.department = new.department
        and (new.hostel_id is null or exists(select 1 from public.staff_hostels sh where sh.profile_id = p.id and sh.hostel_id = new.hostel_id))))
      -- A priority change must never create another call for a recipient already contacted.
      on conflict (complaint_id, recipient_id) do nothing;
    end if;
  end if;

  if TG_OP = 'INSERT' then
    insert into public.notifications(user_id, complaint_id, title, body)
    values (new.reporter_id, new.id, 'Complaint received · ' || new.public_id, 'Your report has been routed to ' || new.department || ' with ' || new.priority || ' priority.');
  elsif new.status is distinct from old.status or incident_changed then
    insert into public.notifications(user_id, complaint_id, title, body)
    select p.id, new.id, 'Update · ' || new.public_id, new.title || ': ' || note_text
    from public.profiles p
    where p.active and (p.id = new.reporter_id or (not incident_changed and (p.role = 'admin'
      or (p.role = 'staff' and p.department = new.department
        and (new.hostel_id is null or exists(select 1 from public.staff_hostels sh where sh.profile_id = p.id and sh.hostel_id = new.hostel_id))))));
  end if;

  if new.status in ('resolved','verified','rejected','duplicate') or new.priority not in ('high','critical') then
    update public.call_jobs set status = 'canceled', last_error = 'Complaint no longer requires an urgent call.', updated_at = now()
    where complaint_id = new.id and status in ('queued','blocked');
  end if;
  return new;
END;
$$;

CREATE TABLE public.complaint_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), complaint_id uuid NOT NULL REFERENCES public.complaints(id),
  staff_id uuid NOT NULL REFERENCES public.profiles(id), assigned_by uuid REFERENCES public.profiles(id),
  assigned_at timestamptz NOT NULL DEFAULT now(), ended_at timestamptz
);
CREATE UNIQUE INDEX complaint_one_current_assignment ON public.complaint_assignments(complaint_id) WHERE ended_at IS NULL;
CREATE INDEX complaint_assignments_history ON public.complaint_assignments(complaint_id,assigned_at);
INSERT INTO public.complaint_assignments(complaint_id,staff_id,assigned_at)
  SELECT id,assigned_staff_id,updated_at FROM public.complaints WHERE assigned_staff_id IS NOT NULL;
CREATE FUNCTION public.campusfix_assignment_history() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF new.assigned_staff_id IS DISTINCT FROM old.assigned_staff_id THEN
    UPDATE public.complaint_assignments SET ended_at=clock_timestamp() WHERE complaint_id=new.id AND ended_at IS NULL;
    IF new.assigned_staff_id IS NOT NULL THEN
      INSERT INTO public.complaint_assignments(complaint_id,staff_id,assigned_by) VALUES(new.id,new.assigned_staff_id,new.last_actor_id);
    END IF;
  END IF;
  RETURN new;
END $$;
CREATE TRIGGER campusfix_assignment_history AFTER UPDATE ON public.complaints FOR EACH ROW EXECUTE FUNCTION public.campusfix_assignment_history();
ALTER TABLE public.complaint_assignments ENABLE ROW LEVEL SECURITY;
CREATE POLICY assignments_read ON public.complaint_assignments FOR SELECT TO authenticated USING(public.campusfix_can_read_complaint(complaint_id));
REVOKE ALL ON public.complaint_assignments FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.complaint_assignments TO authenticated;
GRANT ALL ON public.complaint_assignments TO service_role;

CREATE TABLE public.complaint_attachments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner_id uuid NOT NULL REFERENCES public.profiles(id),
  complaint_id uuid REFERENCES public.complaints(id), storage_path text NOT NULL UNIQUE,
  content_type text NOT NULL CHECK(content_type IN ('image/jpeg','image/png','image/webp')),
  byte_size integer NOT NULL CHECK(byte_size BETWEEN 1 AND 5242880),
  state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','attached','deleting')),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK((state='attached' AND complaint_id IS NOT NULL) OR (state<>'attached' AND complaint_id IS NULL))
);
CREATE INDEX attachments_cleanup ON public.complaint_attachments(state,created_at) WHERE complaint_id IS NULL;
ALTER TABLE public.complaint_attachments ENABLE ROW LEVEL SECURITY;
CREATE POLICY attachments_read ON public.complaint_attachments FOR SELECT TO authenticated
USING(public.campusfix_role() IS NOT NULL AND (owner_id=auth.uid() OR (complaint_id IS NOT NULL AND public.campusfix_can_read_complaint(complaint_id))));
REVOKE ALL ON public.complaint_attachments FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.complaint_attachments TO authenticated;
GRANT ALL ON public.complaint_attachments TO service_role;

CREATE FUNCTION public.campusfix_attach_evidence() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF new.image_path IS NOT NULL THEN
    UPDATE public.complaint_attachments SET complaint_id=new.id,state='attached'
      WHERE storage_path=new.image_path AND owner_id=new.reporter_id AND state='pending';
    IF NOT FOUND THEN RAISE EXCEPTION 'Upload is missing, expired, or already attached.' USING errcode='22023'; END IF;
  END IF;
  RETURN new;
END $$;
-- Only new complaints require tracked attachments. Historical image paths are preserved.
CREATE TRIGGER campusfix_attach_evidence AFTER INSERT ON public.complaints FOR EACH ROW EXECUTE FUNCTION public.campusfix_attach_evidence();

CREATE FUNCTION public.claim_abandoned_attachments(p_limit integer DEFAULT 25) RETURNS SETOF public.complaint_attachments
LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
  UPDATE public.complaint_attachments SET state='deleting' WHERE id IN (
    SELECT id FROM public.complaint_attachments WHERE state IN ('pending','deleting') AND created_at < now()-interval '24 hours'
    ORDER BY created_at LIMIT greatest(1,least(p_limit,100)) FOR UPDATE SKIP LOCKED
  ) RETURNING *
$$;
REVOKE ALL ON FUNCTION public.campusfix_assignment_history(),public.campusfix_attach_evidence(),public.claim_abandoned_attachments(integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_abandoned_attachments(integer) TO service_role;
COMMIT;

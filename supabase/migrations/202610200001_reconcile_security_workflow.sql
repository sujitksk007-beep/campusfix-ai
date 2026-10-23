-- Reconcile the secure schema, current workflow and permissions without dropping data.
-- Refuse incompatible legacy/reset installations: restore or reconcile those from a backup first.
BEGIN;
DO $$ BEGIN
  IF to_regclass('public.staff_invites') IS NULL OR to_regclass('public.call_jobs') IS NULL
    OR NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='complaints' AND column_name='request_id')
    OR NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='profiles' AND column_name='call_enabled') THEN
    RAISE EXCEPTION 'Incompatible CampusFix schema. No data changed. Restore the secure schema or perform a reviewed backup-based reconciliation; do not drop tables.';
  END IF;
END $$;

ALTER TABLE public.complaints DROP CONSTRAINT IF EXISTS complaints_status_check;
ALTER TABLE public.complaint_updates DROP CONSTRAINT IF EXISTS complaint_updates_status_check;
-- Preserve the historical timeline; translate legacy states in place without firing delivery events.
ALTER TABLE public.complaints DISABLE TRIGGER campusfix_complaint_events;
UPDATE public.complaints SET status = CASE status WHEN 'pending' THEN 'pending_approval' WHEN 'eta_set' THEN 'in_progress' ELSE status END WHERE status IN ('pending','eta_set');
ALTER TABLE public.complaints ENABLE TRIGGER campusfix_complaint_events;
UPDATE public.complaint_updates SET status = CASE status WHEN 'pending' THEN 'pending_approval' WHEN 'eta_set' THEN 'in_progress' ELSE status END WHERE status IN ('pending','eta_set');
ALTER TABLE public.complaints ALTER COLUMN status SET DEFAULT 'pending_approval';
ALTER TABLE public.complaints ADD CONSTRAINT complaints_status_check CHECK (status IN ('pending_approval','approved','work_started','in_progress','resolved','verified','rejected','duplicate'));
ALTER TABLE public.complaint_updates ADD CONSTRAINT complaint_updates_status_check CHECK (status IN ('pending_approval','approved','work_started','in_progress','resolved','verified','rejected','duplicate'));

-- Remove conflicting permissive policies, then restore explicit read-only access.
DO $$ DECLARE p record; BEGIN
  FOR p IN SELECT schemaname, tablename, policyname FROM pg_policies WHERE schemaname = 'public'
    AND tablename IN ('profiles','staff_invites','staff_hostels','hostels','complaints','complaint_updates','notifications','call_jobs') LOOP
    EXECUTE format('DROP POLICY %I ON %I.%I', p.policyname, p.schemaname, p.tablename);
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION public.campusfix_prepare_complaint() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  if TG_OP = 'INSERT' then
    -- Serialize submissions for one reporter so concurrent requests cannot bypass
    -- the API's friendly precheck. An idempotent duplicate still hits the unique key.
    perform pg_advisory_xact_lock(hashtextextended('campusfix-report:' || new.reporter_id::text, 0));
    if not exists (select 1 from public.complaints c where c.reporter_id = new.reporter_id and c.request_id = new.request_id)
      and (select count(*) from public.complaints c where c.reporter_id = new.reporter_id and c.created_at > now() - interval '10 minutes') >= 3 then
      raise exception 'You can submit up to three reports every ten minutes. Please wait before submitting another report.' using errcode = 'P0429';
    end if;
    new.last_actor_id := coalesce(new.last_actor_id, new.reporter_id);
  end if;
  if new.status in ('resolved','verified','rejected','duplicate') then
    new.resolved_at := coalesce(new.resolved_at, now());
  else
    new.resolved_at := null;
  end if;
  return new;
end $$;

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

  insert into public.complaint_updates(complaint_id, actor_id, status, note)
  values (new.id, new.last_actor_id, new.status, note_text);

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

CREATE OR REPLACE FUNCTION public.claim_call_jobs(p_limit integer default 10) returns setof public.call_jobs
language plpgsql security definer set search_path = '' as $$
declare
  candidate public.call_jobs;
  claimed_count integer := 0;
begin
  perform pg_advisory_xact_lock(731922011);

  update public.call_jobs set status = 'uncertain',
    last_error = 'The worker stopped during dispatch. Review the provider log before retrying to prevent a duplicate call.', updated_at = now()
  where status = 'dispatching' and claimed_at < now() - interval '5 minutes';

  update public.call_jobs j set status = 'canceled', last_error = 'Recipient or complaint is no longer eligible for an urgent call.', updated_at = now()
  where j.status in ('queued','blocked') and not exists (
    select 1 from public.complaints c join public.profiles p on p.id = j.recipient_id
    where c.id = j.complaint_id and c.status in ('pending_approval','approved','work_started','in_progress') and c.priority in ('high','critical')
      and p.active and p.call_enabled and (p.role = 'admin' or (p.role = 'staff' and p.department = c.department and (c.hostel_id is null or exists (select 1 from public.staff_hostels sh where sh.profile_id = p.id and sh.hostel_id = c.hostel_id))))
  );

  -- Contact corrections can safely unblock a never-dispatched job.
  update public.call_jobs j set phone = p.phone, updated_at = now()
  from public.profiles p where p.id = j.recipient_id and j.status in ('queued','blocked') and j.phone is distinct from p.phone;
  update public.call_jobs j set issue_title = coalesce(nullif(c.summary, ''), c.title),
    location = c.location, priority = c.priority, updated_at = now()
  from public.complaints c where c.id = j.complaint_id and j.status in ('queued','blocked')
    and (j.issue_title is distinct from coalesce(nullif(c.summary, ''), c.title)
      or j.location is distinct from c.location or j.priority is distinct from c.priority);
  update public.call_jobs set status = 'blocked', last_error = 'No contact phone is configured for this recipient.', updated_at = now()
  where status in ('queued','blocked') and phone is null;

  for candidate in
    select j.* from public.call_jobs j
    where j.status in ('queued','blocked') and j.available_at <= now() and j.attempts < 3 and j.phone is not null
    order by case when j.priority = 'critical' then 0 else 1 end, j.created_at
    for update skip locked
  loop
    exit when claimed_count >= greatest(1, least(coalesce(p_limit, 10), 25));
    if not exists (
      select 1 from public.call_jobs other where other.recipient_id = candidate.recipient_id
      and other.id <> candidate.id and (
        other.status in ('dispatching','initiated','ringing','in-progress','uncertain')
        or other.claimed_at > now() - interval '10 minutes'
      )
    ) then
      update public.call_jobs set status = 'dispatching', attempts = attempts + 1,
        claimed_at = now(), updated_at = now(), last_error = null
      where id = candidate.id returning * into candidate;
      claimed_count := claimed_count + 1;
      return next candidate;
    end if;
  end loop;
end $$;

CREATE OR REPLACE FUNCTION public.provision_verified_profile(p_user_id uuid, p_bootstrap_admin boolean default false) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  verified_email text;
  existing public.profiles;
  invitation public.staff_invites;
  desired_role text;
  hid uuid;
BEGIN
  select lower(u.email) into verified_email from auth.users u
  where u.id = p_user_id and u.email_confirmed_at is not null;
  if verified_email is null then
    raise exception 'Verified email ownership is required.' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtext(verified_email));
  
  select * into existing from public.profiles where id = p_user_id for update;
  if existing.id is not null and (not existing.active or existing.email <> verified_email) then
    raise exception 'This account is inactive or its email no longer matches.' using errcode = '42501';
  end if;
  
  select * into invitation from public.staff_invites where email = verified_email for update;
  if invitation.email is not null and not invitation.active and existing.role is distinct from 'admin' then
    raise exception 'Staff membership has been revoked.' using errcode = '42501';
  end if;
  desired_role := coalesce(existing.role, 'student');
  if p_bootstrap_admin then
    desired_role := 'admin';
  elsif invitation.active and desired_role <> 'admin' then
    desired_role := 'staff';
  end if;
  
  if existing.id is null then
    insert into public.profiles(id,email,full_name,role,department,phone,call_enabled,active)
    values (p_user_id, verified_email,
      case when desired_role = 'staff' then invitation.full_name else split_part(verified_email, '@', 1) end,
      desired_role,
      case when desired_role = 'staff' then invitation.department else null end,
      case when desired_role = 'staff' then invitation.phone else null end,
      case when desired_role = 'staff' then invitation.call_enabled else false end, true);
  elsif desired_role <> existing.role then
    update public.profiles set role = desired_role,
      full_name = case when desired_role = 'staff' then invitation.full_name else full_name end,
      department = case when desired_role = 'staff' then invitation.department else department end,
      phone = case when desired_role = 'staff' then invitation.phone else phone end,
      call_enabled = case when desired_role = 'staff' then invitation.call_enabled else call_enabled end
    where id = p_user_id;
  end if;
  
  -- Sync hostels mapping for staff
  if desired_role = 'staff' and invitation.hostel_ids is not null then
    delete from public.staff_hostels where profile_id = p_user_id;
    if array_length(invitation.hostel_ids, 1) > 0 then
      foreach hid in array invitation.hostel_ids loop
        insert into public.staff_hostels(profile_id, hostel_id) values (p_user_id, hid) on conflict do nothing;
      end loop;
    end if;
  end if;
  
  if desired_role = 'staff' then
    update public.staff_invites set activation_status = 'ACTIVE', invite_token = null, token_expires_at = null where email = verified_email;
  end if;
  return p_user_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.upsert_staff(
  p_email text, p_full_name text, p_department text, p_phone text,
  p_call_enabled boolean, p_active boolean, p_hostel_ids uuid[] default '{}', p_create_only boolean default false
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE 
  existing_profile public.profiles; 
  result public.staff_invites;
  hid uuid;
BEGIN
  if coalesce(array_length(p_hostel_ids, 1), 0) = 0 or exists (
    select 1 from unnest(p_hostel_ids) as requested(hostel_id) where not exists (select 1 from public.hostels h where h.id = requested.hostel_id and h.active)
  ) then
    raise exception 'Select active hostels for staff.' using errcode = '22023';
  end if;
  p_email := lower(trim(p_email));
  perform pg_advisory_xact_lock(hashtext(p_email));
  
  select * into existing_profile from public.profiles where email = p_email for update;
  if existing_profile.role = 'admin' then
    raise exception 'Administrator accounts cannot be managed as staff' using errcode = '42501';
  end if;
  
  if p_create_only and (existing_profile.role = 'staff' or exists(select 1 from public.staff_invites where email = p_email)) then
    raise exception 'Staff member already exists' using errcode = '23505';
  end if;
  
  insert into public.staff_invites(email, full_name, department, phone, call_enabled, active, hostel_ids, invite_token, token_expires_at, activation_status)
  values(p_email, p_full_name, p_department, p_phone, p_call_enabled, p_active, p_hostel_ids, gen_random_uuid(), now() + interval '48 hours', 
         case when existing_profile.id is not null then 'ACTIVE' else 'PENDING_ACTIVATION' end)
  on conflict(email) do update set 
    full_name=excluded.full_name, department=excluded.department, phone=excluded.phone, 
    call_enabled=excluded.call_enabled, active=excluded.active, hostel_ids=excluded.hostel_ids,
    invite_token = case 
      when existing_profile.id is not null then null
      when public.staff_invites.activation_status = 'PENDING_ACTIVATION' and public.staff_invites.token_expires_at > now() then public.staff_invites.invite_token
      else gen_random_uuid() end,
    token_expires_at = case 
      when existing_profile.id is not null then null
      when public.staff_invites.activation_status = 'PENDING_ACTIVATION' and public.staff_invites.token_expires_at > now() then public.staff_invites.token_expires_at
      else now() + interval '48 hours' end,
    activation_status = case
      when existing_profile.id is not null then 'ACTIVE'
      else 'PENDING_ACTIVATION' end
  returning * into result;
  
  if existing_profile.id is not null then
    update public.profiles set full_name=p_full_name, role='staff', department=p_department,
      phone=p_phone, call_enabled=p_call_enabled, active=p_active where id=existing_profile.id;
      
    -- Sync hostels mapping for existing profiles
    delete from public.staff_hostels where profile_id = existing_profile.id;
    if array_length(p_hostel_ids, 1) > 0 then
      foreach hid in array p_hostel_ids loop
        insert into public.staff_hostels(profile_id, hostel_id) values (existing_profile.id, hid) on conflict do nothing;
      end loop;
    end if;
    
    -- Reassign active complaints if they no longer match the department constraints
    update public.complaints set assigned_staff_id=null, last_actor_id=null
      where assigned_staff_id=existing_profile.id and (not p_active or department<>p_department or (hostel_id is not null and not (hostel_id = any(p_hostel_ids))));
  end if;
  
  return to_jsonb(result);
END;
$$;

CREATE OR REPLACE FUNCTION public.claim_message_jobs(p_limit integer default 10) RETURNS setof public.notifications
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  candidate public.notifications;
  claimed_count integer := 0;
BEGIN
  -- Recheck current membership before delivering stored complaint text.
  update public.notifications n set message_status = 'skipped', message_error = 'Recipient no longer has access.'
  where n.message_status = 'queued' and not exists (
    select 1 from public.profiles p join auth.users u on u.id = p.id
    left join public.complaints c on c.id = n.complaint_id
    where p.id = n.user_id and p.active and u.email_confirmed_at is not null and p.email = lower(u.email)
      and (n.complaint_id is null or p.role = 'admin' or (p.role = 'student' and c.reporter_id = p.id)
        or (p.role = 'staff' and p.department = c.department and (c.hostel_id is null
          or exists (select 1 from public.staff_hostels sh where sh.profile_id = p.id and sh.hostel_id = c.hostel_id))))
  );
  update public.notifications set message_status = 'failed', message_error = 'Worker stopped during delivery. Check provider logs before retrying.'
  where message_status = 'dispatching' and claimed_at < now() - interval '5 minutes';
  for candidate in
    select * from public.notifications
    where message_status = 'queued' and message_attempts < 3
    order by created_at asc
    limit greatest(1, least(coalesce(p_limit, 10), 25))
    for update skip locked
  loop
    update public.notifications set message_status = 'dispatching', claimed_at = now(), message_attempts = message_attempts + 1
    where id = candidate.id;
    candidate.message_status := 'dispatching';
    candidate.claimed_at := now();
    candidate.message_attempts := candidate.message_attempts + 1;
    return next candidate;
    claimed_count := claimed_count + 1;
  end loop;
END;
$$;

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

alter table public.profiles enable row level security;
alter table public.staff_invites enable row level security;
alter table public.hostels enable row level security;
alter table public.complaints enable row level security;
alter table public.complaint_updates enable row level security;
alter table public.notifications enable row level security;
alter table public.call_jobs enable row level security;

create policy profiles_read on public.profiles for select to authenticated
using (public.campusfix_role() is not null and (id = auth.uid() or public.campusfix_role() = 'admin'));
create policy staff_invites_admin_read on public.staff_invites for select to authenticated
using (public.campusfix_role() = 'admin');
create policy hostels_read on public.hostels for select to authenticated
using (public.campusfix_role() is not null and (active or public.campusfix_role() = 'admin'));
create policy complaints_read on public.complaints for select to authenticated
using (public.campusfix_can_read_complaint(id));
create policy complaint_updates_read on public.complaint_updates for select to authenticated
using (public.campusfix_can_read_complaint(complaint_id));
create policy notifications_own_read on public.notifications for select to authenticated
using (public.campusfix_role() is not null and user_id = auth.uid()
  and (complaint_id is null or public.campusfix_can_read_complaint(complaint_id)));
create policy call_jobs_read on public.call_jobs for select to authenticated
using (public.campusfix_role() = 'admin' or (public.campusfix_role() = 'staff' and recipient_id = auth.uid()
  and public.campusfix_can_read_complaint(complaint_id)));

revoke all on public.profiles, public.staff_invites, public.hostels, public.complaints, public.complaint_updates, public.notifications, public.call_jobs from anon, authenticated;
grant select on public.profiles, public.staff_invites, public.hostels, public.complaints, public.complaint_updates, public.notifications, public.call_jobs to authenticated;
grant all on public.profiles, public.staff_invites, public.hostels, public.complaints, public.complaint_updates, public.notifications, public.call_jobs to service_role;

revoke all on function public.campusfix_prepare_complaint(), public.campusfix_complaint_events(), public.claim_call_jobs(integer), public.campusfix_role(), public.campusfix_can_read_complaint(uuid), public.provision_verified_profile(uuid,boolean) from public, anon, authenticated;
grant execute on function public.claim_call_jobs(integer) to service_role;
grant execute on function public.provision_verified_profile(uuid,boolean) to service_role;
grant execute on function public.campusfix_role(), public.campusfix_can_read_complaint(uuid) to authenticated, service_role;


-- Retire the obsolete overload; all staff writes require hostel assignments.
DROP FUNCTION IF EXISTS public.upsert_staff(text,text,text,text,boolean,boolean,boolean);

ALTER TABLE public.staff_hostels ENABLE ROW LEVEL SECURITY;
CREATE POLICY staff_hostels_read ON public.staff_hostels FOR SELECT TO authenticated
USING (public.campusfix_role() IS NOT NULL AND (profile_id = auth.uid() OR public.campusfix_role() = 'admin'));
REVOKE ALL ON public.staff_hostels FROM anon, authenticated;
GRANT SELECT ON public.staff_hostels TO authenticated;
GRANT ALL ON public.staff_hostels TO service_role;
REVOKE ALL ON FUNCTION public.upsert_staff(text,text,text,text,boolean,boolean,uuid[],boolean), public.claim_message_jobs(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.upsert_staff(text,text,text,text,boolean,boolean,uuid[],boolean), public.claim_message_jobs(integer) TO service_role;

COMMIT;

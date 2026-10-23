BEGIN;
-- Sprint Backlog Migration: Epic 1
-- 1. Create staff_hostels junction table
CREATE TABLE public.staff_hostels (
  profile_id uuid not null references public.profiles(id) on delete cascade,
  hostel_id uuid not null references public.hostels(id) on delete cascade,
  created_at timestamptz default now(),
  primary key (profile_id, hostel_id)
);

-- 2. Alter staff_invites to support activation flow and temporary hostel mappings
ALTER TABLE public.staff_invites
ADD COLUMN invite_token uuid default gen_random_uuid(),
ADD COLUMN token_expires_at timestamptz default (now() + interval '48 hours'),
ADD COLUMN activation_status text default 'INVITED',
ADD COLUMN hostel_ids uuid[] default '{}';

-- 3. Update upsert_staff RPC to handle hostel_ids array
CREATE OR REPLACE FUNCTION public.upsert_staff(
  p_email text, p_full_name text, p_department text, p_phone text,
  p_call_enabled boolean, p_active boolean, p_hostel_ids uuid[] default '{}', p_create_only boolean default false
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE 
  existing_profile public.profiles; 
  result public.staff_invites;
  hid uuid;
BEGIN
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
      where assigned_staff_id=existing_profile.id and (not p_active or department<>p_department);
  end if;
  
  return to_jsonb(result);
END;
$$;

-- 4. Update provision_verified_profile to sync staff_hostels during sign-up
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
  
  return p_user_id;
END;
$$;

-- 5. Update campusfix_complaint_events to filter notifications and calls by staff_hostels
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
      and exists(select 1 from public.staff_hostels sh where sh.profile_id = p.id and sh.hostel_id = new.hostel_id)));

    if new.priority in ('high','critical') and new.status in ('pending','in_progress') then
      insert into public.call_jobs(complaint_id, recipient_id, phone, status, last_error, issue_title, location, priority)
      select new.id, p.id, p.phone,
        case when p.phone is null then 'blocked' else 'queued' end,
        case when p.phone is null then 'No verified contact phone is configured for this recipient.' else null end,
        coalesce(nullif(new.summary, ''), new.title), new.location, new.priority
      from public.profiles p
      where p.active and p.call_enabled and (p.role = 'admin' or (p.role = 'staff' and p.department = new.department
        and exists(select 1 from public.staff_hostels sh where sh.profile_id = p.id and sh.hostel_id = new.hostel_id)))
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
        and exists(select 1 from public.staff_hostels sh where sh.profile_id = p.id and sh.hostel_id = new.hostel_id)))));
  end if;

  if new.status in ('resolved','verified') or new.priority not in ('high','critical') then
    update public.call_jobs set status = 'canceled', last_error = 'Complaint no longer requires an urgent call.', updated_at = now()
    where complaint_id = new.id and status in ('queued','blocked');
  end if;
  return new;
END;
$$;

-- 7. Add messaging outbox columns to notifications table
ALTER TABLE public.notifications
ADD COLUMN message_status text default 'queued' check (message_status in ('queued','dispatching','sent','failed','skipped')),
ADD COLUMN message_attempts integer not null default 0 check (message_attempts between 0 and 3),
ADD COLUMN message_error text,
ADD COLUMN claimed_at timestamptz;


-- 6. Update campusfix_can_read_complaint to filter by staff_hostels
CREATE OR REPLACE FUNCTION public.campusfix_can_read_complaint(p_complaint_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  select exists (
    select 1 from public.complaints c join public.profiles p on p.id = auth.uid()
    where c.id = p_complaint_id and public.campusfix_role() is not null
      and (c.reporter_id = p.id or p.role = 'admin' or (p.role = 'staff' and p.department = c.department
        and exists(select 1 from public.staff_hostels sh where sh.profile_id = p.id and sh.hostel_id = c.hostel_id)))
  )
$$;

-- 8. RPC to claim message jobs
CREATE OR REPLACE FUNCTION public.claim_message_jobs(p_limit integer default 10) RETURNS setof public.notifications
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  candidate public.notifications;
  claimed_count integer := 0;
BEGIN
  for candidate in
    select * from public.notifications
    where message_status = 'queued' or (message_status = 'dispatching' and claimed_at < now() - interval '5 minutes')
    order by created_at asc
    limit p_limit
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


ALTER TABLE public.staff_hostels ENABLE ROW LEVEL SECURITY;
CREATE POLICY staff_hostels_read ON public.staff_hostels FOR SELECT TO authenticated
USING (public.campusfix_role() IS NOT NULL AND (profile_id = auth.uid() OR public.campusfix_role() = 'admin'));
REVOKE ALL ON public.staff_hostels FROM anon, authenticated;
GRANT SELECT ON public.staff_hostels TO authenticated;
GRANT ALL ON public.staff_hostels TO service_role;
REVOKE ALL ON FUNCTION public.upsert_staff(text,text,text,text,boolean,boolean,uuid[],boolean), public.claim_message_jobs(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.upsert_staff(text,text,text,text,boolean,boolean,uuid[],boolean), public.claim_message_jobs(integer) TO service_role;

COMMIT;

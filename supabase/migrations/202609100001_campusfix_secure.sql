-- CampusFix secure application schema. Apply once to a fresh Supabase project.
-- The starter blueprint is intentionally NOT upgraded or dropped automatically.
begin;

do $$
begin
  if to_regclass('public.profiles') is not null or to_regclass('public.complaints') is not null
     or to_regclass('public.notifications') is not null or to_regclass('public.hostels') is not null
     or to_regclass('public.staff_invites') is not null or to_regclass('public.call_jobs') is not null then
    raise exception 'Existing CampusFix tables detected. Back up the database and review a data migration, or apply this migration to a fresh Supabase project. No existing data was changed.';
  end if;
end $$;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text unique not null check (email = lower(email) and length(email) <= 254 and email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'),
  full_name text not null check (char_length(full_name) between 1 and 120),
  role text not null default 'student' check (role in ('student','staff','admin')),
  department text,
  phone text check (phone is null or phone ~ '^\+[1-9][0-9]{7,14}$'),
  active boolean not null default true,
  call_enabled boolean not null default false,
  created_at timestamptz not null default now(),
  check (role <> 'staff' or (department is not null and length(department) > 0))
);

create table public.staff_invites (
  email text primary key check (email = lower(email) and length(email) <= 254 and email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'),
  full_name text not null check (char_length(full_name) between 1 and 120),
  department text not null check (char_length(department) between 1 and 80),
  phone text check (phone is null or phone ~ '^\+[1-9][0-9]{7,14}$'),
  call_enabled boolean not null default false,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.hostels (
  id uuid primary key default gen_random_uuid(),
  name text unique not null check (char_length(name) between 2 and 120),
  description text check (char_length(description) <= 500),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.complaints (
  id uuid primary key default gen_random_uuid(),
  public_id text unique not null default ('CF-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12))),
  request_id uuid not null default gen_random_uuid(),
  reporter_id uuid not null references public.profiles(id),
  title text not null check (char_length(title) between 4 and 160),
  description text not null check (char_length(description) between 10 and 5000),
  hostel_id uuid references public.hostels(id),
  location text not null check (char_length(location) between 2 and 240),
  category text not null,
  department text not null,
  priority text not null default 'medium' check (priority in ('low','medium','high','critical')),
  priority_reason text not null,
  status text not null default 'pending' check (status in ('pending','in_progress','resolved','verified')),
  assigned_staff_id uuid references public.profiles(id),
  summary text,
  image_path text,
  resolution_note text check (char_length(resolution_note) <= 2000),
  last_actor_id uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  resolved_at timestamptz,
  unique (reporter_id, request_id)
);

create table public.complaint_updates (
  id uuid primary key default gen_random_uuid(),
  complaint_id uuid not null references public.complaints(id) on delete cascade,
  actor_id uuid references public.profiles(id),
  status text not null check (status in ('pending','in_progress','resolved','verified')),
  note text not null,
  created_at timestamptz not null default now()
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  complaint_id uuid references public.complaints(id) on delete cascade,
  title text not null,
  body text not null,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.call_jobs (
  id uuid primary key default gen_random_uuid(),
  complaint_id uuid not null references public.complaints(id) on delete cascade,
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  phone text,
  status text not null default 'queued' check (status in ('queued','dispatching','blocked','uncertain','initiated','ringing','in-progress','completed','busy','failed','no-answer','canceled')),
  attempts integer not null default 0 check (attempts between 0 and 3),
  provider_sid text unique,
  callback_sequence integer not null default -1,
  last_error text,
  available_at timestamptz not null default now(),
  claimed_at timestamptz,
  issue_title text not null,
  location text not null,
  priority text not null check (priority in ('high','critical')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (complaint_id, recipient_id)
);

create index complaints_reporter_created on public.complaints(reporter_id, created_at desc);
create index complaints_department_status on public.complaints(department, status, priority);
create index complaints_assignee on public.complaints(assigned_staff_id);
create index complaint_updates_timeline on public.complaint_updates(complaint_id, created_at);
create index notifications_inbox on public.notifications(user_id, is_read, created_at desc);
create index call_jobs_due on public.call_jobs(status, available_at);
create index call_jobs_recipient_cooldown on public.call_jobs(recipient_id, claimed_at desc);

-- Only the trusted server can supply the bootstrap decision. Read email ownership
-- from auth.users, and serialize with upsert_staff to make invite revocation atomic.
create function public.provision_verified_profile(p_user_id uuid, p_bootstrap_admin boolean default false) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  verified_email text;
  existing public.profiles;
  invitation public.staff_invites;
  desired_role text;
begin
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
  return p_user_id;
end $$;

-- Transactions that change a complaint also create its audit entry and notifications.
create function public.campusfix_prepare_complaint() returns trigger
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
  if new.status in ('resolved','verified') then
    new.resolved_at := coalesce(new.resolved_at, now());
  else
    new.resolved_at := null;
  end if;
  return new;
end $$;

create trigger campusfix_complaint_prepare before insert or update on public.complaints
for each row execute function public.campusfix_prepare_complaint();

create function public.campusfix_complaint_events() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  incident_changed boolean;
  note_text text;
begin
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
    where p.active and (p.role = 'admin' or (p.role = 'staff' and p.department = new.department));

    if new.priority in ('high','critical') and new.status in ('pending','in_progress') then
      insert into public.call_jobs(complaint_id, recipient_id, phone, status, last_error, issue_title, location, priority)
      select new.id, p.id, p.phone,
        case when p.phone is null then 'blocked' else 'queued' end,
        case when p.phone is null then 'No verified contact phone is configured for this recipient.' else null end,
        coalesce(nullif(new.summary, ''), new.title), new.location, new.priority
      from public.profiles p
      where p.active and p.call_enabled and (p.role = 'admin' or (p.role = 'staff' and p.department = new.department))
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
      or (p.role = 'staff' and p.department = new.department))));
  end if;

  if new.status in ('resolved','verified') or new.priority not in ('high','critical') then
    update public.call_jobs set status = 'canceled', last_error = 'Complaint no longer requires an urgent call.', updated_at = now()
    where complaint_id = new.id and status in ('queued','blocked');
  end if;
  return new;
end $$;

create trigger campusfix_complaint_events after insert or update on public.complaints
for each row execute function public.campusfix_complaint_events();

-- Claim work atomically. A global transaction lock also enforces the recipient cooldown
-- across workers claiming different complaint rows for the same recipient.
create function public.claim_call_jobs(p_limit integer default 10) returns setof public.call_jobs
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
    where c.id = j.complaint_id and c.status in ('pending','in_progress') and c.priority in ('high','critical')
      and p.active and p.call_enabled and (p.role = 'admin' or (p.role = 'staff' and p.department = c.department))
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

-- RLS helpers validate the active, verified database identity, never user_metadata.
create function public.campusfix_role() returns text
language sql stable security definer set search_path = '' as $$
  select p.role from public.profiles p join auth.users u on u.id = p.id
  where p.id = auth.uid() and p.active and u.email_confirmed_at is not null
    and p.email = lower(u.email)
$$;

create function public.campusfix_can_read_complaint(p_complaint_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.complaints c join public.profiles p on p.id = auth.uid()
    where c.id = p_complaint_id and public.campusfix_role() is not null
      and (c.reporter_id = p.id or p.role = 'admin' or (p.role = 'staff' and p.department = c.department))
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
using (public.campusfix_role() is not null and user_id = auth.uid());
create policy call_jobs_read on public.call_jobs for select to authenticated
using (public.campusfix_role() = 'admin' or (public.campusfix_role() = 'staff' and recipient_id = auth.uid()));

revoke all on public.profiles, public.staff_invites, public.hostels, public.complaints, public.complaint_updates, public.notifications, public.call_jobs from anon, authenticated;
grant select on public.profiles, public.staff_invites, public.hostels, public.complaints, public.complaint_updates, public.notifications, public.call_jobs to authenticated;
grant all on public.profiles, public.staff_invites, public.hostels, public.complaints, public.complaint_updates, public.notifications, public.call_jobs to service_role;

revoke all on function public.campusfix_prepare_complaint(), public.campusfix_complaint_events(), public.claim_call_jobs(integer), public.campusfix_role(), public.campusfix_can_read_complaint(uuid), public.provision_verified_profile(uuid,boolean) from public, anon, authenticated;
grant execute on function public.claim_call_jobs(integer) to service_role;
grant execute on function public.provision_verified_profile(uuid,boolean) to service_role;
grant execute on function public.campusfix_role(), public.campusfix_can_read_complaint(uuid) to authenticated, service_role;

-- Uploads run through the authenticated application route; objects are never public.
insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('complaint-evidence', 'complaint-evidence', false, 5242880, array['image/jpeg','image/png','image/webp']);
create policy campusfix_evidence_read on storage.objects for select to authenticated
using (bucket_id = 'complaint-evidence' and public.campusfix_role() is not null and (
  (storage.foldername(name))[1] = auth.uid()::text
  or exists (select 1 from public.complaints c where c.image_path = name and public.campusfix_can_read_complaint(c.id))
));

commit;

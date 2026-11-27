-- LEGACY STARTER BLUEPRINT: do not apply this file to the current application.
-- Use migrations/202609100001_campusfix_secure.sql and later migrations instead.
-- This file is retained only to help review migration from an older installation.
-- CampusFix AI — production database blueprint
create extension if not exists "uuid-ossp";

create type public.user_role as enum ('student','staff','admin');
create type public.complaint_status as enum ('pending','assigned','in_progress','resolved','verified','rejected');
create type public.complaint_priority as enum ('low','medium','high','critical');

create table public.departments (
  id uuid primary key default uuid_generate_v4(),
  name text unique not null,
  email text,
  is_active boolean default true,
  created_at timestamptz default now()
);

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  role public.user_role not null default 'student',
  roll_or_employee_id text unique,
  phone text,
  department_id uuid references public.departments(id),
  created_at timestamptz default now()
);

create table public.complaints (
  id uuid primary key default uuid_generate_v4(),
  public_id text unique not null,
  reporter_id uuid not null references public.profiles(id),
  title text not null,
  description text not null,
  category text,
  location_name text not null,
  latitude numeric,
  longitude numeric,
  image_url text,
  priority public.complaint_priority default 'medium',
  status public.complaint_status default 'pending',
  department_id uuid references public.departments(id),
  assigned_staff_id uuid references public.profiles(id),
  ai_summary text,
  ai_confidence numeric,
  resolved_at timestamptz,
  verified_at timestamptz,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create table public.complaint_updates (
  id uuid primary key default uuid_generate_v4(),
  complaint_id uuid not null references public.complaints(id) on delete cascade,
  actor_id uuid references public.profiles(id),
  old_status public.complaint_status,
  new_status public.complaint_status,
  comment text,
  resolution_image_url text,
  created_at timestamptz default now()
);

create table public.duplicate_links (
  id uuid primary key default uuid_generate_v4(),
  complaint_id uuid not null references public.complaints(id) on delete cascade,
  similar_complaint_id uuid not null references public.complaints(id) on delete cascade,
  similarity_score numeric not null,
  created_at timestamptz default now(),
  unique(complaint_id, similar_complaint_id)
);

create table public.notifications (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  complaint_id uuid references public.complaints(id) on delete cascade,
  title text not null,
  body text not null,
  is_read boolean default false,
  created_at timestamptz default now()
);

insert into public.departments(name,email) values
 ('IT Services','it@campus.edu'),
 ('Civil Maintenance','civil@campus.edu'),
 ('Electrical Maintenance','electrical@campus.edu'),
 ('Housekeeping','housekeeping@campus.edu'),
 ('Security','security@campus.edu'),
 ('Campus Administration','admin@campus.edu')
on conflict do nothing;

-- RLS baseline. Add precise staff/admin policies before production.
alter table public.profiles enable row level security;
alter table public.complaints enable row level security;
alter table public.complaint_updates enable row level security;
alter table public.notifications enable row level security;

create policy "Users can read own profile" on public.profiles for select using (auth.uid() = id);
create policy "Students can create own complaints" on public.complaints for insert with check (auth.uid() = reporter_id);
create policy "Students can read own complaints" on public.complaints for select using (auth.uid() = reporter_id);
create policy "Users can read own notifications" on public.notifications for select using (auth.uid() = user_id);

-- Apply after 202609100001. Only the server service role can manage staff.
create or replace function public.upsert_staff(
  p_email text, p_full_name text, p_department text, p_phone text,
  p_call_enabled boolean, p_active boolean, p_create_only boolean default false
) returns jsonb language plpgsql security definer set search_path = public as $$
declare existing_profile public.profiles; result public.staff_invites;
begin
  p_email := lower(trim(p_email));
  perform pg_advisory_xact_lock(hashtext(p_email));
  select * into existing_profile from public.profiles where email = p_email for update;
  if existing_profile.role = 'admin' then
    raise exception 'Administrator accounts cannot be managed as staff' using errcode = '42501';
  end if;
  if p_create_only and (existing_profile.role = 'staff' or exists(select 1 from public.staff_invites where email = p_email)) then
    raise exception 'Staff member already exists' using errcode = '23505';
  end if;
  insert into public.staff_invites(email,full_name,department,phone,call_enabled,active)
  values(p_email,p_full_name,p_department,p_phone,p_call_enabled,p_active)
  on conflict(email) do update set full_name=excluded.full_name, department=excluded.department,
    phone=excluded.phone, call_enabled=excluded.call_enabled, active=excluded.active
  returning * into result;
  if existing_profile.id is not null then
    update public.profiles set full_name=p_full_name, role='staff', department=p_department,
      phone=p_phone, call_enabled=p_call_enabled, active=p_active where id=existing_profile.id;
    update public.complaints set assigned_staff_id=null, last_actor_id=null
      where assigned_staff_id=existing_profile.id and (not p_active or department<>p_department);
  end if;
  return to_jsonb(result);
end;
$$;
revoke all on function public.upsert_staff(text,text,text,text,boolean,boolean,boolean) from public, anon, authenticated;
grant execute on function public.upsert_staff(text,text,text,text,boolean,boolean,boolean) to service_role;

-- Staged Clerk cutover. Existing internal UUIDs and complaint foreign keys are retained.
BEGIN;
ALTER TABLE public.profiles ADD COLUMN clerk_user_id text;
ALTER TABLE public.profiles ADD COLUMN clerk_issuer text;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_clerk_identity_complete CHECK ((clerk_user_id IS NULL) = (clerk_issuer IS NULL));
CREATE UNIQUE INDEX profiles_clerk_identity ON public.profiles(clerk_issuer,clerk_user_id) WHERE clerk_user_id IS NOT NULL;
ALTER TABLE public.profiles DROP CONSTRAINT profiles_id_fkey;
ALTER TABLE public.profiles ALTER COLUMN id SET DEFAULT gen_random_uuid();

CREATE FUNCTION public.campusfix_profile_id() RETURNS uuid
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE subject text:=auth.jwt()->>'sub'; issuer text:=auth.jwt()->>'iss'; result uuid;
BEGIN
 IF subject LIKE 'user_%' THEN
   SELECT p.id INTO result FROM public.profiles p WHERE p.active AND p.clerk_user_id=subject AND p.clerk_issuer=issuer;
 ELSIF subject ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' THEN
   SELECT p.id INTO result FROM public.profiles p JOIN auth.users u ON u.id=p.id
     WHERE p.id=subject::uuid AND p.active AND u.email_confirmed_at IS NOT NULL AND lower(u.email)=p.email;
 END IF;
 RETURN result;
END
$$;
CREATE OR REPLACE FUNCTION public.campusfix_role() RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT p.role FROM public.profiles p WHERE p.id=public.campusfix_profile_id() AND p.active
$$;
CREATE OR REPLACE FUNCTION public.campusfix_can_read_complaint(p_complaint_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS (SELECT 1 FROM public.complaints c JOIN public.profiles p ON p.id=public.campusfix_profile_id()
 WHERE c.id=p_complaint_id AND p.active AND (p.role='admin' OR (p.role='student' AND c.reporter_id=p.id)
 OR (p.role='staff' AND p.department=c.department AND (c.hostel_id IS NULL OR EXISTS(
 SELECT 1 FROM public.staff_hostels sh WHERE sh.profile_id=p.id AND sh.hostel_id=c.hostel_id)))))
$$;
-- Rewrite only our known policies; use the stable internal identity for either provider.
DO $$ DECLARE p record; BEGIN
 FOR p IN SELECT * FROM pg_policies WHERE (schemaname='public' AND tablename IN ('profiles','staff_invites','staff_hostels','hostels','complaints','complaint_updates','notifications','call_jobs','complaint_assignments','complaint_attachments')) OR (schemaname='storage' AND policyname='campusfix_evidence_read') LOOP
   IF p.qual IS NOT NULL AND position('auth.uid()' IN p.qual)>0 THEN
     EXECUTE format('ALTER POLICY %I ON %I.%I USING (%s)',p.policyname,p.schemaname,p.tablename,replace(p.qual,'auth.uid()','public.campusfix_profile_id()'));
   END IF;
 END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.campusfix_profile_id() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.campusfix_profile_id() TO authenticated,service_role;

CREATE FUNCTION public.provision_clerk_profile(p_subject text,p_issuer text,p_email text,p_name text,p_bootstrap_admin boolean DEFAULT false)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE existing public.profiles; invitation public.staff_invites; chosen_role text; target uuid;
BEGIN
 IF p_subject !~ '^user_[A-Za-z0-9]+$' OR p_issuer !~ '^https://' THEN RAISE EXCEPTION 'Invalid identity' USING errcode='22023'; END IF;
 p_email:=lower(trim(p_email));
 PERFORM pg_advisory_xact_lock(hashtextextended('clerk:'||p_issuer||':'||p_subject,0));
 PERFORM pg_advisory_xact_lock(hashtext(p_email));
 SELECT * INTO existing FROM public.profiles WHERE clerk_user_id=p_subject AND clerk_issuer=p_issuer FOR UPDATE;
 IF existing.id IS NULL THEN
   SELECT * INTO existing FROM public.profiles WHERE email=p_email FOR UPDATE;
   IF existing.id IS NOT NULL AND (existing.clerk_user_id IS NOT NULL OR NOT EXISTS (
     SELECT 1 FROM auth.users u WHERE u.id=existing.id AND lower(u.email)=p_email AND u.email_confirmed_at IS NOT NULL
   )) THEN RAISE EXCEPTION 'Account linking requires administrator review' USING errcode='23505'; END IF;
 END IF;
 IF existing.id IS NOT NULL AND NOT existing.active THEN RAISE EXCEPTION 'Account inactive' USING errcode='42501'; END IF;
 SELECT * INTO invitation FROM public.staff_invites WHERE email=p_email FOR UPDATE;
 IF invitation.email IS NOT NULL AND NOT invitation.active AND existing.role IS DISTINCT FROM 'admin' THEN RAISE EXCEPTION 'Membership revoked' USING errcode='42501'; END IF;
 chosen_role:=coalesce(existing.role,'student');
 IF p_bootstrap_admin THEN chosen_role:='admin'; ELSIF invitation.active AND chosen_role<>'admin' THEN chosen_role:='staff'; END IF;
 target:=coalesce(existing.id,gen_random_uuid());
 INSERT INTO public.profiles(id,email,full_name,role,department,phone,call_enabled,clerk_user_id,clerk_issuer)
 VALUES(target,p_email,CASE WHEN chosen_role='staff' THEN coalesce(invitation.full_name,existing.full_name,p_name) ELSE coalesce(existing.full_name,p_name) END,
 chosen_role,CASE WHEN chosen_role='staff' THEN coalesce(invitation.department,existing.department) ELSE NULL END,
 coalesce(existing.phone,invitation.phone),coalesce(existing.call_enabled,invitation.call_enabled,false),p_subject,p_issuer)
 ON CONFLICT(id) DO UPDATE SET email=excluded.email,clerk_user_id=excluded.clerk_user_id,clerk_issuer=excluded.clerk_issuer,
 role=excluded.role,department=excluded.department,updated_at=now();
 IF chosen_role='staff' AND invitation.email IS NOT NULL THEN
   DELETE FROM public.staff_hostels WHERE profile_id=target;
   INSERT INTO public.staff_hostels(profile_id,hostel_id) SELECT target,h FROM unnest(invitation.hostel_ids) h ON CONFLICT DO NOTHING;
   UPDATE public.staff_invites SET activation_status='ACTIVE',invite_token=NULL,token_expires_at=NULL WHERE email=p_email;
 END IF;
 RETURN target;
END $$;
REVOKE ALL ON FUNCTION public.provision_clerk_profile(text,text,text,text,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.provision_clerk_profile(text,text,text,text,boolean) TO service_role;
CREATE OR REPLACE FUNCTION public.claim_message_jobs(p_limit integer default 10) RETURNS setof public.notifications
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  candidate public.notifications;
  claimed_count integer := 0;
BEGIN
  -- Recheck current membership before delivering stored complaint text.
  update public.notifications n set message_status = 'skipped', message_error = 'Recipient no longer has access.'
  where n.message_status = 'queued' and not exists (
    select 1 from public.profiles p left join auth.users u on u.id = p.id
    left join public.complaints c on c.id = n.complaint_id
    where p.id = n.user_id and p.active and (p.clerk_user_id is not null or (u.email_confirmed_at is not null and p.email = lower(u.email)))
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
-- SECURITY INVOKER: aggregate only rows visible to the caller's RLS identity.
CREATE FUNCTION public.campusfix_complaint_stats() RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT jsonb_build_object('total',count(*),'pending',count(*) FILTER (WHERE status='pending_approval'),
 'active',count(*) FILTER (WHERE status IN ('approved','work_started','in_progress')),
 'resolved',count(*) FILTER (WHERE status IN ('resolved','verified'))) FROM public.complaints
$$;
REVOKE ALL ON FUNCTION public.campusfix_complaint_stats() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.campusfix_complaint_stats() TO authenticated,service_role;
COMMIT;

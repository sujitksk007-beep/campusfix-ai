BEGIN;
CREATE FUNCTION public.college_activation_identity(p_identifier text,p_hash text) RETURNS uuid LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
 SELECT u.id FROM public.college_credentials c JOIN auth.users u ON u.email=c.login_alias
 WHERE c.identifier=p_identifier AND c.token_hash=p_hash AND c.consumed_at IS NOT NULL
$$;
CREATE FUNCTION public.sync_college_staff() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE target uuid;
BEGIN
 SELECT user_id INTO target FROM public.college_credentials WHERE identifier=new.email AND role='staff';
 IF target IS NOT NULL THEN
 UPDATE public.profiles SET active=new.active,department=new.department,full_name=new.full_name,session_invalid_before=CASE WHEN NOT new.active THEN floor(extract(epoch FROM now()))::bigint+1 ELSE session_invalid_before END WHERE id=target AND role='staff';
 DELETE FROM public.staff_hostels WHERE profile_id=target;
 IF new.active THEN INSERT INTO public.staff_hostels(profile_id,hostel_id) SELECT target,unnest(new.hostel_ids) ON CONFLICT DO NOTHING; END IF;
 END IF;
 RETURN new;
END $$;
CREATE TRIGGER sync_college_staff AFTER UPDATE ON public.staff_invites FOR EACH ROW EXECUTE FUNCTION public.sync_college_staff();
REVOKE ALL ON FUNCTION public.college_activation_identity(text,text),public.sync_college_staff() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.college_activation_identity(text,text) TO service_role;
COMMIT;

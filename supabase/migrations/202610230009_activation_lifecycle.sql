BEGIN;
-- Keep existing identities/FKs; recheck the live college authority at every stage.
CREATE FUNCTION public.college_credential_allowed(p_identifier text,p_role text,p_alias text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT NOT EXISTS(SELECT 1 FROM public.profiles WHERE email=p_alias AND NOT active)
 AND CASE WHEN p_role='staff' THEN
   EXISTS(SELECT 1 FROM public.staff_invites WHERE email=p_identifier AND active)
   AND NOT EXISTS(SELECT 1 FROM public.profiles WHERE email=p_identifier AND email<>p_alias)
 ELSE EXISTS(SELECT 1 FROM public.student_admissions WHERE lower(enrollment_number)=p_identifier AND status='approved')
   AND NOT EXISTS(SELECT 1 FROM public.profiles p WHERE (lower(p.roll_number)=p_identifier OR p.email IN
     (SELECT email FROM public.student_admissions WHERE lower(enrollment_number)=p_identifier AND status='approved')) AND p.email<>p_alias)
 END
$$;

ALTER FUNCTION public.issue_college_credential(uuid,text,text,text,boolean) RENAME TO campusfix_issue_credential_internal;
REVOKE ALL ON FUNCTION public.campusfix_issue_credential_internal(uuid,text,text,text,boolean) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.issue_college_credential(p_actor uuid,p_identifier text,p_alias text,p_hash text,p_staff boolean DEFAULT false) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 PERFORM pg_advisory_xact_lock(230001);
 IF NOT public.college_credential_allowed(p_identifier,CASE WHEN p_staff THEN 'staff' ELSE 'student' END,p_alias)
 THEN RAISE EXCEPTION 'Current college approval and unique active identity required' USING errcode='22023'; END IF;
 IF EXISTS(SELECT 1 FROM public.college_credentials WHERE identifier=p_identifier AND (login_alias<>p_alias OR role<>CASE WHEN p_staff THEN 'staff' ELSE 'student' END))
 THEN RAISE EXCEPTION 'Identity reconciliation required' USING errcode='22023'; END IF;
 PERFORM public.campusfix_issue_credential_internal(p_actor,p_identifier,p_alias,p_hash,p_staff);
END $$;

CREATE OR REPLACE FUNCTION public.consume_college_credential(p_identifier text,p_hash text) RETURNS SETOF public.college_credentials
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 PERFORM pg_advisory_xact_lock(230001);
 RETURN QUERY UPDATE public.college_credentials c SET consumed_at=now() WHERE c.identifier=p_identifier AND c.token_hash=p_hash
 AND c.consumed_at IS NULL AND c.expires_at>now() AND public.college_credential_allowed(c.identifier,c.role,c.login_alias) RETURNING c.*;
END $$;

CREATE OR REPLACE FUNCTION public.finish_college_activation(p_identifier text,p_hash text,p_user uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE credential public.college_credentials; name text; dept text; phone_number text; hostels uuid[];
BEGIN
 PERFORM pg_advisory_xact_lock(230001);
 SELECT * INTO credential FROM public.college_credentials WHERE identifier=p_identifier AND token_hash=p_hash AND consumed_at IS NOT NULL AND expires_at>now() FOR UPDATE;
 IF credential.identifier IS NULL OR NOT public.college_credential_allowed(credential.identifier,credential.role,credential.login_alias)
 OR NOT EXISTS(SELECT 1 FROM auth.users WHERE id=p_user AND email=credential.login_alias)
 OR (credential.user_id IS NOT NULL AND credential.user_id<>p_user)
 THEN RAISE EXCEPTION 'Activation authorization changed; request a new credential' USING errcode='42501'; END IF;
 IF credential.role='staff' THEN
   SELECT full_name,department,phone,hostel_ids INTO name,dept,phone_number,hostels FROM public.staff_invites WHERE email=p_identifier AND active FOR SHARE;
 ELSE SELECT full_name INTO name FROM public.student_admissions WHERE lower(enrollment_number)=p_identifier AND status='approved' FOR SHARE;
 END IF;
 IF name IS NULL THEN RAISE EXCEPTION 'College approval withdrawn' USING errcode='42501'; END IF;
 INSERT INTO public.profiles(id,email,full_name,role,department,phone,roll_number)
 VALUES(p_user,credential.login_alias,name,credential.role,dept,phone_number,CASE WHEN credential.role='student' THEN p_identifier ELSE NULL END)
 ON CONFLICT(id) DO NOTHING;
 -- Recovery never changes role or reactivates a disabled account.
 UPDATE public.profiles SET session_invalid_before=floor(extract(epoch FROM now()))::bigint+1 WHERE id=p_user;
 UPDATE public.college_credentials SET user_id=p_user,full_name=name,department=dept,expires_at=now() WHERE identifier=p_identifier;
 IF credential.role='staff' THEN
   UPDATE public.profiles SET full_name=name,department=dept,phone=phone_number WHERE id=p_user AND role='staff';
   DELETE FROM public.staff_hostels WHERE profile_id=p_user;
   INSERT INTO public.staff_hostels(profile_id,hostel_id) SELECT p_user,unnest(hostels) ON CONFLICT DO NOTHING;
   UPDATE public.staff_invites SET activation_status='ACTIVE',invite_token=NULL,token_expires_at=NULL WHERE email=p_identifier;
 END IF;
 INSERT INTO public.account_audit(actor_id,action,target) VALUES(p_user,'college_activation',p_identifier);
END $$;

CREATE OR REPLACE FUNCTION public.sync_college_staff() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE target uuid;
BEGIN
 SELECT user_id INTO target FROM public.college_credentials WHERE identifier=new.email AND role='staff';
 IF NOT new.active THEN UPDATE public.college_credentials SET expires_at=now() WHERE identifier=new.email AND role='staff'; END IF;
 IF target IS NOT NULL THEN
   UPDATE public.profiles SET active=new.active,department=new.department,full_name=new.full_name,phone=new.phone,
     session_invalid_before=CASE WHEN NOT new.active OR NOT old.active THEN floor(extract(epoch FROM now()))::bigint+1 ELSE session_invalid_before END WHERE id=target AND role='staff';
   DELETE FROM public.staff_hostels WHERE profile_id=target;
   IF new.active THEN INSERT INTO public.staff_hostels(profile_id,hostel_id) SELECT target,unnest(new.hostel_ids) ON CONFLICT DO NOTHING; END IF;
   UPDATE public.complaints SET assigned_staff_id=NULL,last_actor_id=NULL WHERE assigned_staff_id=target
     AND (NOT new.active OR department<>new.department OR (hostel_id IS NOT NULL AND NOT (hostel_id=ANY(new.hostel_ids))));
 END IF;
 RETURN new;
END $$;

CREATE FUNCTION public.invalidate_student_activation() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF new.status<>'approved' OR new.enrollment_number<>old.enrollment_number THEN
   UPDATE public.college_credentials SET expires_at=now() WHERE identifier=lower(old.enrollment_number) AND role='student';
 END IF;
 RETURN new;
END $$;
CREATE TRIGGER invalidate_student_activation AFTER UPDATE ON public.student_admissions FOR EACH ROW EXECUTE FUNCTION public.invalidate_student_activation();

ALTER FUNCTION public.manage_college_account(uuid,text,text,jsonb) RENAME TO campusfix_manage_account_internal;
REVOKE ALL ON FUNCTION public.campusfix_manage_account_internal(uuid,text,text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.manage_college_account(p_actor uuid,p_action text,p_target text,p_data jsonb DEFAULT '{}') RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 PERFORM public.campusfix_manage_account_internal(p_actor,p_action,p_target,p_data);
 IF p_action IN ('activate','deactivate') THEN
   IF p_action='activate' THEN
     UPDATE public.profiles SET session_invalid_before=floor(extract(epoch FROM now()))::bigint+1 WHERE id=p_target::uuid;
   END IF;
   UPDATE public.staff_invites i SET active=(p_action='activate') FROM public.college_credentials c
   WHERE c.user_id=p_target::uuid AND c.role='staff' AND i.email=c.identifier;
 END IF;
END $$;
REVOKE ALL ON FUNCTION public.college_credential_allowed(text,text,text),public.invalidate_student_activation(),public.issue_college_credential(uuid,text,text,text,boolean),public.consume_college_credential(text,text),public.finish_college_activation(text,text,uuid),public.manage_college_account(uuid,text,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.issue_college_credential(uuid,text,text,text,boolean),public.consume_college_credential(text,text),public.finish_college_activation(text,text,uuid),public.manage_college_account(uuid,text,text,jsonb) TO service_role;
COMMIT;

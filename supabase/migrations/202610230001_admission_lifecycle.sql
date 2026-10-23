BEGIN;
ALTER TABLE public.profiles ADD COLUMN session_invalid_before bigint NOT NULL DEFAULT 0;
ALTER TABLE public.profiles ADD COLUMN session_revocation_pending boolean NOT NULL DEFAULT false;
-- Preserve JWT-based RLS, while rejecting tokens issued before a revocation.
CREATE OR REPLACE FUNCTION public.campusfix_profile_id() RETURNS uuid
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE subject text:=auth.jwt()->>'sub'; issuer text:=auth.jwt()->>'iss'; result uuid; issued bigint:=0;
BEGIN
 IF coalesce(auth.jwt()->>'iat','') ~ '^[0-9]{1,12}$' THEN issued:=(auth.jwt()->>'iat')::bigint; END IF;
 IF subject LIKE 'user_%' THEN
   SELECT p.id INTO result FROM public.profiles p WHERE p.active AND p.clerk_user_id=subject AND p.clerk_issuer=issuer AND issued>=p.session_invalid_before;
 ELSIF subject ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' THEN
   SELECT p.id INTO result FROM public.profiles p JOIN auth.users u ON u.id=p.id WHERE p.id=subject::uuid AND p.active AND u.email_confirmed_at IS NOT NULL AND lower(u.email)=p.email AND issued>=p.session_invalid_before;
 END IF;
 RETURN result;
END $$;
-- One deployment owns one college. Existing profiles and every foreign key stay intact.
CREATE TABLE public.institution_settings (
 id boolean PRIMARY KEY DEFAULT true CHECK(id), name text NOT NULL CHECK(length(name) BETWEEN 2 AND 120),
 support_email text NOT NULL DEFAULT '', admission_instructions text NOT NULL DEFAULT 'Use the email recorded by your college. Otherwise request approval with your enrollment number.' CHECK(length(admission_instructions)<=2000)
);
INSERT INTO public.institution_settings(name) VALUES('NIT Patna');
CREATE TABLE public.student_admissions (
 email text PRIMARY KEY CHECK(email=lower(trim(email)) AND length(email)<=254),
 enrollment_number text NOT NULL CHECK(length(enrollment_number) BETWEEN 1 AND 40),
 full_name text NOT NULL CHECK(length(full_name) BETWEEN 1 AND 120),
 status text NOT NULL CHECK(status IN ('pending','approved','rejected')),
 requested_subject text, requested_issuer text, reviewed_by uuid REFERENCES public.profiles(id),
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX student_admissions_enrollment ON public.student_admissions(lower(enrollment_number)) WHERE status='approved';
CREATE INDEX student_admissions_queue ON public.student_admissions(status,created_at,email);
CREATE TABLE public.account_audit (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, actor_id uuid REFERENCES public.profiles(id),
 action text NOT NULL, target text NOT NULL, details jsonb NOT NULL DEFAULT '{}', created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX account_audit_recent ON public.account_audit(created_at DESC,id DESC);
ALTER TABLE public.institution_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_admissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.account_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.institution_settings,public.student_admissions,public.account_audit FROM anon,authenticated;
GRANT ALL ON public.institution_settings,public.student_admissions,public.account_audit TO service_role;
GRANT USAGE,SELECT ON SEQUENCE public.account_audit_id_seq TO service_role;

-- Unexported implementation retained for stable legacy identity linking.
ALTER FUNCTION public.provision_clerk_profile(text,text,text,text,boolean) RENAME TO campusfix_provision_clerk_internal;
REVOKE ALL ON FUNCTION public.campusfix_provision_clerk_internal(text,text,text,text,boolean) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.provision_clerk_profile(p_subject text,p_issuer text,p_email text,p_name text,p_bootstrap_admin boolean DEFAULT false)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE result uuid;
BEGIN
 p_email:=lower(trim(p_email));
 PERFORM pg_advisory_xact_lock(hashtext(p_email));
 IF p_bootstrap_admin THEN RAISE EXCEPTION 'Use operator bootstrap' USING errcode='42501'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE email=p_email)
 AND NOT EXISTS(SELECT 1 FROM public.staff_invites WHERE email=p_email AND active)
 AND NOT EXISTS(SELECT 1 FROM public.student_admissions WHERE email=p_email AND status='approved')
 THEN RAISE EXCEPTION 'College approval required' USING errcode='P0403'; END IF;
 result:=public.campusfix_provision_clerk_internal(p_subject,p_issuer,p_email,p_name,false);
 UPDATE public.profiles p SET roll_number=a.enrollment_number FROM public.student_admissions a
 WHERE p.id=result AND p.role='student' AND a.email=p_email AND a.status='approved' AND p.roll_number IS NULL;
 RETURN result;
END $$;
-- The retired provider cannot create an unapproved account or silently grant an admin.
ALTER FUNCTION public.provision_verified_profile(uuid,boolean) RENAME TO campusfix_provision_legacy_internal;
REVOKE ALL ON FUNCTION public.campusfix_provision_legacy_internal(uuid,boolean) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.provision_verified_profile(p_user_id uuid,p_bootstrap_admin boolean DEFAULT false) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE address text;
BEGIN
 SELECT lower(email) INTO address FROM auth.users WHERE id=p_user_id AND email_confirmed_at IS NOT NULL;
 IF address IS NULL OR p_bootstrap_admin THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
 PERFORM pg_advisory_xact_lock(hashtext(address));
 IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=p_user_id)
 AND NOT EXISTS(SELECT 1 FROM public.staff_invites WHERE email=address AND active)
 AND NOT EXISTS(SELECT 1 FROM public.student_admissions WHERE email=address AND status='approved')
 THEN RAISE EXCEPTION 'College approval required' USING errcode='P0403'; END IF;
 RETURN public.campusfix_provision_legacy_internal(p_user_id,false);
END $$;

CREATE FUNCTION public.bootstrap_college_admin(p_subject text,p_issuer text,p_email text,p_name text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE result uuid;
BEGIN
 PERFORM pg_advisory_xact_lock(230001);
 -- Disabled forever after any administrator has existed, including disabled administrators.
 IF EXISTS(SELECT 1 FROM public.profiles WHERE role='admin') OR EXISTS(SELECT 1 FROM public.account_audit WHERE action='bootstrap')
 THEN RAISE EXCEPTION 'Bootstrap is closed' USING errcode='42501'; END IF;
 result:=public.campusfix_provision_clerk_internal(p_subject,p_issuer,p_email,p_name,true);
 INSERT INTO public.account_audit(actor_id,action,target) VALUES(result,'bootstrap',result::text);
 RETURN result;
END $$;

CREATE FUNCTION public.request_student_admission(p_subject text,p_issuer text,p_email text,p_name text,p_enrollment text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE existing public.student_admissions;
BEGIN
 p_email:=lower(trim(p_email));
 PERFORM pg_advisory_xact_lock(hashtext(p_email));
 SELECT * INTO existing FROM public.student_admissions WHERE email=p_email FOR UPDATE;
 IF existing.status IN ('approved','rejected') THEN RETURN; END IF;
 IF existing.updated_at>now()-interval '1 minute' THEN RAISE EXCEPTION 'Wait before updating your request' USING errcode='P0429'; END IF;
 INSERT INTO public.student_admissions(email,enrollment_number,full_name,status,requested_subject,requested_issuer)
 VALUES(p_email,p_enrollment,p_name,'pending',p_subject,p_issuer)
 ON CONFLICT(email) DO UPDATE SET enrollment_number=excluded.enrollment_number,full_name=excluded.full_name,
 requested_subject=excluded.requested_subject,requested_issuer=excluded.requested_issuer,updated_at=now();
END $$;

CREATE FUNCTION public.manage_college_account(p_actor uuid,p_action text,p_target text,p_data jsonb DEFAULT '{}') RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE target_profile public.profiles; row_data jsonb; approved boolean;
BEGIN
 -- Serialize all role/status changes, bootstrap and the last-admin invariant.
 PERFORM pg_advisory_xact_lock(230001);
 IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=p_actor AND active AND role='admin')
 THEN RAISE EXCEPTION 'Administrator access required' USING errcode='42501'; END IF;
 IF p_action IN ('activate','deactivate','grant_admin','remove_admin') THEN
   SELECT * INTO target_profile FROM public.profiles WHERE id=p_target::uuid FOR UPDATE;
   IF target_profile.id IS NULL THEN RAISE EXCEPTION 'Account missing' USING errcode='22023'; END IF;
   IF p_action='activate' AND target_profile.session_revocation_pending THEN RAISE EXCEPTION 'Retry session revocation before reactivation' USING errcode='42501'; END IF;
   IF target_profile.id=p_actor AND p_action IN ('deactivate','remove_admin') THEN RAISE EXCEPTION 'Another administrator must change your access' USING errcode='42501'; END IF;
   IF target_profile.role='admin' AND target_profile.active AND p_action IN ('deactivate','remove_admin')
   AND (SELECT count(*) FROM public.profiles WHERE role='admin' AND active)<=1 THEN RAISE EXCEPTION 'Keep an active administrator' USING errcode='42501'; END IF;
   IF p_action='grant_admin' AND (NOT target_profile.active OR target_profile.role='staff') THEN RAISE EXCEPTION 'Select an active student account; staff responsibilities must remain separate' USING errcode='22023'; END IF;
   UPDATE public.profiles SET active=CASE WHEN p_action='activate' THEN true WHEN p_action='deactivate' THEN false ELSE active END,
     role=CASE WHEN p_action='grant_admin' THEN 'admin' WHEN p_action='remove_admin' THEN 'student' ELSE role END,
     session_invalid_before=CASE WHEN p_action='deactivate' THEN floor(extract(epoch FROM now()))::bigint+1 ELSE session_invalid_before END,
     session_revocation_pending=CASE WHEN p_action='deactivate' THEN clerk_user_id IS NOT NULL ELSE session_revocation_pending END,
     updated_at=now() WHERE id=target_profile.id;
   IF target_profile.role='staff' AND p_action IN ('activate','deactivate') THEN
     UPDATE public.staff_invites SET active=(p_action='activate') WHERE email=target_profile.email;
   END IF;
 ELSIF p_action IN ('approve','reject') THEN
   UPDATE public.student_admissions SET status=CASE WHEN p_action='approve' THEN 'approved' ELSE 'rejected' END,reviewed_by=p_actor,updated_at=now() WHERE email=p_target;
   IF NOT FOUND THEN RAISE EXCEPTION 'Request missing' USING errcode='22023'; END IF;
 ELSIF p_action='import' THEN
   IF jsonb_typeof(p_data->'rows') IS DISTINCT FROM 'array' OR jsonb_array_length(p_data->'rows') NOT BETWEEN 1 AND 500 THEN RAISE EXCEPTION 'Invalid roster batch' USING errcode='22023'; END IF;
   FOR row_data IN SELECT * FROM jsonb_array_elements(p_data->'rows') LOOP
     INSERT INTO public.student_admissions(email,enrollment_number,full_name,status,reviewed_by)
     VALUES(lower(trim(row_data->>'email')),trim(row_data->>'enrollment'),trim(row_data->>'name'),'approved',p_actor)
     ON CONFLICT(email) DO UPDATE SET enrollment_number=excluded.enrollment_number,full_name=excluded.full_name,status='approved',reviewed_by=p_actor,updated_at=now();
   END LOOP;
 ELSIF p_action='institution' THEN
   UPDATE public.institution_settings SET name=p_data->>'name',support_email=p_data->>'support_email',admission_instructions=p_data->>'admission_instructions' WHERE id;
 ELSE RAISE EXCEPTION 'Unknown account action' USING errcode='22023';
 END IF;
 INSERT INTO public.account_audit(actor_id,action,target,details) VALUES(p_actor,p_action,p_target,
 CASE WHEN p_action='import' THEN jsonb_build_object('count',jsonb_array_length(p_data->'rows')) ELSE '{}'::jsonb END);
END $$;

CREATE FUNCTION public.manage_college_staff(p_actor uuid,p_email text,p_full_name text,p_department text,p_phone text,p_hostel_ids uuid[],p_active boolean DEFAULT true) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE result jsonb;
BEGIN
 PERFORM pg_advisory_xact_lock(230001);
 IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=p_actor AND active AND role='admin') THEN RAISE EXCEPTION 'Administrator required' USING errcode='42501'; END IF;
 p_email:=lower(trim(p_email));
 IF p_active THEN
   IF EXISTS(SELECT 1 FROM public.profiles WHERE email=p_email AND session_revocation_pending) THEN RAISE EXCEPTION 'Retry session revocation first' USING errcode='42501'; END IF;
   result:=to_jsonb(public.upsert_staff(p_email,p_full_name,p_department,p_phone,true,true,p_hostel_ids,false));
 ELSE
   UPDATE public.profiles SET active=false,session_invalid_before=floor(extract(epoch FROM now()))::bigint+1,session_revocation_pending=clerk_user_id IS NOT NULL,updated_at=now() WHERE email=p_email AND role='staff';
   UPDATE public.staff_invites SET active=false WHERE email=p_email;
   result:=jsonb_build_object('email',p_email,'active',false);
 END IF;
 INSERT INTO public.account_audit(actor_id,action,target,details) VALUES(p_actor,CASE WHEN p_active THEN 'staff_save' ELSE 'staff_revoke' END,p_email,jsonb_build_object('department',p_department,'hostel_ids',p_hostel_ids));
 RETURN result;
END $$;

REVOKE ALL ON FUNCTION public.provision_clerk_profile(text,text,text,text,boolean),public.provision_verified_profile(uuid,boolean),public.bootstrap_college_admin(text,text,text,text),public.request_student_admission(text,text,text,text,text),public.manage_college_account(uuid,text,text,jsonb),public.manage_college_staff(uuid,text,text,text,text,uuid[],boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.provision_clerk_profile(text,text,text,text,boolean),public.provision_verified_profile(uuid,boolean),public.bootstrap_college_admin(text,text,text,text),public.request_student_admission(text,text,text,text,text),public.manage_college_account(uuid,text,text,jsonb),public.manage_college_staff(uuid,text,text,text,text,uuid[],boolean) TO service_role;
COMMIT;


BEGIN;
CREATE TABLE public.college_credentials (
 identifier text PRIMARY KEY CHECK(length(identifier) BETWEEN 1 AND 254), login_alias text NOT NULL UNIQUE,
 full_name text NOT NULL, role text NOT NULL CHECK(role IN ('student','staff')), department text,
 token_hash text NOT NULL CHECK(length(token_hash)=64), expires_at timestamptz NOT NULL,
 consumed_at timestamptz, user_id uuid REFERENCES public.profiles(id), issued_by uuid NOT NULL REFERENCES public.profiles(id),
 CHECK(role<>'staff' OR department IS NOT NULL)
);
CREATE TABLE public.auth_attempts (key text PRIMARY KEY, window_start timestamptz NOT NULL DEFAULT now(), attempts integer NOT NULL DEFAULT 1);
ALTER TABLE public.college_credentials ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.auth_attempts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.college_credentials,public.auth_attempts FROM PUBLIC,anon,authenticated;
GRANT ALL ON public.college_credentials,public.auth_attempts TO service_role;
CREATE FUNCTION public.college_auth_attempt(p_key text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE n integer;
BEGIN
 DELETE FROM public.auth_attempts WHERE window_start<now()-interval '1 day';
 INSERT INTO public.auth_attempts(key) VALUES(p_key) ON CONFLICT(key) DO UPDATE SET
 attempts=CASE WHEN public.auth_attempts.window_start<now()-interval '15 minutes' THEN 1 ELSE public.auth_attempts.attempts+1 END,
 window_start=CASE WHEN public.auth_attempts.window_start<now()-interval '15 minutes' THEN now() ELSE public.auth_attempts.window_start END RETURNING attempts INTO n;
 RETURN n<=CASE WHEN p_key='college:global' THEN 300 ELSE 10 END;
END $$;
CREATE FUNCTION public.issue_college_credential(p_actor uuid,p_identifier text,p_alias text,p_hash text,p_staff boolean DEFAULT false) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE name text; dept text;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=p_actor AND active AND role='admin') THEN RAISE EXCEPTION 'Administrator required' USING errcode='42501'; END IF;
 IF p_staff THEN SELECT full_name,department INTO name,dept FROM public.staff_invites WHERE email=p_identifier AND active;
 ELSE SELECT full_name INTO name FROM public.student_admissions WHERE lower(enrollment_number)=p_identifier AND status='approved'; END IF;
 IF name IS NULL THEN RAISE EXCEPTION 'Approved roster or staff invitation required' USING errcode='22023'; END IF;
 IF NOT p_staff AND EXISTS(SELECT 1 FROM public.profiles WHERE lower(roll_number)=p_identifier AND email<>p_alias) THEN RAISE EXCEPTION 'Existing identity requires operator cutover, not a duplicate account' USING errcode='22023'; END IF;
 INSERT INTO public.college_credentials(identifier,login_alias,full_name,role,department,token_hash,expires_at,issued_by)
 VALUES(p_identifier,p_alias,name,CASE WHEN p_staff THEN 'staff' ELSE 'student' END,dept,p_hash,now()+interval '48 hours',p_actor)
 ON CONFLICT(identifier) DO UPDATE SET token_hash=p_hash,expires_at=now()+interval '48 hours',consumed_at=NULL,issued_by=p_actor;
 INSERT INTO public.account_audit(actor_id,action,target) VALUES(p_actor,'issue_activation_or_recovery',p_identifier);
END $$;
CREATE FUNCTION public.consume_college_credential(p_identifier text,p_hash text) RETURNS SETOF public.college_credentials
LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
 UPDATE public.college_credentials SET consumed_at=now() WHERE identifier=p_identifier AND token_hash=p_hash AND consumed_at IS NULL AND expires_at>now() RETURNING *
$$;
CREATE FUNCTION public.finish_college_activation(p_identifier text,p_hash text,p_user uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE credential public.college_credentials;
BEGIN
 SELECT * INTO credential FROM public.college_credentials WHERE identifier=p_identifier AND token_hash=p_hash AND consumed_at IS NOT NULL FOR UPDATE;
 IF credential.identifier IS NULL OR NOT EXISTS(SELECT 1 FROM auth.users WHERE id=p_user AND email=credential.login_alias) THEN RAISE EXCEPTION 'Invalid identity' USING errcode='42501'; END IF;
 IF credential.user_id IS NOT NULL AND credential.user_id<>p_user THEN RAISE EXCEPTION 'Identity mismatch' USING errcode='42501'; END IF;
 INSERT INTO public.profiles(id,email,full_name,role,department,roll_number) VALUES(p_user,credential.login_alias,credential.full_name,credential.role,credential.department,CASE WHEN credential.role='student' THEN p_identifier ELSE NULL END)
 ON CONFLICT(id) DO NOTHING;
 UPDATE public.profiles SET session_invalid_before=floor(extract(epoch FROM now()))::bigint+1 WHERE id=p_user;
 UPDATE public.college_credentials SET user_id=p_user WHERE identifier=p_identifier;
 IF credential.role='staff' THEN
 INSERT INTO public.staff_hostels(profile_id,hostel_id) SELECT p_user,unnest(hostel_ids) FROM public.staff_invites WHERE email=p_identifier ON CONFLICT DO NOTHING;
 END IF;
 INSERT INTO public.account_audit(actor_id,action,target) VALUES(p_user,'college_activation',p_identifier);
END $$;
REVOKE ALL ON FUNCTION public.college_auth_attempt(text),public.issue_college_credential(uuid,text,text,text,boolean),public.consume_college_credential(text,text),public.finish_college_activation(text,text,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.college_auth_attempt(text),public.issue_college_credential(uuid,text,text,text,boolean),public.consume_college_credential(text,text),public.finish_college_activation(text,text,uuid) TO service_role;
COMMIT;

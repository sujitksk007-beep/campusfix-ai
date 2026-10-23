BEGIN;
-- Institutional ownership replaces enrollment approval. Historical roster rows stay intact.
CREATE TABLE public.student_identity_verifications (
 user_id uuid PRIMARY KEY REFERENCES auth.users(id), email text NOT NULL,
 method text NOT NULL CHECK(method IN ('google_workspace','email_link')),
 provider_subject text, verified_at timestamptz NOT NULL DEFAULT now(),
 onboarding_complete boolean NOT NULL DEFAULT false
);
ALTER TABLE public.student_identity_verifications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.student_identity_verifications FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE ON public.student_identity_verifications TO service_role;

CREATE OR REPLACE FUNCTION public.nitp_student_eligible(p_email text) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT p_email=lower(trim(p_email)) AND p_email ~ '^[a-z0-9!#$%&''*+/=?^_`{|}~-]+([.][a-z0-9!#$%&''*+/=?^_`{|}~-]+)*@nitp[.]ac[.]in$'
$$;

CREATE FUNCTION public.student_identity_verified(p_user uuid,p_complete boolean DEFAULT true) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM public.student_identity_verifications v JOIN auth.users u ON u.id=v.user_id
 WHERE v.user_id=p_user AND v.email=lower(u.email) AND u.email_confirmed_at IS NOT NULL
 AND public.nitp_student_eligible(v.email) AND (NOT p_complete OR v.onboarding_complete))
$$;

-- Only trusted server code calls this after a successful single-use verifyOtp exchange.
-- email_confirmed_at by itself is insufficient, particularly on auto-confirm projects.
CREATE FUNCTION public.record_student_email_verification(p_user uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE address text;
BEGIN
 SELECT lower(email) INTO address FROM auth.users WHERE id=p_user AND email_confirmed_at IS NOT NULL;
 IF address IS NULL OR NOT public.nitp_student_eligible(address) THEN RAISE EXCEPTION 'Verified college email required' USING errcode='42501'; END IF;
 INSERT INTO public.student_identity_verifications(user_id,email,method) VALUES(p_user,address,'email_link')
 ON CONFLICT(user_id) DO UPDATE SET email=excluded.email,method='email_link',provider_subject=NULL,verified_at=now(),
 onboarding_complete=CASE WHEN student_identity_verifications.email=excluded.email THEN student_identity_verifications.onboarding_complete ELSE false END;
END $$;

CREATE OR REPLACE FUNCTION public.provision_verified_profile(p_user_id uuid,p_bootstrap_admin boolean DEFAULT false) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE address text; existing public.profiles; subject text; display_name text; password_exists boolean;
BEGIN
 IF p_bootstrap_admin THEN RAISE EXCEPTION 'Public bootstrap disabled' USING errcode='42501'; END IF;
 SELECT lower(email),coalesce(to_jsonb(u)->>'encrypted_password','')<>'' INTO address,password_exists FROM auth.users u WHERE id=p_user_id AND email_confirmed_at IS NOT NULL;
 IF address IS NULL THEN RAISE EXCEPTION 'Verified identity required' USING errcode='42501'; END IF;
 PERFORM pg_advisory_xact_lock(hashtext(address));
 SELECT * INTO existing FROM public.profiles WHERE id=p_user_id FOR UPDATE;
 IF existing.id IS NOT NULL AND (NOT existing.active OR existing.email<>address) THEN RAISE EXCEPTION 'Account unavailable or identity linking required' USING errcode='42501'; END IF;
 IF existing.id IS NOT NULL AND existing.role IN ('admin','staff') THEN RETURN existing.id; END IF;
 IF NOT public.nitp_student_eligible(address) OR EXISTS(SELECT 1 FROM public.staff_invites WHERE email=address) THEN RAISE EXCEPTION 'College identity required; staff use invitation' USING errcode='42501'; END IF;
 -- auth.identities is provider-owned, unlike user-editable raw_user_meta_data.
 SELECT identity_data->>'sub',identity_data->>'name' INTO subject,display_name FROM auth.identities
 WHERE user_id=p_user_id AND provider='google' AND identity_data->>'email'=address
 AND identity_data->'email_verified'='true'::jsonb AND identity_data->>'iss'='https://accounts.google.com'
 AND identity_data#>>'{custom_claims,hd}'='nitp.ac.in' AND length(identity_data->>'sub')>0 LIMIT 1;
 IF subject IS NOT NULL THEN
  INSERT INTO public.student_identity_verifications(user_id,email,method,provider_subject,onboarding_complete)
  VALUES(p_user_id,address,'google_workspace',subject,password_exists)
  ON CONFLICT(user_id) DO UPDATE SET email=excluded.email,method=excluded.method,provider_subject=excluded.provider_subject,verified_at=now(),
  onboarding_complete=CASE WHEN student_identity_verifications.email=excluded.email THEN student_identity_verifications.onboarding_complete OR password_exists ELSE password_exists END;
 END IF;
 IF NOT public.student_identity_verified(p_user_id,false) THEN RAISE EXCEPTION 'Verify institutional identity first' USING errcode='42501'; END IF;
 IF password_exists THEN UPDATE public.student_identity_verifications SET onboarding_complete=true WHERE user_id=p_user_id; END IF;
 IF existing.id IS NOT NULL THEN RETURN existing.id; END IF;
 INSERT INTO public.profiles(id,email,full_name,role,active)
 VALUES(p_user_id,address,left(coalesce(nullif(trim(display_name),''),split_part(address,'@',1)),120),'student',true);
 RETURN p_user_id;
END $$;

CREATE FUNCTION public.complete_student_onboarding(p_user uuid,p_skip boolean DEFAULT false) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NOT public.student_identity_verified(p_user,false) OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=p_user AND role='student' AND active) THEN RAISE EXCEPTION 'Verified active student required' USING errcode='42501'; END IF;
 IF p_skip OR NOT EXISTS(SELECT 1 FROM auth.users u WHERE id=p_user AND coalesce(to_jsonb(u)->>'encrypted_password','')<>'') THEN RAISE EXCEPTION 'Provider password enrollment required' USING errcode='42501'; END IF;
 UPDATE public.student_identity_verifications SET onboarding_complete=true WHERE user_id=p_user;
END $$;

CREATE OR REPLACE FUNCTION public.campusfix_identity_base() RETURNS uuid
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE subject text:=auth.jwt()->>'sub'; result uuid; issued bigint:=0;
BEGIN
 IF coalesce(auth.jwt()->>'iat','') ~ '^[0-9]{1,12}$' THEN issued:=(auth.jwt()->>'iat')::bigint; END IF;
 IF subject ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' THEN
 SELECT p.id INTO result FROM public.profiles p JOIN auth.users u ON u.id=p.id
 WHERE p.id=subject::uuid AND p.active AND u.email_confirmed_at IS NOT NULL AND lower(u.email)=p.email AND issued>=p.session_invalid_before
 AND (p.role<>'student' OR public.student_identity_verified(p.id,true));
 END IF;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.student_identity_verified(uuid,boolean),public.record_student_email_verification(uuid),public.complete_student_onboarding(uuid,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.student_identity_verified(uuid,boolean),public.record_student_email_verification(uuid),public.complete_student_onboarding(uuid,boolean) TO service_role;
CREATE FUNCTION public.student_password_status(p_user uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM auth.users u WHERE id=p_user AND coalesce(to_jsonb(u)->>'encrypted_password','')<>'')
$$;
REVOKE ALL ON FUNCTION public.student_password_status(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.student_password_status(uuid) TO service_role;
COMMIT;

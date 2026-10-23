BEGIN;
-- A refreshed JWT has a new iat but belongs to the original login session.
-- Read the documented auth.sessions relation; never mutate provider-owned rows.
CREATE FUNCTION public.college_session_valid(p_user uuid,p_session text) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF p_session IS NULL OR p_session !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' THEN RETURN false; END IF;
 RETURN EXISTS(SELECT 1 FROM auth.sessions s JOIN public.profiles p ON p.id=s.user_id
   WHERE s.id=p_session::uuid AND p.id=p_user AND p.active AND s.created_at>=to_timestamp(p.session_invalid_before));
END $$;
CREATE FUNCTION public.campusfix_identity_base() RETURNS uuid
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
CREATE OR REPLACE FUNCTION public.campusfix_profile_id() RETURNS uuid
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE result uuid; subject text:=auth.jwt()->>'sub'; session text:=auth.jwt()->>'session_id';
BEGIN
 result:=public.campusfix_identity_base();
 IF result IS NULL THEN RETURN NULL; END IF;
 IF subject NOT LIKE 'user_%' AND (session IS NOT NULL OR EXISTS(SELECT 1 FROM public.profiles WHERE id=result AND (session_invalid_before>0 OR email LIKE '%@login.campusfix.invalid')))
 AND NOT public.college_session_valid(result,session) THEN RETURN NULL; END IF;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.college_session_valid(uuid,text),public.campusfix_identity_base() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.college_session_valid(uuid,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.campusfix_profile_id() TO authenticated,service_role;
REVOKE ALL ON FUNCTION public.campusfix_profile_id() FROM PUBLIC,anon;
COMMIT;

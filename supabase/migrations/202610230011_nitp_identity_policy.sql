BEGIN;
-- Preserve every profile, Auth identity and complaint. Eligibility changes access only.
CREATE FUNCTION public.nitp_student_eligible(p_email text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT p_email=lower(trim(p_email)) AND p_email ~ '^[a-z0-9!#$%&''*+/=?^_`{|}~-]+([.][a-z0-9!#$%&''*+/=?^_`{|}~-]+)*@nitp[.]ac[.]in$'
 AND EXISTS(SELECT 1 FROM public.student_admissions a WHERE a.email=p_email AND a.status='approved')
$$;
CREATE OR REPLACE FUNCTION public.campusfix_identity_base() RETURNS uuid
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE subject text:=auth.jwt()->>'sub'; result uuid; issued bigint:=0;
BEGIN
 IF coalesce(auth.jwt()->>'iat','') ~ '^[0-9]{1,12}$' THEN issued:=(auth.jwt()->>'iat')::bigint; END IF;
 -- Supabase is the only active provider. Old Clerk mappings remain as historical data.
 IF subject ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' THEN
 SELECT p.id INTO result FROM public.profiles p JOIN auth.users u ON u.id=p.id
 WHERE p.id=subject::uuid AND p.active AND u.email_confirmed_at IS NOT NULL
 AND lower(u.email)=p.email AND issued>=p.session_invalid_before
 AND (p.role<>'student' OR public.nitp_student_eligible(p.email));
 END IF;
 RETURN result;
END $$;
CREATE OR REPLACE FUNCTION public.provision_verified_profile(p_user_id uuid,p_bootstrap_admin boolean DEFAULT false) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE address text; existing public.profiles; admission public.student_admissions;
BEGIN
 IF p_bootstrap_admin THEN RAISE EXCEPTION 'Public bootstrap is disabled' USING errcode='42501'; END IF;
 SELECT lower(email) INTO address FROM auth.users WHERE id=p_user_id AND email_confirmed_at IS NOT NULL;
 IF address IS NULL THEN RAISE EXCEPTION 'Verify email ownership' USING errcode='42501'; END IF;
 PERFORM pg_advisory_xact_lock(hashtext(address));
 SELECT * INTO existing FROM public.profiles WHERE id=p_user_id FOR UPDATE;
 IF existing.id IS NOT NULL THEN
   IF NOT existing.active OR existing.email<>address OR (existing.role='student' AND NOT public.nitp_student_eligible(address)) THEN
     RAISE EXCEPTION 'Account is not eligible' USING errcode='42501';
   END IF;
   RETURN existing.id;
 END IF;
 -- Staff are finalized only through a consumed administrator-issued credential.
 IF EXISTS(SELECT 1 FROM public.staff_invites WHERE email=address) OR NOT public.nitp_student_eligible(address) THEN
   RAISE EXCEPTION 'Approved current student enrollment required' USING errcode='42501';
 END IF;
 SELECT * INTO admission FROM public.student_admissions WHERE email=address AND status='approved' FOR SHARE;
 INSERT INTO public.profiles(id,email,full_name,role,roll_number,active)
 VALUES(p_user_id,address,admission.full_name,'student',admission.enrollment_number,true);
 RETURN p_user_id;
END $$;
-- Retire the unverified student alias path. Staff invitations use their real email.
CREATE OR REPLACE FUNCTION public.college_credential_allowed(p_identifier text,p_role text,p_alias text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT p_role='staff' AND p_identifier=p_alias AND p_alias=lower(trim(p_alias))
 AND EXISTS(SELECT 1 FROM public.staff_invites WHERE email=p_identifier AND active)
 AND NOT EXISTS(SELECT 1 FROM public.profiles WHERE email=p_alias AND (NOT active OR role<>'staff'))
$$;
CREATE OR REPLACE FUNCTION public.finish_college_activation(p_identifier text,p_hash text,p_user uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE credential public.college_credentials; invitation public.staff_invites;
BEGIN
 PERFORM pg_advisory_xact_lock(230001);
 SELECT * INTO credential FROM public.college_credentials WHERE identifier=p_identifier AND token_hash=p_hash AND consumed_at IS NOT NULL AND expires_at>now() FOR UPDATE;
 IF credential.identifier IS NULL OR NOT public.college_credential_allowed(credential.identifier,credential.role,credential.login_alias)
 OR NOT EXISTS(SELECT 1 FROM auth.users WHERE id=p_user AND lower(email)=credential.login_alias AND email_confirmed_at IS NOT NULL)
 OR (credential.user_id IS NOT NULL AND credential.user_id<>p_user)
 THEN RAISE EXCEPTION 'Invitation invalid or withdrawn' USING errcode='42501'; END IF;
 SELECT * INTO invitation FROM public.staff_invites WHERE email=p_identifier AND active FOR SHARE;
 INSERT INTO public.profiles(id,email,full_name,role,department,phone,active)
 VALUES(p_user,credential.login_alias,invitation.full_name,'staff',invitation.department,invitation.phone,true)
 ON CONFLICT(id) DO NOTHING;
 IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=p_user AND email=p_identifier AND role='staff' AND active) THEN
   RAISE EXCEPTION 'Identity reconciliation required' USING errcode='42501';
 END IF;
 UPDATE public.profiles SET full_name=invitation.full_name,department=invitation.department,phone=invitation.phone,
 session_invalid_before=floor(extract(epoch FROM now()))::bigint+1 WHERE id=p_user;
 UPDATE public.college_credentials SET user_id=p_user,expires_at=now() WHERE identifier=p_identifier;
 DELETE FROM public.staff_hostels WHERE profile_id=p_user;
 INSERT INTO public.staff_hostels(profile_id,hostel_id) SELECT p_user,unnest(invitation.hostel_ids) ON CONFLICT DO NOTHING;
 UPDATE public.staff_invites SET activation_status='ACTIVE',invite_token=NULL,token_expires_at=NULL WHERE email=p_identifier;
 INSERT INTO public.account_audit(actor_id,action,target) VALUES(p_user,'staff_invitation_accepted',p_identifier);
END $$;
-- Restrict legacy provider provisioning/bootstrap paths without deleting mappings.
REVOKE EXECUTE ON FUNCTION public.provision_clerk_profile(text,text,text,text,boolean),public.bootstrap_college_admin(text,text,text,text),public.college_bootstrap_admin(uuid,text) FROM service_role;
REVOKE ALL ON FUNCTION public.nitp_student_eligible(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.nitp_student_eligible(text) TO service_role;

-- Authorized linking preserves the UUID. Auth's verified email-change flow must finish first.
CREATE FUNCTION public.link_verified_nitp_student(p_actor uuid,p_user uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE address text;
BEGIN
 PERFORM pg_advisory_xact_lock(230001);
 IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=p_actor AND role='admin' AND active) THEN RAISE EXCEPTION 'Administrator required' USING errcode='42501'; END IF;
 SELECT lower(email) INTO address FROM auth.users WHERE id=p_user AND email_confirmed_at IS NOT NULL;
 IF address IS NULL OR NOT public.nitp_student_eligible(address) THEN RAISE EXCEPTION 'Verified approved NIT Patna address required' USING errcode='42501'; END IF;
 UPDATE public.profiles SET email=address,session_invalid_before=floor(extract(epoch FROM now()))::bigint+1
 WHERE id=p_user AND role='student' AND active;
 IF NOT FOUND THEN RAISE EXCEPTION 'Existing active student required' USING errcode='42501'; END IF;
 INSERT INTO public.account_audit(actor_id,action,target) VALUES(p_actor,'verified_student_relink',p_user::text);
END $$;
REVOKE ALL ON FUNCTION public.link_verified_nitp_student(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.link_verified_nitp_student(uuid,uuid) TO service_role;
UPDATE public.institution_settings SET name='National Institute of Technology Patna' WHERE id;
COMMIT;

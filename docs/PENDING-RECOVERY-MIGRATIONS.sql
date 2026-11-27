-- Reviewed against hosted ledger ending 202610220001. Apply only after current backup and approval.
-- Each migration and its ledger entry commit together; do not rerun applied blocks.

-- 202610230001_admission_lifecycle.sql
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
INSERT INTO supabase_migrations.schema_migrations(version,name,statements) VALUES ('202610230001','admission_lifecycle',ARRAY[]::text[]);
COMMIT;

-- 202610230002_zero_cost.sql
-- Additive; never reset a populated deployment. One institution per project.
BEGIN;
CREATE TABLE public.storage_policy (
 id boolean PRIMARY KEY DEFAULT true CHECK(id), budget_bytes bigint NOT NULL DEFAULT 700000000 CHECK(budget_bytes BETWEEN 512000 AND 750000000),
 max_photo_bytes integer NOT NULL DEFAULT 512000 CHECK(max_photo_bytes BETWEEN 10000 AND 512000),
 warning_percent integer NOT NULL DEFAULT 70 CHECK(warning_percent BETWEEN 1 AND 89),
 critical_percent integer NOT NULL DEFAULT 90 CHECK(critical_percent BETWEEN 90 AND 99),
 grace_hours integer NOT NULL DEFAULT 0 CHECK(grace_hours BETWEEN 0 AND 168),
 reconciled boolean NOT NULL DEFAULT false
);
INSERT INTO public.storage_policy(id,reconciled) SELECT true,NOT EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='complaint-evidence');
ALTER TABLE public.storage_policy ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.storage_policy FROM PUBLIC,anon,authenticated;
GRANT ALL ON public.storage_policy TO service_role;

CREATE TABLE public.evidence_cleanup (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), complaint_id uuid REFERENCES public.complaints(id), storage_path text NOT NULL UNIQUE,
 byte_size bigint NOT NULL DEFAULT 0, due_at timestamptz NOT NULL DEFAULT now(), lease_until timestamptz,
 attempts integer NOT NULL DEFAULT 0, last_error text, deleted_at timestamptz, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX evidence_cleanup_due ON public.evidence_cleanup(due_at) WHERE deleted_at IS NULL;
ALTER TABLE public.evidence_cleanup ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.evidence_cleanup FROM PUBLIC,anon,authenticated;
GRANT ALL ON public.evidence_cleanup TO service_role;

CREATE FUNCTION public.reserve_evidence(p_owner uuid,p_path text,p_type text,p_bytes integer) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE policy public.storage_policy; used bigint;
BEGIN
 SELECT * INTO policy FROM public.storage_policy WHERE id FOR UPDATE;
 IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=p_owner AND active AND role='student') THEN RAISE EXCEPTION 'Student required' USING errcode='42501'; END IF;
 IF NOT policy.reconciled THEN RAISE EXCEPTION 'Storage reconciliation required' USING errcode='P0507'; END IF;
 IF p_bytes<1 OR p_bytes>policy.max_photo_bytes OR split_part(p_path,'/',1)<>p_owner::text THEN RAISE EXCEPTION 'Invalid upload' USING errcode='22023'; END IF;
 IF (SELECT count(*) FROM public.complaint_attachments WHERE owner_id=p_owner AND created_at>now()-interval '10 minutes')>=5 THEN RAISE EXCEPTION 'Upload rate limit' USING errcode='P0429'; END IF;
 SELECT coalesce(sum(byte_size),0) INTO used FROM public.complaint_attachments;
 IF used+p_bytes>policy.budget_bytes THEN RAISE EXCEPTION 'Photo capacity exhausted' USING errcode='P0507'; END IF;
 INSERT INTO public.complaint_attachments(owner_id,storage_path,content_type,byte_size) VALUES(p_owner,p_path,p_type,p_bytes);
END $$;

CREATE FUNCTION public.schedule_verified_evidence() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF new.status='verified' AND new.image_path IS NOT NULL THEN
 INSERT INTO public.evidence_cleanup(complaint_id,storage_path,byte_size,due_at)
 SELECT new.id,new.image_path,coalesce((SELECT byte_size FROM public.complaint_attachments WHERE storage_path=new.image_path),0),
 now()+make_interval(hours=>(SELECT grace_hours FROM public.storage_policy WHERE id))
 ON CONFLICT(storage_path) DO NOTHING;
 END IF;
 IF old.status='verified' AND new.status<>'verified' AND EXISTS(SELECT 1 FROM public.evidence_cleanup WHERE complaint_id=new.id AND lease_until>now() AND deleted_at IS NULL)
 THEN RAISE EXCEPTION 'Evidence cleanup in progress; retry shortly' USING errcode='40001'; END IF;
 RETURN new;
END $$;
CREATE TRIGGER schedule_verified_evidence AFTER UPDATE OF status ON public.complaints FOR EACH ROW EXECUTE FUNCTION public.schedule_verified_evidence();
INSERT INTO public.evidence_cleanup(complaint_id,storage_path,byte_size)
 SELECT c.id,c.image_path,coalesce(a.byte_size,0) FROM public.complaints c LEFT JOIN public.complaint_attachments a ON a.storage_path=c.image_path WHERE c.status='verified' AND c.image_path IS NOT NULL ON CONFLICT DO NOTHING;

CREATE FUNCTION public.claim_verified_evidence() RETURNS SETOF public.evidence_cleanup LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 RETURN QUERY UPDATE public.evidence_cleanup j SET lease_until=now()+interval '5 minutes',attempts=j.attempts+1
 WHERE j.id IN (SELECT q.id FROM public.evidence_cleanup q JOIN public.complaints c ON c.id=q.complaint_id
 WHERE q.deleted_at IS NULL AND q.due_at<=now() AND (q.lease_until IS NULL OR q.lease_until<now()) AND c.status='verified' AND c.image_path=q.storage_path
 ORDER BY q.due_at LIMIT 25 FOR UPDATE OF q,c SKIP LOCKED) RETURNING j.*;
END $$;
CREATE FUNCTION public.finish_evidence_cleanup(p_job uuid,p_error text DEFAULT NULL) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE job public.evidence_cleanup;
BEGIN
 SELECT * INTO job FROM public.evidence_cleanup WHERE id=p_job FOR UPDATE;
 IF job.id IS NULL OR job.deleted_at IS NOT NULL THEN RETURN; END IF;
 IF p_error IS NOT NULL THEN UPDATE public.evidence_cleanup SET last_error=left(p_error,160),lease_until=NULL,due_at=now()+interval '10 minutes' WHERE id=p_job; RETURN; END IF;
 UPDATE public.complaints SET image_path=NULL WHERE id=job.complaint_id AND image_path=job.storage_path AND status='verified';
 DELETE FROM public.complaint_attachments WHERE storage_path=job.storage_path;
 UPDATE public.evidence_cleanup SET deleted_at=now(),last_error=NULL,lease_until=NULL WHERE id=p_job;
END $$;

ALTER TABLE public.complaints ADD COLUMN issue_group_id uuid;
ALTER TABLE public.complaints ADD COLUMN issue_key text CHECK(length(issue_key)<=180);
CREATE INDEX complaints_issue_group ON public.complaints(issue_group_id,created_at);
CREATE INDEX complaints_issue_match ON public.complaints(hostel_id,issue_key,created_at DESC) WHERE status IN ('pending_approval','approved','work_started','in_progress');
CREATE FUNCTION public.group_related_issue() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 new.issue_group_id:=new.id;
 IF new.issue_key IS NOT NULL AND new.hostel_id IS NOT NULL THEN
 PERFORM pg_advisory_xact_lock(hashtext(new.hostel_id::text||new.issue_key));
 SELECT coalesce(c.issue_group_id,c.id) INTO new.issue_group_id FROM public.complaints c
 WHERE c.hostel_id=new.hostel_id AND c.issue_key=new.issue_key AND c.department=new.department
 AND c.status IN ('pending_approval','approved','work_started','in_progress') AND c.created_at>now()-interval '7 days'
 ORDER BY c.created_at LIMIT 1;
 new.issue_group_id:=coalesce(new.issue_group_id,new.id);
 END IF;
 RETURN new;
END $$;
CREATE TRIGGER group_related_issue BEFORE INSERT ON public.complaints FOR EACH ROW EXECUTE FUNCTION public.group_related_issue();
UPDATE public.complaints SET issue_group_id=id WHERE issue_group_id IS NULL;

-- Paid delivery can never be re-enabled by old preferences or existing credentials.
CREATE FUNCTION public.block_paid_call() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$ BEGIN RETURN NULL; END $$;
CREATE TRIGGER block_paid_call BEFORE INSERT ON public.call_jobs FOR EACH ROW EXECUTE FUNCTION public.block_paid_call();

CREATE FUNCTION public.storage_summary() RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
 SELECT jsonb_build_object('policy',(SELECT to_jsonb(s) FROM public.storage_policy s WHERE id),
 'used_bytes',(SELECT coalesce(sum(byte_size),0) FROM public.complaint_attachments),
 'files',(SELECT count(*) FROM public.complaint_attachments),
 'active_files',(SELECT count(*) FROM public.complaint_attachments a JOIN public.complaints c ON c.id=a.complaint_id WHERE c.status<>'verified'),
 'pending_deletions',(SELECT count(*) FROM public.evidence_cleanup WHERE deleted_at IS NULL),
 'reclaimed_bytes',(SELECT coalesce(sum(byte_size),0) FROM public.evidence_cleanup WHERE deleted_at IS NOT NULL),
 'failed_deletions',(SELECT count(*) FROM public.evidence_cleanup WHERE deleted_at IS NULL AND last_error IS NOT NULL))
$$;
REVOKE ALL ON FUNCTION public.reserve_evidence(uuid,text,text,integer),public.schedule_verified_evidence(),public.claim_verified_evidence(),public.finish_evidence_cleanup(uuid,text),public.group_related_issue(),public.block_paid_call(),public.storage_summary() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_evidence(uuid,text,text,integer),public.claim_verified_evidence(),public.finish_evidence_cleanup(uuid,text),public.storage_summary() TO service_role;
INSERT INTO supabase_migrations.schema_migrations(version,name,statements) VALUES ('202610230002','zero_cost',ARRAY[]::text[]);
COMMIT;

-- 202610230003_college_activation.sql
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
INSERT INTO supabase_migrations.schema_migrations(version,name,statements) VALUES ('202610230003','college_activation',ARRAY[]::text[]);
COMMIT;

-- 202610230004_group_workflow.sql
BEGIN;
CREATE FUNCTION public.guard_hostel_archive() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF old.active AND NOT new.active AND (EXISTS(SELECT 1 FROM public.complaints WHERE hostel_id=new.id AND status IN ('pending_approval','approved','work_started','in_progress','resolved')) OR EXISTS(SELECT 1 FROM public.profiles WHERE hostel_id=new.id AND active))
 THEN RAISE EXCEPTION 'Resolve active reports and reassign residents before archiving' USING errcode='P0409'; END IF;
 RETURN new;
END $$;
CREATE TRIGGER guard_hostel_archive BEFORE UPDATE ON public.hostels FOR EACH ROW EXECUTE FUNCTION public.guard_hostel_archive();

CREATE FUNCTION public.manage_issue_group(p_actor uuid,p_group uuid,p_action text,p_target uuid DEFAULT NULL,p_note text DEFAULT '') RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor public.profiles; item public.complaints; target public.complaints;
BEGIN
 PERFORM pg_advisory_xact_lock(230004);
 SELECT * INTO actor FROM public.profiles WHERE id=p_actor AND active;
 IF actor.role IS NULL OR actor.role NOT IN ('admin','staff') THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
 PERFORM 1 FROM public.complaints WHERE issue_group_id=p_group FOR UPDATE;
 SELECT * INTO item FROM public.complaints WHERE issue_group_id=p_group ORDER BY created_at LIMIT 1;
 IF item.id IS NULL THEN RAISE EXCEPTION 'Group missing' USING errcode='22023'; END IF;
 IF p_action IN ('merge','separate') THEN
 IF actor.role<>'admin' THEN RAISE EXCEPTION 'Administrator required' USING errcode='42501'; END IF;
 SELECT * INTO target FROM public.complaints WHERE id=p_target FOR UPDATE;
 IF target.id IS NULL OR target.hostel_id IS DISTINCT FROM item.hostel_id OR target.department<>item.department
 OR target.status NOT IN ('pending_approval','approved','work_started','in_progress') THEN RAISE EXCEPTION 'Select an active report in the same hostel and department' USING errcode='22023'; END IF;
 IF EXISTS(SELECT 1 FROM public.complaints WHERE issue_group_id=p_group AND status IN ('resolved','verified','rejected','duplicate')) THEN RAISE EXCEPTION 'Closed groups cannot be merged' USING errcode='22023'; END IF;
 IF p_action='merge' AND EXISTS(SELECT 1 FROM public.complaints WHERE issue_group_id=target.issue_group_id AND (hostel_id IS DISTINCT FROM item.hostel_id OR department<>item.department OR status NOT IN ('pending_approval','approved','work_started','in_progress'))) THEN RAISE EXCEPTION 'Target group contains incompatible reports' USING errcode='22023'; END IF;
 IF p_action='separate' THEN UPDATE public.complaints SET issue_group_id=gen_random_uuid(),issue_key=NULL,last_actor_id=p_actor WHERE id=p_target AND issue_group_id=p_group;
 ELSE UPDATE public.complaints SET issue_group_id=p_group,last_actor_id=p_actor WHERE issue_group_id=target.issue_group_id; END IF;
 ELSIF p_action='assign' THEN
 IF actor.role<>'admin' OR NOT EXISTS(SELECT 1 FROM public.profiles p JOIN public.staff_hostels sh ON sh.profile_id=p.id WHERE p.id=p_target AND p.active AND p.role='staff' AND p.department=item.department AND sh.hostel_id=item.hostel_id) THEN RAISE EXCEPTION 'Select authorized staff' USING errcode='42501'; END IF;
 IF EXISTS(SELECT 1 FROM public.complaints WHERE issue_group_id=p_group AND (department<>item.department OR hostel_id IS DISTINCT FROM item.hostel_id OR status NOT IN ('pending_approval','approved'))) THEN RAISE EXCEPTION 'Group already in progress' USING errcode='22023'; END IF;
 UPDATE public.complaints SET assigned_staff_id=p_target,status='approved',last_actor_id=p_actor WHERE issue_group_id=p_group;
 ELSIF p_action='start' THEN
 IF actor.role<>'staff' OR EXISTS(SELECT 1 FROM public.complaints c WHERE c.issue_group_id=p_group AND (c.assigned_staff_id IS DISTINCT FROM p_actor OR c.status NOT IN ('approved','work_started','in_progress') OR c.department<>actor.department OR NOT EXISTS(SELECT 1 FROM public.staff_hostels sh WHERE sh.profile_id=p_actor AND sh.hostel_id=c.hostel_id))) THEN RAISE EXCEPTION 'Assigned staff required' USING errcode='42501'; END IF;
 UPDATE public.complaints SET status='in_progress',last_actor_id=p_actor WHERE issue_group_id=p_group;
 ELSIF p_action='resolve' THEN
 IF length(trim(p_note))<10 OR length(p_note)>2000 THEN RAISE EXCEPTION 'Resolution note required' USING errcode='22023'; END IF;
 IF EXISTS(SELECT 1 FROM public.complaints c WHERE c.issue_group_id=p_group AND c.status NOT IN ('resolved','verified') AND
 (c.status<>'in_progress' OR (actor.role='staff' AND (c.assigned_staff_id IS DISTINCT FROM p_actor OR c.department<>actor.department OR NOT EXISTS(SELECT 1 FROM public.staff_hostels WHERE profile_id=p_actor AND hostel_id=c.hostel_id)))))
 THEN RAISE EXCEPTION 'All active reports must be in progress and assigned to you' USING errcode='42501'; END IF;
 UPDATE public.complaints SET status='resolved',resolution_note=p_note,resolved_at=now(),last_actor_id=p_actor WHERE issue_group_id=p_group AND status='in_progress';
 ELSE RAISE EXCEPTION 'Unknown action' USING errcode='22023'; END IF;
 INSERT INTO public.account_audit(actor_id,action,target,details) VALUES(p_actor,'issue_'||p_action,p_group::text,jsonb_build_object('target',p_target,'note',left(p_note,2000)));
END $$;
CREATE FUNCTION public.college_bootstrap_admin(p_user uuid,p_name text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE address text;
BEGIN
 PERFORM pg_advisory_xact_lock(230001);
 IF EXISTS(SELECT 1 FROM public.profiles WHERE role='admin') OR EXISTS(SELECT 1 FROM public.account_audit WHERE action='bootstrap') THEN RAISE EXCEPTION 'Bootstrap closed' USING errcode='42501'; END IF;
 SELECT email INTO address FROM auth.users WHERE id=p_user AND email LIKE '%@login.campusfix.invalid';
 IF address IS NULL THEN RAISE EXCEPTION 'College identity required' USING errcode='42501'; END IF;
 INSERT INTO public.profiles(id,email,full_name,role) VALUES(p_user,address,p_name,'admin');
 INSERT INTO public.account_audit(actor_id,action,target) VALUES(p_user,'bootstrap',p_user::text);
END $$;
REVOKE ALL ON FUNCTION public.guard_hostel_archive(),public.manage_issue_group(uuid,uuid,text,uuid,text),public.college_bootstrap_admin(uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.manage_issue_group(uuid,uuid,text,uuid,text),public.college_bootstrap_admin(uuid,text) TO service_role;
INSERT INTO supabase_migrations.schema_migrations(version,name,statements) VALUES ('202610230004','group_workflow',ARRAY[]::text[]);
COMMIT;

-- 202610230005_storage_reconciliation.sql
BEGIN;
CREATE FUNCTION public.reconcile_evidence_storage() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE object record; owner uuid; complaint uuid; bytes bigint; n integer:=0;
BEGIN
 PERFORM 1 FROM public.storage_policy WHERE id FOR UPDATE;
 FOR object IN SELECT o.name,(to_jsonb(o)->'metadata'->>'size')::bigint AS size FROM storage.objects o WHERE o.bucket_id='complaint-evidence' LOOP
 bytes:=object.size;
 IF bytes IS NULL OR bytes<1 OR bytes>5242880 THEN RAISE EXCEPTION 'Missing or oversized provider metadata'; END IF;
 IF EXISTS(SELECT 1 FROM public.complaint_attachments WHERE storage_path=object.name) THEN UPDATE public.complaint_attachments SET byte_size=bytes WHERE storage_path=object.name; CONTINUE; END IF;
 BEGIN owner:=split_part(object.name,'/',1)::uuid; EXCEPTION WHEN OTHERS THEN RAISE EXCEPTION 'Unknown object owner'; END;
 IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=owner) THEN RAISE EXCEPTION 'Unknown object owner'; END IF;
 SELECT id INTO complaint FROM public.complaints WHERE image_path=object.name AND reporter_id=owner;
 INSERT INTO public.complaint_attachments(owner_id,complaint_id,storage_path,content_type,byte_size,state)
 VALUES(owner,complaint,object.name,CASE WHEN object.name LIKE '%.webp' THEN 'image/webp' WHEN object.name LIKE '%.png' THEN 'image/png' ELSE 'image/jpeg' END,bytes,CASE WHEN complaint IS NULL THEN 'pending' ELSE 'attached' END);
 n:=n+1;
 END LOOP;
 UPDATE public.evidence_cleanup j SET byte_size=a.byte_size FROM public.complaint_attachments a WHERE a.storage_path=j.storage_path AND j.deleted_at IS NULL;
 UPDATE public.storage_policy SET reconciled=true WHERE id;
 RETURN jsonb_build_object('imported',n,'summary',public.storage_summary());
END $$;
REVOKE ALL ON FUNCTION public.reconcile_evidence_storage() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.reconcile_evidence_storage() TO service_role;
INSERT INTO supabase_migrations.schema_migrations(version,name,statements) VALUES ('202610230005','storage_reconciliation',ARRAY[]::text[]);
COMMIT;

-- 202610230006_identity_repair.sql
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
INSERT INTO supabase_migrations.schema_migrations(version,name,statements) VALUES ('202610230006','identity_repair',ARRAY[]::text[]);
COMMIT;

-- 202610230007_hostel_rooms.sql
BEGIN;
CREATE TABLE public.hostel_rooms (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),hostel_id uuid NOT NULL REFERENCES public.hostels(id),
 block text NOT NULL CHECK(length(block) BETWEEN 1 AND 40),floor text NOT NULL CHECK(length(floor) BETWEEN 1 AND 40),
 room text NOT NULL CHECK(length(room) BETWEEN 1 AND 40),active boolean NOT NULL DEFAULT true,
 UNIQUE(hostel_id,block,floor,room)
);
CREATE INDEX hostel_rooms_select ON public.hostel_rooms(hostel_id,active,block,floor,room);
ALTER TABLE public.hostel_rooms ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.hostel_rooms FROM PUBLIC,anon,authenticated;
GRANT ALL ON public.hostel_rooms TO service_role;
GRANT SELECT ON public.hostel_rooms TO authenticated;
CREATE POLICY hostel_rooms_read ON public.hostel_rooms FOR SELECT TO authenticated USING(public.campusfix_role() IS NOT NULL AND (active OR public.campusfix_role()='admin'));
CREATE FUNCTION public.guard_new_hostel_reference() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF new.hostel_id IS NOT NULL AND (TG_OP='INSERT' OR new.hostel_id IS DISTINCT FROM old.hostel_id) THEN
 PERFORM 1 FROM public.hostels WHERE id=new.hostel_id AND active FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Choose an active hostel' USING errcode='22023'; END IF;
 END IF;
 RETURN new;
END $$;
CREATE TRIGGER guard_new_complaint_hostel BEFORE INSERT OR UPDATE OF hostel_id ON public.complaints FOR EACH ROW EXECUTE FUNCTION public.guard_new_hostel_reference();
CREATE TRIGGER guard_new_profile_hostel BEFORE INSERT OR UPDATE OF hostel_id ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.guard_new_hostel_reference();
REVOKE ALL ON FUNCTION public.guard_new_hostel_reference() FROM PUBLIC,anon,authenticated;
INSERT INTO supabase_migrations.schema_migrations(version,name,statements) VALUES ('202610230007','hostel_rooms',ARRAY[]::text[]);
COMMIT;

-- 202610230008_group_counts.sql
BEGIN;
CREATE FUNCTION public.visible_issue_counts(p_groups uuid[]) RETURNS TABLE(issue_group_id uuid,report_count bigint,affected_count bigint)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT c.issue_group_id,count(*),count(DISTINCT c.reporter_id) FROM public.complaints c WHERE c.issue_group_id=ANY(p_groups[1:50]) GROUP BY c.issue_group_id
$$;
REVOKE ALL ON FUNCTION public.visible_issue_counts(uuid[]) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.visible_issue_counts(uuid[]) TO authenticated,service_role;
INSERT INTO supabase_migrations.schema_migrations(version,name,statements) VALUES ('202610230008','group_counts',ARRAY[]::text[]);
COMMIT;

-- 202610230009_activation_lifecycle.sql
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
INSERT INTO supabase_migrations.schema_migrations(version,name,statements) VALUES ('202610230009','activation_lifecycle',ARRAY[]::text[]);
COMMIT;

-- 202610230010_session_lifecycle.sql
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
INSERT INTO supabase_migrations.schema_migrations(version,name,statements) VALUES ('202610230010','session_lifecycle',ARRAY[]::text[]);
COMMIT;

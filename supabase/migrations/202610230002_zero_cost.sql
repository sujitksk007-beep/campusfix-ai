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
COMMIT;

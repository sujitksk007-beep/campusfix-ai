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
COMMIT;

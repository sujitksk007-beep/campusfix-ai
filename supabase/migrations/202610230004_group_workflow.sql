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
COMMIT;

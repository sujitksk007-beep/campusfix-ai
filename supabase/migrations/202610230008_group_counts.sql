BEGIN;
CREATE FUNCTION public.visible_issue_counts(p_groups uuid[]) RETURNS TABLE(issue_group_id uuid,report_count bigint,affected_count bigint)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT c.issue_group_id,count(*),count(DISTINCT c.reporter_id) FROM public.complaints c WHERE c.issue_group_id=ANY(p_groups[1:50]) GROUP BY c.issue_group_id
$$;
REVOKE ALL ON FUNCTION public.visible_issue_counts(uuid[]) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.visible_issue_counts(uuid[]) TO authenticated,service_role;
COMMIT;

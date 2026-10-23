BEGIN READ ONLY;
SELECT jsonb_build_object(
 'tables',(SELECT jsonb_agg(t) FROM (SELECT c.relname AS table_name,c.relrowsecurity AS rls_enabled,(SELECT count(*) FROM pg_policies p WHERE p.schemaname='public' AND p.tablename=c.relname) AS policy_count FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind='r' ORDER BY c.relname) t),
 'functions',(SELECT jsonb_agg(f) FROM (SELECT p.proname,has_function_privilege('anon',p.oid,'EXECUTE') AS anon_execute,has_function_privilege('authenticated',p.oid,'EXECUTE') AS authenticated_execute,has_function_privilege('service_role',p.oid,'EXECUTE') AS service_execute FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname IN ('college_auth_attempt','college_session_valid','provision_verified_profile','link_verified_nitp_student','finish_college_activation','nitp_student_eligible')) f),
 'nitp_policy_installed',pg_get_functiondef('public.campusfix_identity_base()'::regprocedure) LIKE '%nitp_student_eligible%'
) AS verification;
COMMIT;

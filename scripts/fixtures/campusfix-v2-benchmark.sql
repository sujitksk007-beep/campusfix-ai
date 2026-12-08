INSERT INTO app.profiles(id,username,full_name,password_hash,role,account_status,identity_status,department,session_version)
SELECT ('00000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,
       'bench_'||n,'Benchmark User '||n,'not-a-login-hash',
       CASE WHEN n=1 THEN 'admin' WHEN n<=101 THEN 'staff' ELSE 'student' END,
       'ACTIVE','SELF_REGISTERED_UNVERIFIED',
       CASE WHEN n%5=0 THEN 'Electrical' WHEN n%5=1 THEN 'Civil' WHEN n%5=2 THEN 'IT Services' WHEN n%5=3 THEN 'Housekeeping' ELSE 'Campus Security' END,0
FROM generate_series(1,10000)n;
INSERT INTO app.complaints(id,public_id,request_id,reporter_id,title,description,hostel_id,location,category,department,priority,priority_reason,status,created_at,updated_at)
SELECT gen_random_uuid(),'BENCH-'||n,gen_random_uuid(),('00000000-0000-4000-8000-'||lpad(((n%9900)+101)::text,12,'0'))::uuid,
       'Synthetic complaint '||n,'Synthetic local benchmark record used only in disposable database.',NULL,'Hostel A / Block A / Room 101',
       'maintenance',CASE WHEN n%5=0 THEN 'Electrical' WHEN n%5=1 THEN 'Civil' WHEN n%5=2 THEN 'IT Services' WHEN n%5=3 THEN 'Housekeeping' ELSE 'Campus Security' END,
       CASE WHEN n%100=0 THEN 'critical' WHEN n%10=0 THEN 'high' WHEN n%3=0 THEN 'medium' ELSE 'low' END,'Synthetic benchmark','pending_approval',now()-(n||' seconds')::interval,now()-(n||' seconds')::interval
FROM generate_series(1,5000)n;
ANALYZE app.profiles;
ANALYZE app.complaints;

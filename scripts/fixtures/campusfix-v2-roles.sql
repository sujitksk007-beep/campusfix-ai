INSERT INTO app.profiles(id,username,full_name,password_hash,role,account_status,identity_status,department) VALUES
('a1000000-0000-4000-8000-000000000001','auditstudenta','Synthetic Student A','test-only','student','ACTIVE','SELF_REGISTERED_UNVERIFIED','Civil'),
('a1000000-0000-4000-8000-000000000002','auditstudentb','Synthetic Student B','test-only','student','ACTIVE','SELF_REGISTERED_UNVERIFIED','Electrical'),
('a1000000-0000-4000-8000-000000000003','auditstaff','Synthetic Staff','test-only','staff','ACTIVE','SELF_REGISTERED_UNVERIFIED','Civil') ON CONFLICT(username) DO NOTHING;
INSERT INTO app.complaints(id,public_id,request_id,reporter_id,title,description,location,category,department,priority,priority_reason,status,created_at,updated_at) VALUES
('b1000000-0000-4000-8000-000000000001','AUDIT-A','b2000000-0000-4000-8000-000000000001','a1000000-0000-4000-8000-000000000001','Student A report','Synthetic isolated complaint record','Hostel A','maintenance','Civil','low','Synthetic','pending',now(),now()),
('b1000000-0000-4000-8000-000000000002','AUDIT-B1','b2000000-0000-4000-8000-000000000002','a1000000-0000-4000-8000-000000000002','Student B civil report','Synthetic isolated complaint record','Hostel A','maintenance','Civil','low','Synthetic','pending',now(),now()),
('b1000000-0000-4000-8000-000000000003','AUDIT-B2','b2000000-0000-4000-8000-000000000003','a1000000-0000-4000-8000-000000000002','Student B electrical report','Synthetic isolated complaint record','Hostel A','maintenance','Electrical','low','Synthetic','pending',now(),now());

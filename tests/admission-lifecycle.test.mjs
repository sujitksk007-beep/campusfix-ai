import test from 'node:test';
import assert from 'node:assert/strict';
import { setupDatabase } from './database-fixture.mjs';
const issuer='https://college.clerk.accounts.dev';
test('admission, operator bootstrap, lifecycle, staff scope and audit enforce real database boundaries',async()=>{
 const db=await setupDatabase();
 try{
  const provision=async(subject,email,bootstrap=false)=>(await db.query("select provision_clerk_profile($1,$2,$3,'Student',$4) id",[subject,issuer,email,bootstrap])).rows[0].id;
  await assert.rejects(provision('user_outsider','outside@example.com'),e=>e.code==='P0403');
  await assert.rejects(provision('user_outsider','outside@example.com',true),e=>e.code==='42501');
  const admin=(await db.query("select bootstrap_college_admin('user_admin',$1,'admin@example.com','College Admin') id",[issuer])).rows[0].id;
  await assert.rejects(db.query("select bootstrap_college_admin('user_second',$1,'second@example.com','Second Admin')",[issuer]),e=>e.code==='42501');
  const manage=(action,target,data={})=>db.query('select manage_college_account($1,$2,$3,$4)',[admin,action,target,JSON.stringify(data)]);
  await db.query("select request_student_admission('user_student',$1,'student@gmail.com','Student Name','REG-001')",[issuer]);
  await assert.rejects(provision('user_student','student@gmail.com'),e=>e.code==='P0403');
  await assert.rejects(db.query("select request_student_admission('user_student',$1,'student@gmail.com','Student Name','REG-002')",[issuer]),e=>e.code==='P0429');
  await manage('approve','student@gmail.com');
  const student=await provision('user_student','student@gmail.com');
  assert.equal((await db.query('select role,roll_number from profiles where id=$1',[student])).rows[0].roll_number,'REG-001');
  assert.equal(await provision('user_student','student@gmail.com'),student);
  await assert.rejects(db.query("select manage_college_account($1::uuid,'grant_admin',($1::uuid)::text,'{}')",[student]),e=>e.code==='42501');
  await assert.rejects(manage('deactivate',admin),e=>e.code==='42501');
  await assert.rejects(manage('remove_admin',admin),e=>e.code==='42501');
  await manage('grant_admin',student);await manage('remove_admin',student);
  const hostel=(await db.query("insert into hostels(name) values('Test Hostel') returning id")).rows[0].id;
  await db.query("select manage_college_staff($1,'worker@example.com','Worker','IT Services',null,$2,true)",[admin,[hostel]]);
  const staff=await provision('user_worker','worker@example.com');
  assert.equal((await db.query('select role from profiles where id=$1',[staff])).rows[0].role,'staff');
  const complaint=(await db.query("insert into complaints(reporter_id,title,description,hostel_id,location,category,department,priority,priority_reason) values($1,'Network broken','No network in the entire room',$2,'Room 101','wifi','IT Services','medium','Routine') returning id",[student,hostel])).rows[0].id;
  await manage('deactivate',student);
  await assert.rejects(provision('user_student','student@gmail.com'),e=>e.code==='42501');
  await db.query("select set_config('request.jwt.claim.sub','user_student',false),set_config('request.jwt.claim.iss',$1,false)",[issuer]);
  await db.exec('set role authenticated');
  assert.equal((await db.query('select * from complaints')).rows.length,0);
  for(const sql of ['select * from student_admissions','select * from account_audit',"select manage_college_account(null,'activate','x','{}')","select campusfix_provision_clerk_internal('user_attack','https://x','x@x.com','X',true)"])
   await assert.rejects(db.query(sql),e=>e.code==='42501');
  await db.exec('reset role');
  await assert.rejects(manage('activate',student),e=>e.code==='42501');
  // Simulate confirmed provider revocation; reactivation must keep old JWTs invalid.
  await db.query('update profiles set session_revocation_pending=false where id=$1',[student]);
  await manage('activate',student);
  assert.equal((await db.query('select campusfix_profile_id() id')).rows[0].id,null);
  assert.equal((await db.query('select reporter_id from complaints where id=$1',[complaint])).rows[0].reporter_id,student);
  await db.query("select manage_college_staff($1,'worker@example.com','','',null,'{}',false)",[admin]);
  assert.equal((await db.query('select role,active from profiles where id=$1',[staff])).rows[0].role,'staff');
  assert.equal((await db.query("select active from staff_invites where email='worker@example.com'")).rows[0].active,false);
  await assert.rejects(provision('user_worker','worker@example.com'),e=>e.code==='42501');
  await assert.rejects(manage('activate',staff),e=>e.code==='42501');
  await db.query('update profiles set session_revocation_pending=false where id=$1',[staff]);
  await manage('activate',staff);assert.equal(await provision('user_worker','worker@example.com'),staff);
  await manage('import','college',{rows:[{email:'batch@example.com',name:'Batch Student',enrollment:'BATCH-001'}]});
  await assert.rejects(manage('import','college',{rows:[{email:'other@example.com',name:'Other',enrollment:'BATCH-001'}]}),e=>e.code==='23505');
  assert.equal((await db.query("select count(*)::int n from student_admissions where email='other@example.com'")).rows[0].n,0);
  await provision('user_batch','batch@example.com');
  assert.ok((await db.query('select count(*)::int n from account_audit')).rows[0].n>=10);
  await db.exec('set role service_role');
  await assert.rejects(db.query("select campusfix_provision_clerk_internal('user_attack','https://x','x@x.com','X',true)"),e=>e.code==='42501');
  await db.exec('reset role');
 }finally{await db.close();}
});


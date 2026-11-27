import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTs } from './load-ts.mjs';
import { setupDatabase } from './database-fixture.mjs';
const policy=loadTs('lib/nitp-policy.ts');
const id=n=>`91000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
test('NIT Patna exact-domain parsing rejects lookalikes, subdomains and malformed addresses',()=>{
 assert.equal(policy.studentEmail('  Student@NITP.AC.IN '),'student@nitp.ac.in');
 for(const email of ['student@gmail.com','student@yahoo.com','student@iitp.ac.in','student@othercollege.ac.in','student@sub.nitp.ac.in','student@nitp.ac.in.attacker.com','student@nitp.ac.in@evil.com','a..b@nitp.ac.in','.a@nitp.ac.in','a@nitp.ac.in.']) assert.throws(()=>policy.studentEmail(email));
});
test('registration rejects ineligible domains and user-supplied roles before contacting provider',async()=>{
 let calls=0;
 const route=loadTs('app/api/auth/register/route.ts',{'@/lib/supabase-server':{createServiceClient(){calls++;throw Error('Must not run');}}});
 for(const body of [{email:'x@gmail.com',password:'secure-password'},{email:'x@sub.nitp.ac.in',password:'secure-password'},{email:'x@nitp.ac.in',password:'secure-password',role:'admin'}]){
 const r=await route.POST(new Request('http://localhost:3000/api/auth/register',{method:'POST',headers:{origin:'http://localhost:3000','content-type':'application/json'},body:JSON.stringify(body)}));assert.ok([400,403].includes(r.status));
 }assert.equal(calls,0);
});
test('direct student registration creates confirmed user, updates profiles, signs in, and redirects to student workspace', async () => {
  let createdUser = false, signedIn = false, upserted = false;
  const route = loadTs('app/api/auth/register/route.ts', {
    '@/lib/supabase-server': {
      createServiceClient() {
        return {
          rpc: async () => ({ data: true, error: null }),
          from: () => ({
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({ data: null, error: null }),
              }),
            }),
            upsert: async () => {
              upserted = true;
              return { error: null };
            },
            update: () => ({
              eq: async () => ({ error: null }),
            }),
          }),
          auth: {
            admin: {
              createUser: async ({ email, email_confirm }) => {
                createdUser = true;
                assert.equal(email, 'teststudent@nitp.ac.in');
                assert.equal(email_confirm, true);
                return { data: { user: { id: id(99), email } }, error: null };
              },
            },
          },
        };
      },
      createServerPkceClient: async () => ({
        auth: {
          signInWithPassword: async ({ email }) => {
            signedIn = true;
            assert.equal(email, 'teststudent@nitp.ac.in');
            return { data: { user: { id: id(99) } }, error: null };
          },
        },
      }),
    },
  });

  const response = await route.POST(new Request('http://localhost:3000/api/auth/register', {
    method: 'POST',
    headers: { origin: 'http://localhost:3000', 'content-type': 'application/json' },
    body: JSON.stringify({
      fullName: 'Test Student',
      email: 'teststudent@nitp.ac.in',
      password: 'Safe-test-password-123',
    }),
  }));

  assert.equal(response.status, 200);
  const json = await response.json();
  assert.equal(json.success, true);
  assert.equal(json.redirectTo, '/student');
  assert.equal(json.role, 'student');
  assert.equal(createdUser, true);
  assert.equal(signedIn, true);
  assert.equal(upserted, true);
});
test('current policy retains records, requires ownership and password, removes roster gate, and preserves admin',async()=>{
 const db=await setupDatabase();try{
 await db.query('insert into auth.users values($1,$2,now()),($3,$4,now()),($5,$6,null)',[id(1),'owner@example.com',id(2),'student@gmail.com',id(3),'fresh@nitp.ac.in']);
 await db.query("insert into profiles(id,email,full_name,role) values($1,'owner@example.com','Owner','admin'),($2,'student@gmail.com','Historical','student')",[id(1),id(2)]);
 await db.exec("insert into student_admissions(email,enrollment_number,full_name,status) values('fresh@nitp.ac.in','N001','Fresh','approved')");
 await assert.rejects(db.query('select provision_verified_profile($1,false)',[id(3)]),e=>e.code==='42501');
 await db.query('update auth.users set email_confirmed_at=now() where id=$1',[id(3)]);
 await assert.rejects(db.query('select provision_verified_profile($1,false)',[id(3)]),e=>e.code==='42501');
 await db.query('select record_student_email_verification($1)',[id(3)]);
 await db.query('select provision_verified_profile($1,false)',[id(3)]);
 assert.equal((await db.query('select role from profiles where id=$1',[id(3)])).rows[0].role,'student');
 await assert.rejects(db.query('select provision_verified_profile($1,true)',[id(3)]),e=>e.code==='42501');
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id(2)]);await db.exec('set role authenticated');
 assert.equal((await db.query('select campusfix_profile_id() id')).rows[0].id,null);
 assert.equal((await db.query('select * from profiles')).rows.length,0);
 await assert.rejects(db.query("update profiles set role='admin' where id=$1",[id(2)]),e=>e.code==='42501');
 await db.exec('reset role');
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id(3)]);
 assert.equal((await db.query('select campusfix_profile_id() id')).rows[0].id,null);
 await db.exec('alter table auth.users add column encrypted_password text');
 await db.query("update auth.users set encrypted_password='provider-test-hash' where id=$1",[id(3)]);
 await db.query('select complete_student_onboarding($1,false)',[id(3)]);
 assert.equal((await db.query('select campusfix_profile_id() id')).rows[0].id,id(3));
 await db.exec("update student_admissions set status='rejected' where email='fresh@nitp.ac.in'");
 assert.equal((await db.query('select campusfix_profile_id() id')).rows[0].id,id(3));
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id(1)]);
 assert.equal((await db.query('select campusfix_profile_id() id')).rows[0].id,id(1));
 assert.equal((await db.query('select count(*)::int n from profiles')).rows[0].n,3);
 }finally{await db.close();}
});
test('staff invitations are admin-only, real-email, single-use and cannot create an admin',async()=>{
 const db=await setupDatabase();try{
 await db.query('insert into auth.users values($1,$2,now()),($3,$4,now())',[id(1),'owner@example.com',id(2),'staff@example.com']);
 await db.query("insert into profiles(id,email,full_name,role) values($1,'owner@example.com','Owner','admin')",[id(1)]);
 await db.query("insert into hostels(id,name) values($1,'Hostel A')",[id(4)]);
 await db.query("select manage_college_staff($1,'staff@example.com','Staff','IT Services',null,$2,true)",[id(1),[id(4)]]);
 const hash='d'.repeat(64);
 await db.exec('set role authenticated');await assert.rejects(db.query("select issue_college_credential($1,'staff@example.com','staff@example.com',$2,true)",[id(1),hash]),e=>e.code==='42501');await db.exec('reset role');
 await db.query("select issue_college_credential($1,'staff@example.com','staff@example.com',$2,true)",[id(1),hash]);
 assert.equal((await db.query("select * from consume_college_credential('staff@example.com',$1)",[hash])).rows.length,1);
 assert.equal((await db.query("select * from consume_college_credential('staff@example.com',$1)",[hash])).rows.length,0);
 await db.query("select finish_college_activation('staff@example.com',$1,$2)",[hash,id(2)]);
 assert.equal((await db.query('select role from profiles where id=$1',[id(2)])).rows[0].role,'staff');
 assert.equal((await db.query('select hostel_id from staff_hostels where profile_id=$1',[id(2)])).rows[0].hostel_id,id(4));
 await assert.rejects(db.query("select issue_college_credential($1,'N001','student@login.campusfix.invalid',$2,false)",[id(1),hash]));
 await db.query("select manage_college_staff($1,'staff@example.com','','',null,'{}',false)",[id(1)]);
 assert.equal((await db.query('select active from profiles where id=$1',[id(2)])).rows[0].active,false);
 }finally{await db.close();}
});

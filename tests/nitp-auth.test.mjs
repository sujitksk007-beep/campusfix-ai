import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTs } from './load-ts.mjs';
import { setupDatabase } from './database-fixture.mjs';

const id=n=>`91000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
async function withEnv(values, fn) {
 const originals=new Map(Object.keys(values).map(key=>[key,process.env[key]]));
 try { for(const [key,value] of Object.entries(values)){if(value===undefined)delete process.env[key];else process.env[key]=value;}return await fn(); }
 finally { for(const [key,value] of originals){if(value===undefined)delete process.env[key];else process.env[key]=value;} }
}
const request=(path,body,origin='http://localhost:3000')=>new Request(`${origin}${path}`,{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify(body)});

test('username normalization supports an email-shaped login name without treating it as an email identity',()=>{
 const {normalizeUsername}=loadTs('lib/database.ts');
 assert.equal(normalizeUsername(' SujitKSK007@GMAIL.com '),'sujitksk007@gmail.com');
 assert.equal(normalizeUsername('Student_007'),'student_007');
 assert.throws(()=>normalizeUsername('invalid username'),error=>error.status===400);
});

test('username registration rejects invalid usernames, weak passwords and client-selected roles before database access',async()=>{
 let writes=0,hashes=0;const http=loadTs('lib/http.ts'),{HttpError}=http;
 const route=loadTs('app/api/auth/register/route.ts',{'@/lib/http':http,'@/lib/database':{
  normalizeUsername(value){if(typeof value!=='string'||!/^[a-z0-9][a-z0-9._-]{2,31}$/i.test(value))throw new HttpError(400,'Invalid username');return value.toLowerCase();},
  validatePassword(value){if(typeof value!=='string'||value.length<12)throw new HttpError(400,'Weak password');return value;},
  hashPassword:async()=>{hashes++;return 'argon2-hash';},query:async()=>{writes++;},
 }});
 for(const body of [
  {username:'x!',fullName:'Student',password:'Safe-password-121!',confirmPassword:'Safe-password-121!'},
  {username:'student1',fullName:'Student',password:'short',confirmPassword:'short'},
  {username:'student1',fullName:'Student',password:'Safe-password-121!',confirmPassword:'Different-password-291!'},
  {username:'student1',fullName:'Student',password:'Safe-password-121!',confirmPassword:'Safe-password-121!',role:'admin'},
 ]){const response=await route.POST(request('/api/auth/register',body));assert.equal(response.status,400);}
 assert.equal(writes,0);assert.equal(hashes,0);
});

test('student registration rejects missing and mismatched origins before hashing or database access',async()=>{
 await withEnv({APP_URL:'http://localhost:3000'},async()=>{
  let writes=0,hashes=0;
  const http=loadTs('lib/http.ts');
  const route=loadTs('app/api/auth/register/route.ts',{'@/lib/http':http,'@/lib/database':{
   normalizeUsername:value=>value,validatePassword:value=>value,hashPassword:async()=>{hashes++;return'$argon2id$hash';},query:async()=>{writes++;},
  }});
  const payload={username:'originstudent',fullName:'Origin Student',password:'Strong-origin-password-481!',confirmPassword:'Strong-origin-password-481!'};
  const make=(headers)=>new Request('http://localhost:3000/api/auth/register',{method:'POST',headers:{'content-type':'application/json',...headers},body:JSON.stringify(payload)});
  for(const headers of [{}, {origin:'http://127.0.0.1:3000'}, {origin:'http://localhost:3001'}, {origin:'https://attacker.example'}]){
   const response=await route.POST(make(headers));assert.equal(response.status,403);
  }
  assert.equal(hashes,0);assert.equal(writes,0);
  const accepted=await route.POST(make({origin:'http://localhost:3000'}));
  assert.equal(accepted.status,201);assert.equal(hashes,1);assert.equal(writes,1);
 });
});

test('student registration persists a password hash immediately and never accepts a role or email',async()=>{
 let values,hashedPassword;
 const route=loadTs('app/api/auth/register/route.ts',{'@/lib/database':{
  normalizeUsername:value=>value.toLowerCase(),validatePassword:value=>value,hashPassword:async value=>{hashedPassword=value;return '$argon2id$synthetic-hash';},
  query:async(_sql,args)=>{values=args;return{rowCount:1};},
 }});
 const response=await route.POST(request('/api/auth/register',{username:'NewStudent',fullName:'  Test Student  ',password:'Strong-student-password-247!',confirmPassword:'Strong-student-password-247!',rollNumber:'R-42',department:'Civil',semester:4}));
 assert.equal(response.status,201);assert.equal(hashedPassword,'Strong-student-password-247!');assert.deepEqual(values.slice(0,2),['newstudent','Test Student']);assert.equal(values[3],'R-42');assert.equal(values[4],'Civil');assert.equal(values[5],4);assert.equal(values[2],'$argon2id$synthetic-hash');
 assert.equal(Object.hasOwn(values,'role'),false);
});

test('student registration reports duplicate usernames without leaking database errors',async()=>{
 const route=loadTs('app/api/auth/register/route.ts',{'@/lib/database':{normalizeUsername:value=>value.toLowerCase(),validatePassword:value=>value,hashPassword:async()=>'$argon2id$hash',query:async()=>{throw Object.assign(new Error('unique username collision'),{code:'23505'});}}});
 const response=await route.POST(request('/api/auth/register',{username:'takenname',fullName:'Test Student',password:'Strong-student-password-247!',confirmPassword:'Strong-student-password-247!'}));
 assert.equal(response.status,409);assert.match((await response.json()).error,/username is already in use/i);
});

test('student registration remains independent of email-delivery configuration',async()=>{
 await withEnv({AUTH_EMAIL_DELIVERY_READY:undefined,SMTP_HOST:undefined,NODE_ENV:'production'},async()=>{
  let writes=0;
  const route=loadTs('app/api/auth/register/route.ts',{'@/lib/database':{normalizeUsername:value=>value.toLowerCase(),validatePassword:value=>value,hashPassword:async()=>'$argon2id$hash',query:async()=>{writes++;}}});
  const response=await route.POST(request('/api/auth/register',{username:'localstudent',fullName:'Local Student',password:'Secure-local-password-192!',confirmPassword:'Secure-local-password-192!'}));
  assert.equal(response.status,201);assert.equal(writes,1);
 });
});

test('email password recovery is retired and never contacts an external provider',async()=>{
 let providerCalls=0;
 const route=loadTs('app/api/auth/recover/route.ts',{'@/lib/supabase-server':{createServiceClient(){providerCalls++;},createServerPkceClient(){providerCalls++;}}});
 const response=await route.POST(request('/api/auth/recover',{email:'student@nitp.ac.in'}));
 assert.equal(response.status,410);assert.equal(providerCalls,0);
});

test('reverification uses provider email confirmation and never updates the profile directly',async()=>{
 await withEnv({AUTH_EMAIL_DELIVERY_READY:'true',APP_URL:'https://campus.example.edu',NODE_ENV:'production'},async()=>{
  let update,profileWrites=0,adminWrites=0;
  const profileQuery={select(){return this;},eq(){return this;},maybeSingle:async()=>({data:{id:id(1),email:'student@nitp.ac.in',role:'student',active:true},error:null}),update(){profileWrites++;return this;}};
  const db={from(table){assert.equal(table,'profiles');return profileQuery;},auth:{admin:{updateUserById:async()=>{adminWrites++;}}}};
  const route=loadTs('app/api/auth/reverify/route.ts',{
   '@/lib/supabase-server':{createServiceClient:()=>db,createServerPkceClient:async()=>({auth:{
    signInWithPassword:async()=>({data:{user:{id:id(1),email:'student@nitp.ac.in'}},error:null}),
    updateUser:async(attributes,options)=>{update={attributes,options};return{error:null};},
   }})},
   '@/lib/auth-rate-limit':{limitAuth:async()=>{}},
  });
  const response=await route.POST(request('/api/auth/reverify',{email:'student@nitp.ac.in',new_email:'newstudent@nitp.ac.in',password:'safe-current-password'},'https://campus.example.edu'));
  assert.equal(response.status,200);assert.match((await response.json()).message,/Confirm both links/i);assert.equal(update.attributes.email,'newstudent@nitp.ac.in');assert.equal(update.options.emailRedirectTo,'https://campus.example.edu/auth/callback?flow=reverify');assert.equal(profileWrites,0);assert.equal(adminWrites,0);
 });
});

test('password login cannot auto-confirm an unverified account',async()=>{
 let adminWrites=0,provisionCalls=0;
 const db={rpc:async()=>({data:true,error:null}),auth:{admin:{updateUserById:async()=>{adminWrites++;}}}};
 const route=loadTs('app/api/auth/login/route.ts',{
  '@/lib/auth':{requireUser:async()=>{throw Error('Must not run');}},
  '@/lib/auth-provider':{authProvider:()=> 'supabase'},
  '@/lib/supabase-server':{createServiceClient:()=>db,createServerPkceClient:async()=>({auth:{signInWithPassword:async()=>({data:{user:null},error:{message:'Email not confirmed'}}),signOut:async()=>({error:null})}})},
  '@/lib/auth-rate-limit':{limitAuth:async()=>{}},
  '@/lib/student-onboarding':{provisionAndDestination:async()=>{provisionCalls++;}},
 });
 const response=await route.POST(request('/api/auth/login',{email:'student@nitp.ac.in',password:'safe-login-password'}));
 assert.equal(response.status,401);assert.equal(adminWrites,0);assert.equal(provisionCalls,0);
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

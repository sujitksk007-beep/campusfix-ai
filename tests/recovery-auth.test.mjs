import test from 'node:test';
import assert from 'node:assert/strict';
import {setupDatabase} from './database-fixture.mjs';
import {loadTs} from './load-ts.mjs';
const id=n=>`81000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const hash='c'.repeat(64);
async function fixture(){const db=await setupDatabase();await db.exec(`insert into auth.users values('${id(1)}','admin@example.com',now()); insert into profiles(id,email,full_name,role) values('${id(1)}','admin@example.com','Admin','admin'); insert into hostels(id,name) values('${id(2)}','Hostel A'),('${id(3)}','Hostel B');`);return db;}
async function invite(db){await db.query("select manage_college_staff($1,'worker@example.com','Worker','IT Services',null,$2,true)",[id(1),[id(2)]]);}
async function issue(db,identifier='worker@example.com',staff=true){await db.query('select issue_college_credential($1,$2,$3,$4,$5)',[id(1),identifier,identifier,hash,staff]);}
test('withdrawn student approval and revoked staff invitations invalidate outstanding activation',async()=>{
 const db=await fixture();try{
 await invite(db);await issue(db);await db.query("select manage_college_staff($1,'worker@example.com','','',null,'{}',false)",[id(1)]);
 assert.equal((await db.query('select * from consume_college_credential($1,$2)',['worker@example.com',hash])).rows.length,0);
 await db.exec("insert into student_admissions(email,enrollment_number,full_name,status) values('student@example.com','REG1','Student','approved')");await assert.rejects(issue(db,'reg1',false));
 await db.query("select manage_college_account($1,'reject','student@example.com','{}')",[id(1)]);
 assert.equal((await db.query('select * from consume_college_credential($1,$2)',['reg1',hash])).rows.length,0);
 }finally{await db.close();}
});
test('activation finalization rechecks invitation and uses current department; staff lifecycle keeps one stable identity',async()=>{
 const db=await fixture();try{
 await invite(db);await issue(db);await db.query('select * from consume_college_credential($1,$2)',['worker@example.com',hash]);
 await db.query('insert into auth.users values($1,$2,now())',[id(4),'worker@example.com']);
 await db.query("select manage_college_staff($1,'worker@example.com','','',null,'{}',false)",[id(1)]);
 await assert.rejects(db.query('select finish_college_activation($1,$2,$3)',['worker@example.com',hash,id(4)]));
 await invite(db);await issue(db);await db.query('select * from consume_college_credential($1,$2)',['worker@example.com',hash]);
 await db.query("select manage_college_staff($1,'worker@example.com','Worker Updated','Electrical Maintenance',null,$2,true)",[id(1),[id(3)]]);
 await db.query('select finish_college_activation($1,$2,$3)',['worker@example.com',hash,id(4)]);
 assert.equal((await db.query('select department from profiles where id=$1',[id(4)])).rows[0].department,'Electrical Maintenance');
 assert.deepEqual((await db.query('select hostel_id from staff_hostels where profile_id=$1',[id(4)])).rows.map(r=>r.hostel_id),[id(3)]);
 await db.query("select manage_college_account($1,'deactivate',$2,'{}')",[id(1),id(4)]);
 assert.equal((await db.query("select active from staff_invites where email='worker@example.com'")).rows[0].active,false);
 await db.query("select manage_college_account($1,'activate',$2,'{}')",[id(1),id(4)]);
 assert.equal((await db.query("select active from staff_invites where email='worker@example.com'")).rows[0].active,true);
 }finally{await db.close();}
});
test('existing real-email staff identity cannot be duplicated by college activation',async()=>{
 const db=await fixture();try{await invite(db);await db.query('insert into auth.users values($1,$2,now())',[id(4),'worker@example.com']);await db.query("insert into profiles(id,email,full_name,role,department) values($1,'worker@example.com','Worker','staff','IT Services')",[id(4)]);await issue(db);await db.query('select * from consume_college_credential($1,$2)',['worker@example.com',hash]);await db.query('select finish_college_activation($1,$2,$3)',['worker@example.com',hash,id(4)]);assert.equal((await db.query("select count(*)::int n from profiles where email='worker@example.com'")).rows[0].n,1);}finally{await db.close();}
});
test('Supabase staff onboarding never attempts email delivery',async()=>{
 let emails=0;const http=loadTs('lib/http.ts');const route=loadTs('app/api/admin/staff/route.ts',{'@/lib/auth-provider':{authProvider:()=> 'supabase'},'@/lib/auth':{normalizeEmail:v=>v,requireUser:async()=>({profile:{id:id(1)},db:{rpc:async()=>({data:{activation_status:'PENDING_ACTIVATION'},error:null}),auth:{admin:{inviteUserByEmail:async()=>{emails++;return {error:null};}}}}})},'@/lib/http':http});
 const response=await route.POST(new Request('http://localhost:3000/api/admin/staff',{method:'POST',headers:{Origin:'http://localhost:3000','Content-Type':'application/json'},body:JSON.stringify({name:'Worker',email:'worker@example.com',department:'IT Services',hostel_ids:[id(2)]})}));
 assert.equal(response.status,201);assert.equal(emails,0);assert.equal((await response.json()).activation_required,true);
});

test('fresh JWTs from a revoked login session stay denied by API and RLS; a new session works',async()=>{
 const db=await fixture();try{
 await db.exec(`create table auth.sessions(id uuid primary key,user_id uuid,created_at timestamptz);
 create or replace function auth.jwt() returns jsonb language sql stable as $$ select jsonb_build_object('sub',current_setting('request.jwt.claim.sub',true),'iat',current_setting('request.jwt.claim.iat',true),'session_id',current_setting('request.jwt.claim.session_id',true)) $$;`);
 await db.query('insert into auth.users values($1,$2,now())',[id(4),'worker@example.com']);
 await db.query("insert into profiles(id,email,full_name,role,department,session_invalid_before) values($1,'worker@example.com','Staff','staff','IT Services',1000)",[id(4)]);
 await db.query('insert into auth.sessions values($1,$2,to_timestamp(999)),($3,$2,to_timestamp(1001))',[id(5),id(4),id(6)]);
 assert.equal((await db.query('select college_session_valid($1,$2) valid',[id(4),id(5)])).rows[0].valid,false);
 await db.query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claim.iat','2000',false),set_config('request.jwt.claim.session_id',$2,false)",[id(4),id(5)]);
 await db.exec('set role authenticated');assert.equal((await db.query('select campusfix_profile_id() id')).rows[0].id,null);
 await db.query("select set_config('request.jwt.claim.session_id',$1,false)",[id(6)]);assert.equal((await db.query('select campusfix_profile_id() id')).rows[0].id,id(4));
 await assert.rejects(db.query('select college_session_valid($1,$2)',[id(4),id(6)]),e=>e.code==='42501');
 await db.exec('reset role');await db.query('delete from auth.sessions where id=$1',[id(6)]);
 assert.equal((await db.query('select campusfix_profile_id() id')).rows[0].id,null);
 }finally{await db.close();}
 const profile={id:id(4),email:'worker@example.com',role:'staff',active:true,session_invalid_before:1000};
 const auth=loadTs('lib/auth.ts',{'./auth-provider':{authProvider:()=> 'supabase'},'./supabase-server':{
 createServerPkceClient:async()=>({auth:{getUser:async()=>({data:{user:{...profile,email_confirmed_at:'2026-01-01'}}}),getClaims:async()=>({data:{claims:{iat:2000,session_id:id(5)}}})}}),
 createServiceClient:()=>({from:()=>({select(){return this;},eq(){return this;},maybeSingle:async()=>({data:profile})}),rpc:async()=>({data:false})})}});
 await assert.rejects(auth.requireUser(),/session was revoked/);
});

test('staff directory joins activated alias by stable profile ID and exposes one editable original email',async()=>{
 const records={staff_invites:[{email:'worker@example.com',full_name:'Worker'}],profiles:[{id:id(4),email:'worker@example.com',full_name:'Worker',role:'staff',active:true}],college_credentials:[{identifier:'worker@example.com',user_id:id(4)}]};
 const route=loadTs('app/api/admin/staff/route.ts',{'@/lib/auth':{requireUser:async()=>({db:{from:table=>({select(){return this;},order(){return this;},eq(){return this;},then:resolve=>resolve({data:records[table],error:null})})}})}});
 const response=await route.GET();assert.equal(response.status,200);const body=await response.json();assert.equal(body.staff.length,1);assert.equal(body.staff[0].email,'worker@example.com');assert.equal(body.staff[0].id,id(4));
});

test('college bootstrap creates exactly one admin and is unavailable to browser roles',async()=>{
 const db=await setupDatabase();try{
 await db.query('insert into auth.users values($1,$2,now()),($3,$4,now())',[id(1),'admin@login.campusfix.invalid',id(2),'other@login.campusfix.invalid']);
 await db.exec('set role authenticated');await assert.rejects(db.query("select college_bootstrap_admin($1,'Admin')",[id(1)]),e=>e.code==='42501');await db.exec('reset role');
 await db.query("select college_bootstrap_admin($1,'Admin')",[id(1)]);
 assert.equal((await db.query('select role from profiles where id=$1',[id(1)])).rows[0].role,'admin');
 await assert.rejects(db.query("select college_bootstrap_admin($1,'Other')",[id(2)]),e=>e.code==='42501');
 }finally{await db.close();}
});

test('unified password route returns stored roles only, rejects inactive accounts and limits before login',async()=>{
 for(const role of ['student','staff','admin']){
 let signedOut=0,signins=0;let active=true,allowed=true;
 const http=loadTs('lib/http.ts');
 const route=loadTs('app/api/auth/login/route.ts',{'@/lib/http':http,'./http':http,'@/lib/auth':{requireUser:async()=>{if(!active)throw new http.HttpError(403,'Inactive');return {profile:{role}};}},'@/lib/auth-provider':{authProvider:()=> 'supabase'},'@/lib/supabase-server':{
 createServiceClient:()=>({rpc:async()=>({data:allowed,error:null}),from:()=>({select(){return this;},eq(){return this;},single:async()=>({data:{role,active}})})}),
 createServerPkceClient:async()=>({auth:{signInWithPassword:async args=>{signins++;assert.equal(args.email,'user@nitp.ac.in');return {data:{user:{id:id(4)}}};},signOut:async()=>{signedOut++;return {};}}})}});
 const request=()=>new Request('http://localhost:3000/api/auth/login',{method:'POST',headers:{Origin:'http://localhost:3000','Content-Type':'application/json'},body:JSON.stringify({email:'user@nitp.ac.in',password:'long-test-password',role:'admin'})});
 const response=await route.POST(request());assert.equal(response.status,200);assert.equal((await response.json()).role,role);
 active=false;assert.equal((await route.POST(request())).status,403);assert.equal(signedOut,1);
 allowed=false;assert.equal((await route.POST(request())).status,429);assert.equal(signins,2);
 }
});


import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTs} from './load-ts.mjs';
import {setupDatabase} from './database-fixture.mjs';
const uid='93000000-0000-4000-8000-000000000001';
test('Google proof rejects missing hosted domain, spoofed metadata and wrong college',()=>{
 const {assertGoogleInstitution}=loadTs('lib/student-onboarding.ts');
 const user={id:uid,email:'person@nitp.ac.in',email_confirmed_at:'2026-01-01',identities:[{provider:'google',identity_data:{email:'person@nitp.ac.in',email_verified:true,iss:'https://accounts.google.com',sub:'provider-subject',custom_claims:{hd:'nitp.ac.in'}}}]};
 assert.doesNotThrow(()=>assertGoogleInstitution(user));
 for(const patch of [{custom_claims:{}},{custom_claims:{hd:'sub.nitp.ac.in'}},{email_verified:false},{iss:'attacker'},{sub:''},{email:'person@gmail.com'}]){
  const changed=structuredClone(user);Object.assign(changed.identities[0].identity_data,patch);assert.throws(()=>assertGoogleInstitution(changed),e=>e.status===403);
 }
 assert.throws(()=>assertGoogleInstitution({...user,identities:[],user_metadata:user.identities[0].identity_data}),e=>e.status===403);
});
test('SQL onboarding requires trusted proof and provider password, never roster; stable ID and deactivation enforced',async()=>{
 const db=await setupDatabase();try{
  await db.query('insert into auth.users values($1,$2,now())',[uid,'person@nitp.ac.in']);
  await assert.rejects(db.query('select provision_verified_profile($1,false)',[uid]),e=>e.code==='42501');
  const claims={email:'person@nitp.ac.in',email_verified:true,iss:'https://accounts.google.com',sub:'stable-google-sub'};
  await db.query("insert into auth.identities(user_id,provider,identity_data) values($1,'google',$2)",[uid,claims]);
  await assert.rejects(db.query('select provision_verified_profile($1,false)',[uid]),e=>e.code==='42501');
  await db.query("update auth.identities set identity_data=$1",[{...claims,custom_claims:{hd:'nitp.ac.in'}}]);
  await db.query('select provision_verified_profile($1,false)',[uid]);
  assert.equal((await db.query('select count(*)::int n from student_admissions')).rows[0].n,0);
  await assert.rejects(db.query('select complete_student_onboarding($1,true)',[uid]),e=>e.code==='42501');
  await assert.rejects(db.query('select complete_student_onboarding($1,false)',[uid]),e=>e.code==='42501');
  await db.exec('alter table auth.users add column encrypted_password text');
  await db.query("update auth.users set encrypted_password='provider-test-hash' where id=$1",[uid]);
  await db.query('select complete_student_onboarding($1,false)',[uid]);
  await db.query('select provision_verified_profile($1,false)',[uid]);
  assert.equal((await db.query('select count(*)::int n from profiles')).rows[0].n,1);
  await db.exec('set role authenticated');
  await assert.rejects(db.query('select record_student_email_verification($1)',[uid]),e=>e.code==='42501');
  await assert.rejects(db.query('select * from student_identity_verifications'),e=>e.code==='42501');
  await db.exec('reset role');await db.query('update profiles set active=false where id=$1',[uid]);
  await assert.rejects(db.query('select provision_verified_profile($1,false)',[uid]),e=>e.code==='42501');
 }finally{await db.close();}
});
function passwordHarness({hasPassword=false,updateError=null,expired=false}={}){
 let updates=0,complete=0;let stored=hasPassword;
 const route=loadTs('app/api/auth/student-password/route.ts',{'@/lib/student-setup-context':{studentSetupContext:async()=>{
  if(expired)throw Object.assign(new Error('Expired'),{status:401});
  return {user:{id:uid},hasPassword,auth:{auth:{updateUser:async()=>{updates++;if(!updateError)stored=true;return {error:updateError};}}},db:{rpc:async name=>{if(name==='student_password_status')return {data:stored,error:null};if(name==='complete_student_onboarding'){complete++;return {error:null};}throw Error(name);}}};
 }}});
 return {route,get updates(){return updates;},get complete(){return complete;}};
}
const request=()=>new Request('http://localhost:3000/api/auth/student-password',{method:'POST',headers:{origin:'http://localhost:3000','content-type':'application/json'},body:JSON.stringify({password:'Long-unique-new-password'})});
test('first password uses authenticated updateUser, confirms provider storage then completes onboarding',async()=>{const h=passwordHarness();const r=await h.route.POST(request());assert.equal(r.status,200);assert.equal(h.updates,1);assert.equal(h.complete,1);});
test('existing password or retry after saved password does not overwrite it',async()=>{const h=passwordHarness({hasPassword:true});assert.equal((await h.route.POST(request())).status,200);assert.equal(h.updates,0);assert.equal(h.complete,1);});
test('provider policy/reverification failure never completes onboarding',async()=>{const h=passwordHarness({updateError:{code:'reauthentication_needed'}});assert.equal((await h.route.POST(request())).status,400);assert.equal(h.complete,0);});
test('foreign-origin password changes never reach provider',async()=>{const h=passwordHarness();const r=await h.route.POST(new Request('http://localhost:3000/api/auth/student-password',{method:'POST',headers:{origin:'https://attacker.invalid'}}));assert.equal(r.status,403);assert.equal(h.updates,0);});

import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTs} from './load-ts.mjs';
const origin='http://localhost:3000';
const id='00000000-0000-4000-8000-000000000001';
function harness(role='admin',options={}){
 const calls=[];
 const http=loadTs('lib/http.ts');const {HttpError}=http;
 const {normalizeEmail}=loadTs('lib/auth.ts');
 const routes=loadTs('app/api/admin/accounts/route.ts',{
  '@/lib/http':http,'./http':http,
  '@/lib/auth':{normalizeEmail,requireUser:async roles=>{if(!roles.includes(role))throw new HttpError(403,'Forbidden');return {profile:{id,role},db:{rpc:async(name,args)=>{calls.push({name,args});return {error:options.error||null};}}};}},
  '@/lib/revoke-account-sessions':{revokeAccountSessions:async()=>options.warning},
 });
 return {...routes,calls};
}
function request(body,site=origin){return new Request(`${origin}/api/admin/accounts`,{method:'POST',headers:{origin:site,'Content-Type':'application/json'},body:JSON.stringify(body)});}
test('student and staff cannot manage accounts or approve themselves',async()=>{
 for(const role of ['student','staff']){const h=harness(role);assert.equal((await h.POST(request({action:'grant_admin',target:id}))).status,403);assert.equal((await h.GET(new Request(`${origin}/api/admin/accounts`))).status,403);assert.equal(h.calls.length,0);}
});
test('management rejects cross-origin writes and unsupported actions before mutation',async()=>{
 const h=harness();assert.equal((await h.POST(request({action:'activate',target:id},'https://attacker.invalid'))).status,403);
 for(const body of [{action:'set_role',role:'admin'},{action:'activate',target:'injection'},{action:'import',rows:[null]},{action:'import',rows:[]}])assert.equal((await h.POST(request(body))).status,400);
 assert.equal(h.calls.length,0);
});
test('admin actor comes from verified context; roster is normalized and bounded',async()=>{
 const h=harness();const response=await h.POST(request({action:'import',actor:'attacker',rows:[{email:' Student@Nitp.ac.in ',name:' Student ',enrollment:' REG-01 '}]}));
 assert.equal(response.status,200);assert.equal(h.calls[0].args.p_actor,id);assert.deepEqual(h.calls[0].args.p_data.rows,[{email:'student@nitp.ac.in',name:'Student',enrollment:'REG-01'}]);
 assert.equal((await h.POST(request({action:'import',rows:Array(501).fill({})}))).status,400);
});
test('account guard failures and incomplete provider revocation are visible to administrators',async()=>{
 assert.equal((await harness('admin',{error:{code:'42501',message:'denied'}}).POST(request({action:'deactivate',target:id}))).status,403);
 const response=await harness('admin',{warning:'Retry provider revocation'}).POST(request({action:'deactivate',target:id}));assert.equal((await response.json()).warning,'Retry provider revocation');
});
test('admission form cannot choose its email, role or actor',async()=>{
 let called=false;
 const routes=loadTs('app/api/admission/route.ts',{
  '@/lib/admission':{admissionIdentity:async()=>({subject:'user_real',issuer:'https://real',email:'real@example.com'})},
  '@/lib/supabase-server':{createServiceClient:()=>({rpc:async(name,args)=>{called=true;assert.equal(args.p_email,'real@example.com');return {error:null};}})},
 });
 assert.equal((await routes.POST(request({name:'Student',enrollment:'E1',role:'admin'}))).status,400);assert.equal(called,false);
 assert.equal((await routes.POST(request({name:'Student',enrollment:'E1'}))).status,200);assert.equal(called,true);
});


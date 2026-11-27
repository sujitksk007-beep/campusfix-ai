import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTs} from './load-ts.mjs';

function harness({method='otp',age=0,exchangeError=false}={}) {
 let grants=0,signouts=0;
 const user={id:'verified-user',email:'person@nitp.ac.in',email_confirmed_at:'2026-01-01'};
 const auth={auth:{
  exchangeCodeForSession:async()=>({data:{user,session:{}},error:exchangeError?{}:null}),
  setSession:async()=>({error:exchangeError?{}:null}),
  getUser:async()=>({data:{user},error:null}),
  getClaims:async()=>({data:{claims:{session_id:'provider-session',amr:[{method,timestamp:Date.now()/1000-age}]}},error:null}),
  signOut:async()=>{signouts++;return {error:null};},
 }};
 const overrides={
  '@/lib/supabase-server':{createServerPkceClient:async()=>auth,createServiceClient:()=>({})},
  '@/lib/recovery-session':{allowPasswordRecovery:async(id,session)=>{assert.equal(id,user.id);assert.equal(session,'provider-session');grants++;}},
  '@/lib/auth-provider':{authProvider:()=> 'supabase'},
  '@/lib/student-onboarding':{provisionAndDestination:async()=>'/student'},
 };
 return {route:path=>loadTs(path,overrides),get grants(){return grants;},get signouts(){return signouts;}};
}

test('PKCE recovery reaches password recovery only after verified recent email exchange',async()=>{
 const h=harness();const r=await h.route('app/auth/callback/route.ts').GET(new Request('http://localhost:3000/auth/callback?code=one-time&flow=recovery'));
 assert.equal(new URL(r.headers.get('location')).pathname,'/auth/recovery');assert.equal(h.grants,1);
});
test('recovery routing hint cannot authorize password, stale, or failed provider sessions',async()=>{
 for(const options of [{method:'password'},{age:1000},{exchangeError:true}]){
  const h=harness(options);const r=await h.route('app/auth/callback/route.ts').GET(new Request('http://localhost:3000/auth/callback?code=bad&flow=recovery'));
  assert.equal(new URL(r.headers.get('location')).pathname,'/login');assert.equal(h.grants,0);
 }
 const h=harness();const r=await h.route('app/auth/callback/route.ts').GET(new Request('http://localhost:3000/auth/callback?flow=recovery'));
 assert.equal(new URL(r.headers.get('location')).pathname,'/auth/email-session');assert.equal(new URL(r.headers.get('location')).search,'?flow=recovery');assert.equal(h.grants,0);
});
test('fragment recovery validates provider session before issuing session-bound recovery grant',async()=>{
 for(const [options,expected] of [[{},200],[{method:'password'},403],[{age:1000},403],[{exchangeError:true},401]]){
  const h=harness(options);const r=await h.route('app/api/auth/email-session/route.ts').POST(new Request('http://localhost:3000/api/auth/email-session',{method:'POST',headers:{origin:'http://localhost:3000','content-type':'application/json'},body:JSON.stringify({access_token:'test-only',refresh_token:'test-only',flow:'recovery'})}));
  assert.equal(r.status,expected);assert.equal(h.grants,expected===200?1:0);
  if(expected===200)assert.equal((await r.json()).redirect,'/auth/recovery');
 }
});

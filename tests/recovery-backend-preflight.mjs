// Read-only hosted readiness. No records, hosts, keys or raw provider errors are printed.
import {createClient} from '@supabase/supabase-js';
import {writeFile} from 'node:fs/promises';
const db=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL,process.env.SUPABASE_SERVICE_ROLE_KEY,{db:{retry:false},auth:{persistSession:false,autoRefreshToken:false},global:{fetch:(input,init)=>fetch(input,{...init,signal:AbortSignal.timeout(12000)})}});
const results={at:new Date().toISOString(),readOnly:true,providerExplicit:!!process.env.NEXT_PUBLIC_AUTH_PROVIDER,effectiveProvider:process.env.NEXT_PUBLIC_AUTH_PROVIDER||'supabase',checks:[]};
await Promise.all(['student_admissions','college_credentials','account_audit','institution_settings','storage_policy','auth_attempts','hostel_rooms'].map(async table=>{const {error,status}=await db.from(table).select('*').limit(0);results.checks.push({table,ready:!error,status,errorCode:error?.code||null});}));
const identities=await db.from('profiles').select('id',{head:true,count:'exact'}).not('clerk_user_id','is',null);
results.legacyIdentityCheck={ready:!identities.error,present:identities.error?null:identities.count>0};
const sessions=await db.rpc('college_session_valid',{p_user:null,p_session:null});
results.sessionGuard={ready:!sessions.error,errorCode:sessions.error?.code||null};
console.log(JSON.stringify(results,null,2));await writeFile('test-results/recovery-backend-readiness.json',JSON.stringify(results,null,2));

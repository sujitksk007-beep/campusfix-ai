// Read-only setup checks. Never print key values, profile records, or provider error bodies.
import { createClient } from '@supabase/supabase-js';
import { writeFile } from 'node:fs/promises';
const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.SUPABASE_SERVICE_ROLE_KEY;
if(!url||!key)throw new Error('Supabase configuration missing');
const db=createClient(url,key,{db:{retry:false},auth:{persistSession:false,autoRefreshToken:false},global:{fetch:(input,init)=>fetch(input,{...init,signal:AbortSignal.timeout(12000)})}});
const result={at:new Date().toISOString(),readOnly:true,checks:[]};
const deadline=setTimeout(async()=>{result.timedOut=true;console.log(JSON.stringify(result,null,2));await writeFile('test-results/overhaul/backend-preflight.json',JSON.stringify(result,null,2));process.exit(2);},20000);
await Promise.all([['profiles','id,clerk_user_id,clerk_issuer'],['complaints','id,queue_rank'],['complaint_attachments','id'],['complaint_assignments','id']].map(async([table,columns])=>{
  const {error,status}=await db.from(table).select(columns).limit(0);
  result.checks.push({table,ready:!error,httpStatus:status,errorCode:error?.code||null});
}));
const {data,error}=await db.storage.getBucket('complaint-evidence');
result.storage={exists:error?null:true,private:data?data.public===false:null,errorCode:error?.name||null};
console.log(JSON.stringify(result,null,2));await writeFile('test-results/overhaul/backend-preflight.json',JSON.stringify(result,null,2));
clearTimeout(deadline);


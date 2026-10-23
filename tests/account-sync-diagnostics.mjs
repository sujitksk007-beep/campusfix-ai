// Read-only diagnostics. Never prints configured hosts, keys, records or raw error bodies.
import dns from 'node:dns/promises';
import { mkdir, writeFile } from 'node:fs/promises';
const host=new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).hostname;
const result={timestamp:new Date().toISOString(),checks:[]};
try {await dns.lookup(host);result.checks.push({stage:'system_dns',ok:true});}
catch(e){result.checks.push({stage:'system_dns',ok:false,code:e.code});}
for(const name of [host,'supabase.com']) {
 try {
  const r=await fetch('https://dns.google/resolve?name='+encodeURIComponent(name),{signal:AbortSignal.timeout(10000)});
  const b=await r.json(); result.checks.push({stage:name===host?'database_public_dns':'control_public_dns',status:b.Status,answers:b.Answer?.length??0});
 } catch(e) {result.checks.push({stage:'public_dns',code:e.cause?.code??e.name});}
}
const started=performance.now();
try {
 const r=await fetch(process.env.NEXT_PUBLIC_SUPABASE_URL+'/rest/v1/profiles?select=id,clerk_user_id,clerk_issuer&limit=0',{headers:{apikey:process.env.SUPABASE_SERVICE_ROLE_KEY,Authorization:'Bearer '+process.env.SUPABASE_SERVICE_ROLE_KEY},signal:AbortSignal.timeout(12000)});
 const b=await r.json();result.checks.push({stage:'profile_read',status:r.status,databaseCode:b.code??null,durationMs:Math.round(performance.now()-started)});
} catch(e){result.checks.push({stage:'profile_read',code:e.cause?.code??e.name,durationMs:Math.round(performance.now()-started)});}
await mkdir('test-results/account-sync',{recursive:true});
await writeFile('test-results/account-sync/diagnostics.json',JSON.stringify(result,null,2));
console.log(JSON.stringify(result,null,2));

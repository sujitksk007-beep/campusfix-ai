// Operator-only command. Never expose this command or service key through an HTTP route.
import { createClient } from '@supabase/supabase-js';
const subject=process.argv[2];
if(!/^user_[A-Za-z0-9]+$/.test(subject||''))throw new Error('Usage: node --env-file=.env.local scripts/bootstrap-admin.mjs user_CLERK_ID');
const secret=process.env.CLERK_SECRET_KEY;
if(!secret)throw new Error('CLERK_SECRET_KEY is required.');
const response=await fetch(`https://api.clerk.com/v1/users/${encodeURIComponent(subject)}`,{headers:{Authorization:`Bearer ${secret}`},signal:AbortSignal.timeout(15000)});
if(!response.ok)throw new Error(`Clerk identity check failed (${response.status}).`);
const user=await response.json();
const email=user.email_addresses.find(item=>item.id===user.primary_email_address_id);
if(user.id!==subject||email?.verification?.status!=='verified')throw new Error('The administrator must first verify their primary email through the common signup screen.');
const key=process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY||'';
const host=Buffer.from(key.replace(/^pk_(test|live)_/,''),'base64').toString().replace(/\$$/,'');
if(!/^[a-zA-Z0-9.-]+$/.test(host))throw new Error('Invalid Clerk publishable key.');
const db=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL,process.env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}});
const {error}=await db.rpc('bootstrap_college_admin',{p_subject:subject,p_issuer:`https://${host}`,p_email:email.email_address.toLowerCase(),p_name:[user.first_name,user.last_name].filter(Boolean).join(' ').slice(0,120)||'College administrator'});
if(error)throw new Error(error.code==='42501'?'Bootstrap is closed: an administrator already exists. Ask an existing administrator to manage access.':`Bootstrap failed (${error.code}); verify migrations and configuration.`);
console.log('Initial administrator provisioned. Sign in through the common login screen. Bootstrap is now closed.');

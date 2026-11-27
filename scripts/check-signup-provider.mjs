import {writeFile} from 'node:fs/promises';
const response=await fetch(process.env.NEXT_PUBLIC_SUPABASE_URL+'/auth/v1/settings',{headers:{apikey:process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY},signal:AbortSignal.timeout(12000)});
if(!response.ok)throw Error('Provider settings unavailable: '+response.status);
const settings=await response.json();
const report={at:new Date().toISOString(),provider:process.env.NEXT_PUBLIC_AUTH_PROVIDER||'supabase',googleEnabled:settings.external?.google===true,emailEnabled:settings.external?.email===true,signupDisabled:settings.disable_signup===true,emailAutoConfirm:settings.mailer_autoconfirm===true,applicationEmailDeliveryGate:process.env.AUTH_EMAIL_DELIVERY_READY==='true'};
await writeFile('test-results/signup-provider.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));

// Owner-authorized acceptance: an existing verified admin, no password/role changes.
// Tokens stay in memory, never in output, screenshots, URLs or storage-state files.
import { createClient } from '@supabase/supabase-js';
import { createServerClient } from '@supabase/ssr';
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
const base = new URL(process.env.APP_URL).origin;
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const db = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession:false, autoRefreshToken:false } });
const { data: admins, error } = await db.from('profiles').select('id,email,active').eq('role','admin');
assert.equal(error,null); assert.equal(admins.length,1); assert.equal(admins[0].active,true);
const owner = admins[0];
const identity = await db.auth.admin.getUserById(owner.id);
assert.equal(identity.data.user.email,owner.email); assert.ok(identity.data.user.email_confirmed_at);
const generated = await db.auth.admin.generateLink({type:'magiclink',email:owner.email});
assert.equal(generated.error,null); assert.equal(generated.data.user.id,owner.id);
const jar = new Map();
const auth = createServerClient(url,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,{cookies:{getAll:()=>[...jar.values()],setAll:values=>values.forEach(c=>jar.set(c.name,c))}});
const verified = await auth.auth.verifyOtp({type:'magiclink',token_hash:generated.data.properties.hashed_token});
assert.equal(verified.error,null); assert.equal(verified.data.user.id,owner.id);
const browser = await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
const report={at:new Date().toISOString(),method:'Owner-authorized provider magic link verified in memory; existing verified admin; password sign-in not tested',checks:[]};
try {
 const context=await browser.newContext({viewport:{width:1440,height:1000}});
 await context.addCookies([...jar.values()].filter(c=>c.value).map(c=>({name:c.name,value:c.value,url:base,httpOnly:false,secure:base.startsWith('https:'),sameSite:'Lax'})));
 const page=await context.newPage();
 await page.goto(base+'/admin'); await page.waitForURL(base+'/admin');
 await page.getByRole('button',{name:'Sign out',exact:true}).first().waitFor();
 assert.ok(!(await page.locator('body').innerText()).includes('Database setup is incomplete'));
 report.checks.push('Existing admin authenticates with real Supabase session and Admin Dashboard loads');
 await page.reload(); await page.getByRole('button',{name:'Sign out',exact:true}).first().waitFor();
 report.checks.push('Session restored after page reload');
 const denied=await context.request.post(base+'/api/admin/accounts',{headers:{Origin:base},data:{action:'invalid-test-action'}});
 assert.ok([400,422].includes(denied.status()),'Authenticated request should reach validation');
 report.checks.push('Authenticated admin API reaches input validation');
 await page.getByRole('button',{name:'Sign out',exact:true}).first().click(); await page.waitForURL(base+'/login');
 const after=await context.request.get(base+'/api/admin/accounts'); assert.equal(after.status(),401);
 report.checks.push('Logout clears access; protected API rejects signed-out session');
 await context.close();
 report.passed=true;
} finally {
 await auth.auth.signOut({scope:'local'});
 await browser.close();
 await writeFile('test-results/emergency-admin-acceptance.json',JSON.stringify(report,null,2));
 console.log(JSON.stringify(report,null,2));
}

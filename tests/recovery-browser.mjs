import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {writeFile} from 'node:fs/promises';
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
const base='http://127.0.0.1:3102',id='81000000-0000-4000-8000-000000000004',hostel='81000000-0000-4000-8000-000000000002';
const results={scope:'Isolated browser API fixtures; not hosted sessions',checks:[]};
try{
 for(const width of [320,390,1280])for(const role of ['student','staff','admin']){
 const context=await browser.newContext({viewport:{width,height:900}});const page=await context.newPage();const errors=[];let loginBody;
 page.on('pageerror',e=>errors.push(e.message));
 await context.route('**/api/**',async route=>{const req=route.request(),path=new URL(req.url()).pathname;let data;
 if(path==='/api/auth/college'){loginBody=req.postDataJSON();data={role};}
 else if(path==='/api/me')data={profile:{id,role,active:true,email:'test@example.com',full_name:'Test User',department:'IT Services',staff_hostels:[{hostel_id:hostel}]}};
 else if(path==='/api/notifications')data={notifications:[],unread:0};
 else if(path==='/api/complaints')data={complaints:[],next_cursor:null};
 else if(path==='/api/complaints/stats')data={stats:{total:0,pending:0,active:0,resolved:0}};
 else if(path==='/api/hostels')data={hostels:[{id:hostel,name:'Test Hostel',active:true}]};
 else if(path==='/api/admin/staff')data=req.method()==='POST'?{staff:{},activation_required:true}:{staff:[]};
 else if(path==='/api/auth/logout')data={success:true};
 else throw Error('Missing fixture: '+path);
 await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(data)});});
 await page.goto(base+'/login');await page.getByLabel('Enrollment number / staff login ID').fill('reg001');await page.getByLabel('Password',{exact:true}).fill('test-password-only');
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 await page.getByRole('button',{name:'Sign in',exact:true}).click();await page.waitForURL(base+'/'+role);await page.locator('#workspace h1').waitFor();assert.equal(loginBody.role,undefined);
 if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth))console.log(await page.evaluate(()=>[...document.querySelectorAll('*')].filter(e=>e.getBoundingClientRect().right>innerWidth+1).map(e=>({tag:e.tagName,cls:e.className,text:e.textContent?.slice(0,80),width:e.getBoundingClientRect().width})).slice(-15)));
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,role+' dashboard '+width);
 if(role==='admin'){
 await page.goto(base+'/admin/staff');await page.locator('form input[type=text]').fill('New Worker');await page.locator('form input[type=email]').fill('new@example.com');await page.getByLabel('Test Hostel',{exact:true}).check();
 assert.equal(await page.locator('form input[type=tel]').getAttribute('required'),null);await page.locator('form button[type=submit]').click();await page.getByText(/For a new account or recovery, issue a credential/).waitFor();
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,'staff directory '+width);
 if(width===390)await page.screenshot({path:'test-results/recovery-staff-mobile.png',fullPage:true});
 }
 await page.goto(base+'/login');await page.getByRole('button',{name:'Activate account / recover access'}).click();await page.getByLabel('College-issued credential').fill('x'.repeat(43));await page.getByLabel('Enrollment number / staff login ID').fill('reg001');await page.getByLabel('Choose a password').fill('test-password-only');await page.getByRole('button',{name:'Activate account',exact:true}).click();await page.waitForURL(base+'/'+role);assert.equal(loginBody.credential,'x'.repeat(43));
 await page.locator('#workspace h1').waitFor();await page.getByRole('button',{name:'Sign out',exact:true}).click();await page.waitForURL(base+'/login');
 assert.deepEqual(errors,[]);results.checks.push({width,role,loginRouting:true,activationForm:true,dashboard:true,logoutRouting:true});await context.close();
 }
 await writeFile('test-results/recovery-browser.json',JSON.stringify(results,null,2));console.log(JSON.stringify(results,null,2));
}finally{await browser.close();}

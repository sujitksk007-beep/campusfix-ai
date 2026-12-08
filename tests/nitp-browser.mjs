import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { writeFile } from 'node:fs/promises';

const base=process.env.TEST_APP_URL||'http://localhost:3000';
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
const report={at:new Date().toISOString(),scope:'Actual local pages. Registration API is intercepted by isolated fixtures; no email or hosted identity is created.',checks:[]};
try{
 for(const width of [320,390,1280]){
  const context=await browser.newContext({viewport:{width,height:900}}),page=await context.newPage(),errors=[],registrationRequests=[];
  page.on('pageerror',error=>errors.push(error.message));
  await context.route('**/api/auth/register',async route=>{
   const body=route.request().postDataJSON();registrationRequests.push(body);
   if(registrationRequests.length===1)return route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:'Email verification is not available yet. Contact the administrator.'})});
   return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({success:true,message:'If this college email is eligible, a verification link has been sent. Check your inbox and spam folder.'})});
  });
  await page.goto(base+'/login');await page.getByRole('button',{name:'Sign In',exact:true}).waitFor();
  assert.equal(await page.getByLabel('Email address',{exact:true}).count(),1);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  await page.screenshot({path:`test-results/nitp-login-${width}.png`,fullPage:true});
  await page.getByRole('link',{name:'Create Student Account',exact:true}).click();
  await page.waitForURL(base+'/signup');
  await page.getByRole('button',{name:'Send Verification Link',exact:true}).waitFor();
  assert.equal(await page.locator('input[type=password]').count(),0);
  await page.getByLabel('Full Name',{exact:true}).fill('Test Student');
  await page.getByLabel('College Email Address',{exact:true}).fill('invalid@gmail.com');
  await page.getByRole('button',{name:'Send Verification Link',exact:true}).click();
  await page.getByRole('alert').filter({hasText:'@nitp.ac.in'}).waitFor();
  assert.equal(registrationRequests.length,0,'an ineligible email must be rejected before the API call');
  await page.getByLabel('College Email Address',{exact:true}).fill('teststudent@nitp.ac.in');
  await page.getByRole('button',{name:'Send Verification Link',exact:true}).click();
  await page.getByRole('alert').filter({hasText:'not available yet'}).waitFor();
  assert.equal(registrationRequests.length,1);
  assert.deepEqual(Object.keys(registrationRequests[0]).sort(),['email','fullName']);
  await page.getByRole('button',{name:'Send Verification Link',exact:true}).click();
  await page.getByRole('status').filter({hasText:'verification link has been sent'}).waitFor();
  assert.equal(registrationRequests.length,2);
  await page.screenshot({path:`test-results/nitp-signup-${width}.png`,fullPage:true});
  await page.goto(base+'/login');await page.getByRole('button',{name:'Forgot Password?'}).click();
  await page.getByRole('button',{name:'Request recovery email'}).waitFor();
  assert.equal(await page.locator('input[type=password]').count(),0);
  await page.goto(base+'/login#invite='+'x'.repeat(43)+'&email=staff%40example.com');
  await page.getByRole('button',{name:'Set password & activate'}).waitFor();
  assert.equal(await page.getByLabel('Email address',{exact:true}).inputValue(),'staff@example.com');
  assert.equal(new URL(page.url()).hash,'');
  await page.goto(base+'/auth/recovery');await page.getByRole('button',{name:'Save password'}).waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  assert.deepEqual(errors,[]);
  report.checks.push({width,login:true,signupDomainRejected:true,passwordSetOnlyAfterVerification:true,emailDeliveryGateShown:true,genericVerificationSuccess:true,recoveryForm:true,privateInvitationForm:true,noHorizontalOverflow:true});
  await context.close();
 }
 await writeFile('test-results/nitp-browser.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
}finally{await browser.close();}

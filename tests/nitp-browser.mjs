import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { writeFile } from 'node:fs/promises';
const base=process.env.TEST_APP_URL||'http://localhost:3000';
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
const report={at:new Date().toISOString(),scope:'Actual local application pages and invalid signup requests; no successful hosted identity or email delivery is claimed.',checks:[]};
try{
 for(const width of [320,390,1280]){
  const context=await browser.newContext({viewport:{width,height:900}}),page=await context.newPage(),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto(base+'/login');await page.getByRole('button',{name:'Sign In',exact:true}).waitFor();
  assert.equal(await page.getByLabel('Email address',{exact:true}).count(),1);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  await page.screenshot({path:`test-results/nitp-login-${width}.png`,fullPage:true});
  await page.getByRole('link',{name:'Create Student Account',exact:true}).click();
  await page.waitForURL(base+'/signup');
  await page.getByRole('button',{name:'Create Student Account',exact:true}).waitFor();
  await page.getByLabel('College Email Address',{exact:true}).fill('invalid@gmail.com');
  assert.ok((await page.locator('input[type=password]').count()) >= 1);
  assert.equal(await page.getByRole('button',{name:'Continue with Google',exact:true}).count(),0);
  await page.getByRole('button',{name:'Create Student Account',exact:true}).click();
  try { await page.getByRole('alert').filter({hasText:'@nitp.ac.in'}).waitFor(); }
  catch(error){await page.screenshot({path:'test-results/nitp-browser-failure.png',fullPage:true});console.log(await page.locator('body').innerText());throw error;}
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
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
  report.checks.push({width,login:true,signupDomainRejected:true,recoveryForm:true,privateInvitationForm:true,noHorizontalOverflow:true});
  await context.close();
 }
 await writeFile('test-results/nitp-browser.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
}finally{await browser.close();}

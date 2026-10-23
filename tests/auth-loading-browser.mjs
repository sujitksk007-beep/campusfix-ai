import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { writeFile } from 'node:fs/promises';
const base=process.env.TEST_BASE_URL||'http://localhost:3101';
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
try {
  const context=await browser.newContext();const page=await context.newPage();
  await page.route(/clerk\.browser\.js/,route=>route.abort());
  await page.goto(base+'/login',{waitUntil:'domcontentloaded'});
  await page.getByRole('button',{name:'Retry secure sign-in'}).waitFor({timeout:20000});
  assert.equal(await page.getByRole('alert').filter({hasText:'Secure sign-in could not finish loading.'}).count(),1);
  await page.screenshot({path:'test-results/overhaul/auth-provider-unavailable.png',fullPage:true});
  await context.close();
  const real=await browser.newContext();const probe=await real.newPage();await probe.goto(base+'/login',{waitUntil:'domcontentloaded'});
  const providerWidgetReady=await probe.locator('.cl-signIn-root').waitFor({timeout:15000}).then(()=>true,()=>false);
  const result={outageRecoveryPassed:true,providerWidgetReady,credentialsSubmitted:false,liveAuthenticationVerified:false};
  console.log(JSON.stringify(result,null,2));await writeFile('test-results/overhaul/auth-loading.json',JSON.stringify(result,null,2));await real.close();
} finally {await browser.close();}

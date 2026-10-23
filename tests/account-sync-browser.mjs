import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
const browser = await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
try {
 for (const permanent of [false,true]) {
  const page=await browser.newPage(); let calls=0;
  await page.route('**/api/**',async route=>{
   if(new URL(route.request().url()).pathname!=='/api/auth/session') return route.fulfill({json:{complaints:[],profile:{role:'student'},notifications:[]}});
   calls++;
   if(calls===1 || permanent) return route.fulfill({status:503,headers:{'X-Request-ID':'safe-test-reference'},json:{error:permanent?'Database configuration requires review.':'Database temporarily unavailable.',retryable:!permanent}});
   return route.fulfill({json:{profile:{id:'stable-test-id',role:'student'}}});
  });
  await page.goto('http://127.0.0.1:3102/auth/complete');
  await page.getByRole('alert').waitFor();
  assert.equal(calls,1);
  assert.equal(await page.getByText('Support reference: safe-test-reference').count(),1);
  if(permanent) assert.equal(await page.getByRole('button',{name:'Retry account setup'}).count(),0);
  else {await page.getByRole('button',{name:'Retry account setup'}).click(); await page.waitForURL('**/student'); assert.equal(calls,2);}
  await page.close();
 }
 const page=await browser.newPage(); let failures=0;
 await page.route('**/api/auth/session',route=>{failures++;return route.fulfill({status:503,json:{error:'Unavailable',retryable:true}})});
 await page.goto('http://127.0.0.1:3102/auth/complete');
 for(let i=0;i<3;i++){await page.getByRole('button',{name:'Retry account setup'}).click();}
 await page.getByText('Recovery has not succeeded.',{exact:false}).waitFor();
 assert.equal(failures,4);
 assert.equal(await page.getByRole('button',{name:'Retry account setup'}).count(),0);
 await page.close();
 console.log('PASS: recoverable failure retries actual endpoint and opens dashboard; configuration failure shows reference without retry. Isolated UI fixtures, not live authentication.');
} finally {await browser.close();}


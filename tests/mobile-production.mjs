import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {writeFile} from 'node:fs/promises';
const base=process.env.TEST_BASE_URL||'http://localhost:3106';
const report={at:new Date().toISOString(),base,scope:'Local production Next.js; no authenticated load or hosted database/storage load',pwa:{},load:[]};
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
try{
 const context=await browser.newContext({viewport:{width:390,height:844}});const page=await context.newPage();
 await page.goto(base+'/login');await page.evaluate(()=>navigator.serviceWorker.ready);
 const manifest=await (await fetch(base+'/manifest.webmanifest')).json();assert.equal(manifest.display,'standalone');
 for(const icon of manifest.icons){const response=await fetch(base+icon.src);assert.equal(response.status,200);assert.match(response.headers.get('content-type'),/image/);}
 const worker=await fetch(base+'/sw.js');assert.match(worker.headers.get('cache-control'),/no-store/);
 await page.reload();await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
 const cached=await page.evaluate(async()=>{const result=[];for(const key of await caches.keys())for(const request of await (await caches.open(key)).keys())result.push(new URL(request.url).pathname);return result;});
 assert.ok(cached.includes('/offline.html'));assert.ok(cached.every(p=>['/offline.html','/icon.svg'].includes(p)));
 await context.setOffline(true);await page.getByText('Offline — reconnect to submit or view private reports.').waitFor();
 await page.goto(base+'/student');assert.match(await page.textContent('body'),/offline|connection|reconnect/i);
 report.pwa={manifest:true,icons:true,privateCacheEntries:0,offlineNavigation:true,physicalHomeScreenInstallation:false};
 await context.close();
 for(const concurrency of [20,50,100]){
  const start=performance.now();const samples=await Promise.all(Array.from({length:concurrency},async()=>{const start=performance.now();const res=await fetch(base+'/api/complaints',{signal:AbortSignal.timeout(15000)});await res.arrayBuffer();return {ms:performance.now()-start,status:res.status};}));
  const times=samples.map(s=>s.ms).sort((a,b)=>a-b);assert.ok(samples.every(s=>s.status===401));
  report.load.push({concurrency,requests:samples.length,expectedStatus:401,unexpectedErrors:0,p50Ms:times[Math.ceil(times.length*.5)-1],p95Ms:times[Math.ceil(times.length*.95)-1],elapsedMs:performance.now()-start});
 }
 await writeFile('test-results/mobile-production.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
}finally{await browser.close();}

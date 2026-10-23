import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
const base='http://localhost:3103';const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
const results={at:new Date().toISOString(),base,network:'local production server; no authenticated provider writes',pages:[],security:[]};
try{
 for(const width of [320,390,1280]){const context=await browser.newContext({viewport:{width,height:900}});const page=await context.newPage();
 for(const path of ['/','/login']){const response=await page.goto(base+path,{waitUntil:'networkidle'});assert.equal(response.status(),200);await page.getByRole('heading').first().waitFor();assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,`${path} overflows ${width}`);const timing=await page.evaluate(()=>{const n=performance.getEntriesByType('navigation')[0];return {domContentLoadedMs:n.domContentLoadedEventEnd,ttfbMs:n.responseStart-n.requestStart,jsBytes:performance.getEntriesByType('resource').filter(r=>r.name.includes('.js')).reduce((sum,r)=>sum+r.decodedBodySize,0)};});results.pages.push({path,width,...timing});if(width===390)await page.screenshot({path:`test-results/zero-public-${path==='/'?'home':'login'}.png`,fullPage:true});}
 const manifest=await context.request.get(base+'/manifest.webmanifest');assert.equal(manifest.status(),200);assert.equal((await manifest.json()).display,'standalone');
 for(const path of ['/api/admin/storage','/api/admin/accounts','/api/issues','/api/complaints']){const r=await context.request.get(base+path);assert.equal(r.status(),401,path);results.security.push({path,status:r.status()});}
 const csrf=await context.request.post(base+'/api/auth/college',{headers:{Origin:'https://untrusted.invalid'},data:{identifier:'any',password:'not-a-real-password'}});assert.equal(csrf.status(),403);
 await page.goto(base+'/login',{waitUntil:'networkidle'});await page.evaluate(()=>navigator.serviceWorker.ready);await context.setOffline(true);await page.goto(base+'/offline-check');await page.getByRole('heading',{name:"You're offline"}).waitFor();
 const cached=await page.evaluate(async()=>{const result=[];for(const name of await caches.keys()){const cache=await caches.open(name);result.push(...(await cache.keys()).map(r=>new URL(r.url).pathname));}return result;});assert.ok(cached.every(path=>['/offline.html','/icon.svg'].includes(path)));
 await context.close();}
 await writeFile('test-results/zero-cost-public.json',JSON.stringify(results,null,2));console.log(JSON.stringify(results,null,2));
}finally{await browser.close();}

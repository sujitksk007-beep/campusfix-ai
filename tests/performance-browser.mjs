import fs from 'node:fs/promises';
import os from 'node:os';
import { performance } from 'node:perf_hooks';
import { chromium } from 'playwright-core';
const base=process.env.TEST_BASE_URL||'http://localhost:3101';
const label=process.env.BENCH_LABEL||'before-production';
const percentile=(values,p)=>[...values].sort((a,b)=>a-b)[Math.max(0,Math.ceil(values.length*p)-1)];
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
const result={label,base,at:new Date().toISOString(),environment:{os:os.platform(),cpu:os.cpus()[0].model,logicalCpus:os.cpus().length,memoryGB:os.totalmem()/2**30,node:process.version,chrome:browser.version(),network:'local loopback; no CPU/network throttling'},samples:[],limitations:['Unauthenticated real HTTP only. No hosted identity or database latency measured.','LCP is a lab observation, not field CWV. INP and hydration-specific cost are not reliably measured.']};
try{
for(const pathname of ['/','/login']){
const samples=[];
for(let i=0;i<7;i++){
const context=await browser.newContext({viewport:{width:1365,height:900}});const page=await context.newPage();
await page.addInitScript(()=>{window.__metrics={lcp:0,longTaskMs:0};new PerformanceObserver(list=>{for(const e of list.getEntries())window.__metrics.lcp=e.startTime;}).observe({type:'largest-contentful-paint',buffered:true});new PerformanceObserver(list=>{for(const e of list.getEntries())window.__metrics.longTaskMs+=e.duration;}).observe({type:'longtask',buffered:true});});
const start=performance.now();const response=await page.goto(base+pathname,{waitUntil:'domcontentloaded'});await page.getByRole('heading').first().waitFor();await page.waitForTimeout(500);
const metrics=await page.evaluate(()=>{const n=performance.getEntriesByType('navigation')[0];const js=performance.getEntriesByType('resource').filter(e=>/\.js(?:\?|$)/.test(e.name));return{ttfbMs:n.responseStart-n.requestStart,domContentLoadedMs:n.domContentLoadedEventEnd,loadMs:n.loadEventEnd,lcpMs:window.__metrics.lcp,longTaskMs:window.__metrics.longTaskMs,jsDecodedBytes:js.reduce((s,r)=>s+r.decodedBodySize,0),jsTransferBytes:js.reduce((s,r)=>s+r.transferSize,0),jsRequests:js.length};});
samples.push({...metrics,status:response.status(),settledMs:performance.now()-start});await context.close();}
result.samples.push({pathname,first:samples[0],warmMedian:Object.fromEntries(Object.keys(samples[0]).filter(k=>k!=='status').map(k=>[k,percentile(samples.slice(1).map(s=>s[k]),.5)])),raw:samples});}
const latencies=[];const statuses=[];
for(let batch=0;batch<5;batch++)await Promise.all(Array.from({length:10},async()=>{const start=performance.now();const res=await fetch(base+'/api/complaints',{signal:AbortSignal.timeout(10000)});await res.arrayBuffer();latencies.push(performance.now()-start);statuses.push(res.status);}));
result.unauthenticatedApi={requests:50,concurrency:10,statuses:[...new Set(statuses)],p50Ms:percentile(latencies,.5),p95Ms:percentile(latencies,.95),p99Ms:percentile(latencies,.99)};
const context=await browser.newContext();const page=await context.newPage();const transitions=[];for(let i=0;i<5;i++){await page.goto(base,{waitUntil:'domcontentloaded'});const start=performance.now();await page.getByRole('link',{name:/^Sign in/}).click();await page.getByRole('heading',{name:/Sign in/i}).first().waitFor();transitions.push(performance.now()-start);}await context.close();result.publicRouteTransition={p50Ms:percentile(transitions,.5),p95Ms:percentile(transitions,.95),raw:transitions};
await fs.mkdir('test-results/overhaul',{recursive:true});await fs.writeFile(`test-results/overhaul/${label}.json`,JSON.stringify(result,null,2));console.log(JSON.stringify({label,pages:result.samples.map(({pathname,warmMedian})=>({pathname,...warmMedian})),api:result.unauthenticatedApi,transition:result.publicRouteTransition},null,2));
}finally{await browser.close();}

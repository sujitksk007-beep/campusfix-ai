import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import sharp from 'sharp';
import { writeFile } from 'node:fs/promises';
const base=process.env.TEST_BASE_URL||'http://127.0.0.1:3107';
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
const id='70000000-0000-4000-8000-000000000001',hostel='70000000-0000-4000-8000-000000000010';
const metrics={at:new Date().toISOString(),privateScreens:'isolated API fixtures, not live Supabase',viewports:[],photo:null};
try{
 for(const width of [320,360,390,430,768,1280]){
 const context=await browser.newContext({viewport:{width,height:900}});let role='admin';let photoBytes=0;
 const evidence=await sharp({create:{width:800,height:600,channels:3,background:'#478c77'}}).png().toBuffer();
 await context.route('**/fixture-evidence.png',route=>route.fulfill({contentType:'image/png',body:evidence}));
 await context.route('**/api/**',async route=>{const request=route.request(),url=new URL(request.url());let response;
 if(url.pathname==='/api/me')response={profile:{id,email:'test@example.com',full_name:'Test User',role,active:true,department:'Electrical Maintenance',staff_hostels:[{hostel_id:hostel}]}};
 else if(url.pathname==='/api/notifications')response={notifications:[],unread:0};
 else if(url.pathname==='/api/admin/hostels'||url.pathname==='/api/hostels')response={hostels:[{id:hostel,name:'Hostel A',description:'Boys Hostel',active:true}]};
 else if(url.pathname==='/api/admin/storage')response={policy:{budget_bytes:700000000,warning_percent:70,critical_percent:90,reconciled:true},used_bytes:560000000,files:2800,active_files:2780,pending_deletions:20,reclaimed_bytes:1000000,failed_deletions:1};
 else if(url.pathname==='/api/issues')response={reports:[{id,public_id:'CF-TEST',issue_group_id:id,title:'Room fan not working',location:'Hostel A · Main · Floor 2 · Room 204',priority:'medium',status:'pending_approval',reporter_id:id,priority_reason:'Routine fan repair — human review',created_at:new Date().toISOString()}],total:1,counts:[{issue_group_id:id,report_count:3,affected_count:3}]};
 else if(url.pathname==='/api/floors')response={floors:Array.from({length:8},(_,n)=>({id:hostel.slice(0,-2)+String(20+n),ordinal:n,label:n?'Floor '+n:'Ground Floor'}))};else if(url.pathname==='/api/rooms')response={rooms:[{id:hostel.slice(0,-2)+'40',hostel_id:hostel,floor_id:hostel.slice(0,-2)+'20',room:'204',block:'Main',floor:'Ground Floor',active:true}],total:1};
 else if(url.pathname==='/api/uploads') {const form=await new Response(request.postDataBuffer(),{headers:{'content-type':request.headers()['content-type']}}).formData();photoBytes=form.get('file').size;response={path:`${id}/test.webp`};}
 else if(url.pathname==='/api/complaints'&&request.method()==='POST')response={complaint:{id}};
 else if(url.pathname==='/api/admin/staff')response={staff:[]};
 else if(url.pathname==='/api/complaints/stats')response={stats:{total:1,pending:1,active:0,resolved:0}};
 else if(url.pathname==='/api/complaints')response={complaints:[{id,public_id:'CF-QA-PHOTO',title:'Fan broken',description:'Fan not working',status:'pending_approval',created_at:'2026-10-23T04:30:00Z',priority:'medium',priority_reason:'Routine repair',location:'Hostel A · Ground Floor · Room 204',department:'Electrical Maintenance',category:'Electrical',image_path:'private/fixture.png'}],next_cursor:null};
 else if(url.pathname.endsWith('/photo'))response={image_url:base+'/fixture-evidence.png'};
 else if(url.pathname.startsWith('/api/complaints/'))response={complaint:{id,title:'Fan broken',description:'Fan not working',status:'pending_approval',created_at:new Date().toISOString(),priority:'medium',priority_reason:'Routine repair',location:'Room 204',department:'Electrical Maintenance',category:'Electrical',request_id:id},updates:[],image_url:null};
 else response={error:'Unexpected fixture request'};
 await route.fulfill({status:response.error?404:200,contentType:'application/json',body:JSON.stringify(response)});
 });
 const page=await context.newPage();const errors=[];page.on('pageerror',error=>errors.push(error.message));
 for(const path of ['/admin','/admin/storage','/admin/activation','/admin/rooms','/admin/issues','/admin/hostels']){
 const start=performance.now();await page.goto(base+path);await page.locator('.workspace-header h1').waitFor();
 if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth))console.log(await page.evaluate(()=>[...document.querySelectorAll("*")].filter(e=>e.getBoundingClientRect().right>innerWidth+1).map(e=>({tag:e.tagName,cls:e.className,width:e.getBoundingClientRect().width})).slice(0,20)));
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,`${path} overflows at ${width}`);
 metrics.viewports.push({width,path,fixtureRenderMs:Math.round(performance.now()-start)});
 if(path==='/admin'){
  await page.locator('.complaint-photo').first().scrollIntoViewIfNeeded();
  await page.getByRole('button',{name:'Open complaint photo',exact:true}).click();
  const full=page.getByAltText('Full complaint evidence',{exact:true});await full.waitFor();
  await page.waitForFunction(()=>{const img=document.querySelector('dialog img');return img?.complete&&img.naturalWidth>0;});
  assert.ok(await page.getByText(/CF-QA-PHOTO/).count());
  await page.getByRole('button',{name:'Close photo',exact:true}).click();
 }
 if(width===390)await page.screenshot({path:`test-results/zero-${path.replaceAll('/','-')}.png`,fullPage:true});
 }
 role='student';await page.goto(base+'/student/new-complaint');await page.locator('.workspace-header h1').waitFor();
 assert.equal(await page.locator('#camera-photo').getAttribute('capture'),'environment');
 const input=await sharp({create:{width:2400,height:1800,channels:3,background:'#478c77'}}).jpeg().toBuffer();
 const start=performance.now();await page.locator('#complaint-photo').setInputFiles({name:'camera.jpg',mimeType:'image/jpeg',buffer:input});await page.getByAltText(/Compressed evidence preview/).waitFor();
 const compressionMs=performance.now()-start;
 await page.getByPlaceholder('e.g. Water leaking in bathroom').fill('Ceiling fan broken');await page.locator('textarea').fill('Room 204 ka fan nahi chal raha.');
 await page.locator('form select').nth(1).selectOption(hostel);await page.getByLabel('Floor',{exact:true}).selectOption(hostel.slice(0,-2)+'20');await page.getByLabel('Room',{exact:true}).selectOption(hostel.slice(0,-2)+'40');
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,`Complaint form overflows at ${width}`);
 await page.getByRole('button',{name:'Submit Report',exact:true}).click();await page.waitForURL('**/student/complaints/**');
 assert.ok(photoBytes>0&&photoBytes<=512000);metrics.photo={sourceBytes:input.length,uploadedBytes:photoBytes,compressionMs:Math.round(compressionMs),physicalCameraTested:false,storageProviderTested:false};
 assert.deepEqual(errors,[]);await context.close();
 }
 await writeFile('test-results/zero-cost-browser.json',JSON.stringify(metrics,null,2));console.log(JSON.stringify(metrics,null,2));
}finally{await browser.close();}

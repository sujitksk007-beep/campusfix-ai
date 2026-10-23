import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTs } from './load-ts.mjs';
import { setupDatabase } from './database-fixture.mjs';
const id=n=>`70000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
test('zero-payment policy blocks voice and WhatsApp even with credentials and injected transport',async()=>{
 const calls=loadTs('lib/calls.ts');let requests=0;
 const result=await calls.sendVoiceCall({phone:'+919999999999'},{},async()=>{requests++;throw Error('must not send');});
 assert.equal(result.status,'blocked');assert.equal(requests,0);assert.equal(calls.getVoiceConfig({TWILIO_ACCOUNT_SID:'configured'}).config,null);
 const messages=loadTs('lib/whatsapp.ts');assert.equal(await messages.sendWhatsAppNotification('+919999999999','test'),null);
 assert.equal((await messages.processMessageQueue({})).configured,false);
});
test('Hinglish fan reports group conservatively, while a tap, unknown room and multi-asset report do not',()=>{
 const {issueKey}=loadTs('lib/issue-key.ts');
 const keys=['Room 204 ka fan nahi chal raha.','204 mein ceiling fan band hai.','Fan kharab hai, room 204.'].map(text=>issueKey('Maintenance',text,'204','2nd Floor'));
 assert.ok(keys[0]);assert.equal(new Set(keys).size,1);
 assert.notEqual(issueKey('Tap leaking','Tap leaking in room 204','204','2nd Floor'),keys[0]);
 assert.equal(issueKey('Broken fan and tap','fan and tap not working','204','2nd Floor'),null);
 assert.equal(issueKey('Broken fan','Fan not working','','2nd Floor'),null);
});
test('electrical sparks receive critical triage and volume cannot invent critical severity',()=>{
 const {classifyComplaint}=loadTs('lib/priority.ts');assert.equal(classifyComplaint({title:'Electrical sparks',description:'Sparks from the switchboard'}).priority,'critical');
 const {priorityScore}=loadTs('lib/priority-score.ts');assert.ok(priorityScore('low','2020-01-01',10000,10000).score<100);
});
test('verified cleanup records storage failures and only completes after provider confirmation',async()=>{
 const {cleanupVerifiedEvidence}=loadTs('lib/attachments.ts');const finishes=[];
 const db={rpc:async(name,args)=>name==='claim_verified_evidence'?{data:[{id:'a',storage_path:'a'},{id:'b',storage_path:'b'}]}:(finishes.push(args),{error:null}),storage:{from:()=>({remove:async([path])=>({error:path==='a'?{}:null})})}};
 assert.deepEqual(await cleanupVerifiedEvidence(db),{removed:1});assert.ok(finishes[0].p_error);assert.equal(finishes[1].p_error,null);
});
test('database enforces activation, quotas, grouping, closure cleanup and archive protection',async()=>{
 const db=await setupDatabase();
 try{
 await db.exec(`insert into auth.users values('${id(1)}','admin@example.com',now()),('${id(2)}','a@example.com',now()),('${id(3)}','b@example.com',now());
 insert into profiles(id,email,full_name,role) select id,email,'Test user',case when email='admin@example.com' then 'admin' else 'student' end from auth.users;
 insert into hostels(id,name) values('${id(10)}','Hostel A'),('${id(11)}','Hostel B');`);
 await db.exec(`insert into student_admissions(email,enrollment_number,full_name,status) values('new@nitp.ac.in','REG001','Student One','approved');`);
 await assert.rejects(db.query('select issue_college_credential($1,$2,$3,$4,false)',[id(1),'reg001','student@login.campusfix.invalid','a'.repeat(64)]));
 await db.query('insert into auth.users values($1,$2,now())',[id(4),'new@nitp.ac.in']);
 await db.query('select record_student_email_verification($1)',[id(4)]);
 await db.query('select provision_verified_profile($1,false)',[id(4)]);
 assert.equal((await db.query('select role from profiles where id=$1',[id(4)])).rows[0].role,'student');
 for(let i=0;i<10;i++)assert.equal((await db.query("select college_auth_attempt('test-user') allowed")).rows[0].allowed,true);
 assert.equal((await db.query("select college_auth_attempt('test-user') allowed")).rows[0].allowed,false);
 await db.exec('update storage_policy set budget_bytes=512000');
 const reserve=(n,bytes)=>db.query('select reserve_evidence($1,$2,$3,$4)',[id(2),`${id(2)}/${id(n)}.webp`,'image/webp',bytes]);
 await reserve(20,300000);await assert.rejects(reserve(21,300000),e=>e.code==='P0507');
 assert.equal((await db.query('select count(*)::int n from complaint_attachments')).rows[0].n,1);
 const insert=(n,owner,hostel,key,path=null)=>db.query(`insert into complaints(id,reporter_id,hostel_id,title,description,location,category,department,priority,priority_reason,issue_key,image_path) values($1,$2,$3,'Fan broken','Ceiling fan is not working','Floor 2 Room 204','Electrical','Electrical Maintenance','medium','Routine fan repair',$4,$5) returning issue_group_id`,[id(n),id(owner),id(hostel),key,path]);
 const fan='floor2|204|fan|failure';const group=(await insert(30,2,10,fan,`${id(2)}/${id(20)}.webp`)).rows[0].issue_group_id;
 assert.equal((await insert(31,3,10,fan)).rows[0].issue_group_id,group);
 assert.notEqual((await insert(32,3,10,'floor2|204|tap|leak')).rows[0].issue_group_id,group);
 assert.notEqual((await insert(33,3,11,fan)).rows[0].issue_group_id,group);
 await assert.rejects(db.query('update hostels set active=false where id=$1',[id(10)]),e=>e.code==='P0409');
 await db.query("update complaints set status='resolved' where id=$1",[id(30)]);assert.equal((await db.query('select * from claim_verified_evidence()')).rows.length,0);
 await db.query("update complaints set status='verified' where id=$1",[id(30)]);const jobs=(await db.query('select * from claim_verified_evidence()')).rows;assert.equal(jobs.length,1);
 await assert.rejects(db.query("update complaints set status='pending_approval' where id=$1",[id(30)]),e=>e.code==='40001');
 await db.query("select finish_evidence_cleanup($1,'provider failed')",[jobs[0].id]);assert.ok((await db.query('select image_path from complaints where id=$1',[id(30)])).rows[0].image_path);
 await db.exec("update evidence_cleanup set due_at=now()-interval '1 second'");await db.query('select * from claim_verified_evidence()');await db.query('select finish_evidence_cleanup($1,null)',[jobs[0].id]);
 assert.equal((await db.query('select image_path from complaints where id=$1',[id(30)])).rows[0].image_path,null);
 assert.equal((await db.query('select count(*)::int n from complaint_attachments')).rows[0].n,0);
 assert.equal((await db.query('select storage_summary() s')).rows[0].s.reclaimed_bytes,300000);
 await db.query("update complaints set status='verified' where id=$1",[id(31)]);assert.notEqual((await insert(34,2,10,fan)).rows[0].issue_group_id,group);
 await db.exec('set role authenticated');await assert.rejects(db.query('select reserve_evidence($1,$2,$3,$4)',[id(2),'path','image/webp',100]),/permission denied/);await db.exec('reset role');
 }finally{await db.close();}
});

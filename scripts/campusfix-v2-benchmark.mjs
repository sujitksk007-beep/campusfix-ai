import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import os from "node:os";
import { performance } from "node:perf_hooks";
import { loadTs } from "../tests/load-ts.mjs";

if (!process.env.CAMPUSFIX_DATABASE_URL) throw new Error("Local database is not configured.");
const benchmarkUrl = new URL(process.env.CAMPUSFIX_DATABASE_URL);
benchmarkUrl.pathname = "/campusfix2_benchmark";
process.env.CAMPUSFIX_DATABASE_URL = benchmarkUrl.toString();
const { lookupLogin, withIdentity }=loadTs("lib/database.ts");
const admin=await lookupLogin("bench_1"),student=await lookupLogin("bench_1000"),staff=await lookupLogin("bench_20");
assert.ok(admin&&student&&staff,"benchmark role fixtures missing");
const percentile=(values,p)=>{const a=[...values].sort((x,y)=>x-y);return Number(a[Math.min(a.length-1,Math.ceil(p*a.length)-1)].toFixed(3));};
async function measure(name,identity,sql,values=[],rounds=30){
 const samples=[];let rows=0;
 for(let i=0;i<rounds;i++){const start=performance.now();rows=await withIdentity(identity,async c=>(await c.query(sql,values)).rowCount);samples.push(performance.now()-start)}
 return{name,rounds,rows,p50_ms:percentile(samples,.5),p95_ms:percentile(samples,.95),p99_ms:percentile(samples,.99)};
}
const started=performance.now();
const userQuery=await measure("student scoped reports",student,"select id,public_id,title,status,created_at from app.complaints where reporter_id=$1 order by created_at desc,id desc limit 20",[student.id]);
const staffDepartment=(await withIdentity(staff,c=>c.query("select department from app.profiles where id=$1",[staff.id]))).rows[0]?.department;
assert.ok(staffDepartment,"benchmark staff department missing");
const queueQuery=await measure("department queue page",staff,"select id,public_id,title,status,priority,created_at from app.complaints where department=$1 and status in ('pending_approval','approved','work_started','in_progress') order by priority,created_at desc,id desc limit 20",[staffDepartment]);
const adminQuery=await measure("admin complaint page",admin,"select id,public_id,title,status,created_at from app.complaints order by created_at desc,id desc limit 20");
const plan=(await withIdentity(student,c=>c.query("explain (analyze,buffers,format json) select id,public_id,title,status,created_at from app.complaints where reporter_id=$1 order by created_at desc,id desc limit 20",[student.id]))).rows[0]["QUERY PLAN"][0];
const concurrentStarted=performance.now();
const concurrent=await Promise.all(Array.from({length:20},async()=>{const samples=[];for(let i=0;i<25;i++){const t=performance.now();await withIdentity(student,async c=>c.query("select id from app.complaints where reporter_id=$1 order by created_at desc,id desc limit 20",[student.id]));samples.push(performance.now()-t)}return samples}));
const concurrentSamples=concurrent.flat();
const storageSamples=[];
for(let i=0;i<50;i++){
 const t=performance.now();await withIdentity(admin,async c=>{const id=randomUUID();await c.query("insert into app.complaint_attachments(id,owner_id,storage_path,content_type,byte_size,state,created_at) values($1,$2,$3,'image/jpeg',128,'pending',now())",[id,student.id,`benchmark/${i}/${randomUUID()}`]);await c.query("delete from app.complaint_attachments where id=$1",[id])});storageSamples.push(performance.now()-t);
}
const metrics=(await withIdentity(admin,c=>c.query("select pg_database_size(current_database()) bytes, (select count(*) from app.profiles) profiles, (select count(*) from app.complaints) complaints, (select count(*) from app.complaint_attachments) attachments" ))).rows[0];
const output={at:new Date().toISOString(),engine:"PostgreSQL 17.12 local Podman",dataset:{profiles:Number(metrics.profiles),complaints:Number(metrics.complaints)},database_size_bytes:Number(metrics.bytes),measurements:[userQuery,queueQuery,adminQuery],queryPlan:plan,concurrency:{workers:20,queries:concurrentSamples.length,elapsed_ms:Number((performance.now()-concurrentStarted).toFixed(2)),p50_ms:percentile(concurrentSamples,.5),p95_ms:percentile(concurrentSamples,.95),p99_ms:percentile(concurrentSamples,.99)},storageMetadata:{operations:storageSamples.length,p50_ms:percentile(storageSamples,.5),p95_ms:percentile(storageSamples,.95),remainingRows:Number(metrics.attachments)},resources:{logicalCpus:os.cpus().length,totalMemoryBytes:os.totalmem(),nodeRssBytes:process.memoryUsage().rss,userCpuMicroseconds:process.resourceUsage().userCPUTime,systemCpuMicroseconds:process.resourceUsage().systemCPUTime},total_elapsed_ms:Number((performance.now()-started).toFixed(2)),limitations:["Synthetic local workload in a disposable database; not student data.","This result does not establish support for 10,000 concurrent users.","Transaction and RLS measurements reflect this schema and this Windows/WSL2/Podman machine."]};
assert.equal(output.dataset.profiles,10000);assert.equal(output.dataset.complaints,5000);assert.equal(output.storageMetadata.remainingRows,0);console.log(JSON.stringify(output,null,2));process.exit(0);

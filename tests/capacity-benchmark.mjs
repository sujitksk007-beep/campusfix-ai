import { setupDatabase } from './database-fixture.mjs';
import { writeFile, mkdir } from 'node:fs/promises';
import os from 'node:os';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
const id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const percent=(a,p)=>[...a].sort((x,y)=>x-y)[Math.ceil(a.length*p)-1];
const summary=a=>({samples:a.length,p50Ms:percent(a,.5),p95Ms:percent(a,.95),p99Ms:percent(a,.99)});
const result={at:new Date().toISOString(),environment:{node:process.version,cpu:os.cpus()[0].model,memoryGB:os.totalmem()/2**30,database:'PGlite embedded PostgreSQL, full migration chain, single connection',network:'none'},dataset:{profiles:10000,initialComplaints:5000},limitations:['Synthetic local SQL workload; not hosted API, Clerk login, email, storage or voice throughput.','Sequential samples do not establish concurrent-user capacity. Before/after query comparison uses the same current schema and dataset.']};
const db=await setupDatabase(undefined,true);
try {
  const benchmarkHostel=id(900001);
  await db.query("insert into hostels(id,name) values($1,'Benchmark Hostel')",[benchmarkHostel]);
  const benchmarkFloor=(await db.query("select id from hostel_floors where hostel_id=$1 and ordinal=0",[benchmarkHostel])).rows[0].id;
  await db.query("select import_hostel_rooms($1,$2,'Main',array['101'])",[benchmarkHostel,benchmarkFloor]);
  const benchmarkRoom=(await db.query("select id from hostel_rooms where hostel_id=$1 and room='101'",[benchmarkHostel])).rows[0].id;
  await db.exec(`insert into auth.users select ('00000000-0000-4000-8000-'||lpad(g::text,12,'0'))::uuid,'student'||g||'@example.com',now() from generate_series(1,10000) g;
    insert into profiles(id,email,full_name,role) select id,email,'Student',case when email='student1@example.com' then 'admin' else 'student' end from auth.users;
    insert into complaints(id,reporter_id,title,description,location,category,department,priority,priority_reason,status,created_at,hostel_id,floor_id,room_id)
    select ('10000000-0000-4000-8000-'||lpad(g::text,12,'0'))::uuid,
      ('00000000-0000-4000-8000-'||lpad((2+g%9999)::text,12,'0'))::uuid,
      'Issue '||g,repeat('Synthetic description. ',20),'Room 101','wifi','IT Services',
      case when g%10=0 then 'critical' else 'medium' end,'Synthetic classification',
      case when g%4=0 then 'resolved' else 'pending_approval' end,now()-g*interval '1 second',
      '${benchmarkHostel}','${benchmarkFloor}','${benchmarkRoom}'
    from generate_series(1,5000) g;
    analyze;`);
  const before=[],after=[];
  let beforeBytes=0,afterBytes=0;
  for(let iteration=0;iteration<30;iteration++){
    let start=performance.now();const rows=[];
    for(let offset=0;;offset+=1000){const page=(await db.query('select * from complaints order by created_at desc limit 1000 offset $1',[offset])).rows;rows.push(...page);if(page.length<1000)break;}
    rows.sort((a,b)=>a.queue_rank-b.queue_rank || +new Date(a.created_at)- +new Date(b.created_at) || a.id.localeCompare(b.id));
    beforeBytes=Buffer.byteLength(JSON.stringify(rows));before.push(performance.now()-start);
    start=performance.now();const page=(await db.query('select * from complaints order by queue_rank,created_at,id limit 21')).rows;
    afterBytes=Buffer.byteLength(JSON.stringify(page.slice(0,20)));after.push(performance.now()-start);
    assert.equal(page[0].id,rows[0].id);
  }
  result.listComparison={before:{...summary(before),returnedRows:5000,payloadBytes:beforeBytes},after:{...summary(after),returnedRows:20,payloadBytes:afterBytes}};
  result.queryPlan=(await db.query('explain (analyze,buffers,format json) select * from complaints order by queue_rank,created_at,id limit 21')).rows;
  const seen=new Set();let last;
  for(;;){const page=last?(await db.query('select id,queue_rank,created_at from complaints where (queue_rank,created_at,id)>($1,$2,$3) order by queue_rank,created_at,id limit 20',[last.queue_rank,last.created_at,last.id])).rows:(await db.query('select id,queue_rank,created_at from complaints order by queue_rank,created_at,id limit 20')).rows;if(!page.length)break;for(const row of page){assert.ok(!seen.has(row.id));seen.add(row.id);}last=page.at(-1);}
  assert.equal(seen.size,5000);result.cursorTraversal={uniqueRows:seen.size,passed:true};
  const writes=[],provisions=[];
  await db.exec("insert into student_admissions(email,enrollment_number,full_name,status) select 'bench'||g||'@example.com','BENCH-'||g,'Synthetic','approved' from generate_series(0,999) g");
  for(let i=0;i<1000;i++){
    let start=performance.now();await db.query("select provision_clerk_profile($1,'https://benchmark.clerk.accounts.dev',$2,'Synthetic',false)",['user_bench'+i,'bench'+i+'@example.com']);provisions.push(performance.now()-start);
    start=performance.now();await db.query("insert into complaints(reporter_id,title,description,location,category,department,priority,priority_reason,hostel_id,floor_id,room_id) values($1,'Benchmark issue','Persistent synthetic complaint','Room 101','wifi','IT Services','low','Routine',$2,$3,$4)",[id(2+i),benchmarkHostel,benchmarkFloor,benchmarkRoom]);writes.push(performance.now()-start);
  }
  result.provisioning=summary(provisions);result.complaintWrites=summary(writes);
  await db.exec('begin;set local role authenticated');await db.query("select set_config('request.jwt.claim.sub',$1,true)",[id(2)]);
  const reads=[];for(let i=0;i<100;i++){const start=performance.now();const rows=(await db.query('select * from complaints where reporter_id=$1 order by queue_rank,created_at,id limit 21',[id(2)])).rows;assert.ok(rows.every(r=>r.reporter_id===id(2)));reads.push(performance.now()-start);}await db.exec('rollback');result.studentRlsReads=summary(reads);
  await mkdir('test-results/overhaul',{recursive:true});await writeFile('test-results/overhaul/capacity-after.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));
} finally {await db.close();}

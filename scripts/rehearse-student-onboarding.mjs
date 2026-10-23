import {PGlite} from '@electric-sql/pglite';
import {readFile,readdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const audit=JSON.parse(await readFile('test-results/hosted-auth-audit.json','utf8'));
const snapshot=JSON.parse(await readFile(audit.snapshotDirectory+'/records.json','utf8'));
const files=(await readdir('supabase/migrations')).filter(f=>f.endsWith('.sql')).sort();
const db=new PGlite();
const quote=s=>'"'+s.replaceAll('"','""')+'"';
try{
 const fixture=await readFile('tests/database-fixture.mjs','utf8');await db.exec(fixture.match(/await db.exec\(`([\s\S]*?)`\);/)[1]);
 for(const file of files.filter(f=>f<'202610230012'))await db.exec(await readFile('supabase/migrations/'+file,'utf8'));
 await db.exec('set session_replication_role=replica');
 for(const u of snapshot.identities)await db.query('insert into auth.users values($1,$2,$3)',[u.id,u.email,u.email_confirmed_at||null]);
 for(const [table,rows] of Object.entries(snapshot.tables)){
  const generated=new Set((await db.query("select column_name from information_schema.columns where table_schema='public' and table_name=$1 and is_generated<>'NEVER'",[table])).rows.map(r=>r.column_name));
  // Baseline settings insert singleton defaults, which the snapshot supersedes only in this isolated database.
  if(['institution_settings','storage_policy'].includes(table))await db.exec('delete from '+quote(table));
  for(const row of rows){const columns=Object.keys(row).filter(c=>!generated.has(c));await db.query(`insert into ${quote(table)}(${columns.map(quote).join(',')}) overriding system value values(${columns.map((_,i)=>'$'+(i+1)).join(',')})`,columns.map(c=>row[c]));}
 }
 await db.exec('set session_replication_role=origin');
 const before={};for(const table of Object.keys(snapshot.tables))before[table]=(await db.query('select * from '+quote(table))).rows;
 await db.exec(await readFile('supabase/migrations/202610230012_verified_student_onboarding.sql','utf8'));
 for(const [table,rows]of Object.entries(before))assert.deepEqual((await db.query('select * from '+quote(table))).rows,rows,table);
 const report={passed:true,snapshot:audit.snapshotDirectory,migration:'202610230012',allExistingRowsAndFieldsUnchanged:true,hostedMutation:false};
 await writeFile('test-results/onboarding-rehearsal.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));
}finally{await db.close();}

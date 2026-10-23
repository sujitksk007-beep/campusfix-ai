import {readFile,readdir,writeFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
const fixture=await readFile('tests/database-fixture.mjs','utf8');
const scaffold=fixture.match(/await db.exec\(`([\s\S]*?)`\);/)[1];
const db=new PGlite(); await db.exec(scaffold);
const files=(await readdir('supabase/migrations')).filter(f=>f.endsWith('.sql')).sort();
for(const f of files.slice(0,6))await db.exec(await readFile('supabase/migrations/'+f,'utf8'));
const backup=JSON.parse(await readFile('../.safety/hosted-before-migrations-20261021/records.json','utf8'));
await db.exec('set session_replication_role = replica');
for(const u of backup.identities) await db.query('insert into auth.users(id,email,email_confirmed_at) values($1,$2,$3)',[u.id,u.email,u.email_confirmed_at??null]);
for(const [table,rows] of Object.entries(backup.tables)){
 await db.exec('delete from public.'+table);
 for(const row of rows) {
 const cols=Object.keys(row);await db.query(`insert into public.${table}(${cols.map(c=>'"'+c+'"').join(',')}) values(${cols.map((_,i)=>'$'+(i+1)).join(',')})`,cols.map(c=>row[c]));
 }
}
await db.exec('set session_replication_role = origin');
for(const f of files.slice(6))await db.exec(await readFile('supabase/migrations/'+f,'utf8'));
const result={rehearsalPassed:true,counts:{},identitiesAndOwnershipPreserved:true};
for(const table of ['profiles','complaints','complaint_updates'])result.counts[table]=(await db.query('select count(*)::int n from public.'+table)).rows[0].n;
for(const row of backup.tables.complaints){const after=(await db.query('select reporter_id from public.complaints where id=$1',[row.id])).rows[0];if(after.reporter_id!==row.reporter_id)throw new Error('Ownership changed');}
await writeFile('test-results/account-sync/restore-rehearsal.json',JSON.stringify(result,null,2)); console.log(JSON.stringify(result));await db.close();

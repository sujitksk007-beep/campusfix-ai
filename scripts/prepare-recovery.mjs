// Read-only provider snapshot + isolated local rehearsal. Never executes hosted SQL.
import {createClient} from '@supabase/supabase-js';
import {PGlite} from '@electric-sql/pglite';
import {readFile,readdir,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
async function main(){
 const db=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL,process.env.SUPABASE_SERVICE_ROLE_KEY,{db:{retry:false},auth:{persistSession:false,autoRefreshToken:false},global:{fetch:(input,init)=>fetch(input,{...init,signal:AbortSignal.timeout(12000)})}});
 const directory='test-results/recovery-snapshot-'+Date.now();await mkdir(directory,{recursive:true});
 const backup={at:new Date().toISOString(),warning:'Application rows and identity IDs only; not Auth password hashes, storage bytes or a transactional full backup.',tables:{},identities:[]};
 const tables=['profiles','hostels','staff_invites','staff_hostels','complaints','complaint_updates','notifications','call_jobs','complaint_assignments','complaint_attachments'];
 for(const table of tables){backup.tables[table]=[];for(let offset=0;;offset+=500){const r=await db.from(table).select('*').range(offset,offset+499);if(r.error)throw Error('Read-only snapshot failed for '+table+': '+r.error.code);backup.tables[table].push(...r.data);if(r.data.length<500)break;}}
 for(let page=1;;page++){const r=await db.auth.admin.listUsers({page,perPage:500});if(r.error)throw Error('Identity snapshot failed');backup.identities.push(...r.data.users.map(u=>({id:u.id,email:u.email,email_confirmed_at:u.email_confirmed_at})));if(r.data.users.length<500)break;}
 await writeFile(directory+'/records.json',JSON.stringify(backup),{flag:'wx',mode:0o600});
 const fixture=await readFile('tests/database-fixture.mjs','utf8'),local=new PGlite();
 try{
 await local.exec(fixture.match(/await db.exec\(`([\s\S]*?)`\);/)[1]);
 const files=(await readdir('supabase/migrations')).filter(f=>f.endsWith('.sql')).sort();
 const baseline=files.filter(f=>f<'202610230001'),pending=files.filter(f=>f>='202610230001');
 for(const file of baseline)await local.exec(await readFile('supabase/migrations/'+file,'utf8'));
 await local.exec('set session_replication_role=replica');
 for(const u of backup.identities)await local.query('insert into auth.users values($1,$2,$3)',[u.id,u.email,u.email_confirmed_at||null]);
 for(const [table,rows] of Object.entries(backup.tables)){const generated=new Set((await local.query("select column_name from information_schema.columns where table_schema='public' and table_name=$1 and is_generated<>'NEVER'",[table])).rows.map(r=>r.column_name));for(const row of rows){const columns=Object.keys(row).filter(c=>!generated.has(c));await local.query(`insert into public.${table}(${columns.map(c=>'"'+c+'"').join(',')}) overriding system value values(${columns.map((_,i)=>'$'+(i+1)).join(',')})`,columns.map(c=>row[c]));}}
 await local.exec('set session_replication_role=origin');
 let bundle='-- Reviewed against hosted ledger ending 202610220001. Apply only after current backup and approval.\n-- Each migration and its ledger entry commit together; do not rerun applied blocks.\n';
 for(const file of pending){const sql=await readFile('supabase/migrations/'+file,'utf8');await local.exec(sql);const version=file.split('_')[0],name=file.slice(version.length+1,-4);bundle+='\n-- '+file+'\n'+sql.replace(/COMMIT;\s*$/i,`INSERT INTO supabase_migrations.schema_migrations(version,name,statements) VALUES ('${version}','${name}',ARRAY[]::text[]);\nCOMMIT;\n`);}
 for(const row of backup.tables.profiles){const r=(await local.query('select id,email,role from profiles where id=$1',[row.id])).rows[0];if(!r||r.email!==row.email||r.role!==row.role)throw Error('Profile identity changed');}
 for(const row of backup.tables.complaints){const r=(await local.query('select reporter_id,assigned_staff_id from complaints where id=$1',[row.id])).rows[0];if(!r||r.reporter_id!==row.reporter_id||r.assigned_staff_id!==row.assigned_staff_id)throw Error('Complaint ownership or assignment changed');}
 await writeFile('docs/PENDING-RECOVERY-MIGRATIONS.sql',bundle);
 const result={at:new Date().toISOString(),readOnlyHosted:true,snapshotDirectory:directory,localRehearsalPassed:true,profileIdentityPreserved:true,complaintOwnershipAndAssignmentsPreserved:true,pendingMigrations:pending,bundleSha256:createHash('sha256').update(bundle).digest('hex'),warning:backup.warning};
 await writeFile('test-results/recovery-current-rehearsal.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));
 }finally{await local.close();}
}
main().catch(e=>{console.error('Recovery preparation failed:',e.code||e.message?.replace(/\n[\s\S]*/,''));process.exitCode=1;});

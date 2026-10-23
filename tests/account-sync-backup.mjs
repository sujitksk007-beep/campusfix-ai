import {createClient} from '@supabase/supabase-js';
import {mkdir,writeFile} from 'node:fs/promises';
const db=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL,process.env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false},db:{retry:false}});
const backup={at:new Date().toISOString(),tables:{}};
for(const table of ['profiles','hostels','staff_invites','staff_hostels','complaints','complaint_updates','notifications','call_jobs']) {
 const {data,error}=await db.from(table).select('*');if(error)throw new Error('Backup failed: '+table+' '+error.code);
 backup.tables[table]=data;
}
const {data,error}=await db.auth.admin.listUsers({perPage:1000});if(error)throw new Error('Auth identity backup failed');
backup.identities=data.users.map(u=>({id:u.id,email:u.email,email_confirmed_at:u.email_confirmed_at}));
const {data:objects,error:storageError}=await db.storage.from('complaint-evidence').list('',{limit:1000});
if(storageError)throw new Error('Storage inventory failed');backup.storageInventory=objects;
const directory='../.safety/hosted-before-migrations-20261021';await mkdir(directory,{recursive:true});await writeFile(directory+'/records.json',JSON.stringify(backup,null,2));
console.log(JSON.stringify({backupSaved:true,counts:Object.fromEntries(Object.entries(backup.tables).map(([k,v])=>[k,v.length])),identities:backup.identities.length}));

// Explicit operator-only setup. Never invoked by web requests.
import { createClient } from '@supabase/supabase-js';
import { createHash,randomBytes,scryptSync,createCipheriv } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { recoverAdministrator } from './admin-recovery.mjs';
const db=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL,process.env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}});
const command=process.argv[2];
if(command==='bootstrap'){
 const identifier=process.env.BOOTSTRAP_LOGIN?.trim().toLowerCase(),password=process.env.BOOTSTRAP_PASSWORD,name=process.env.BOOTSTRAP_NAME;
 if(!identifier||!/^[a-z0-9@._+\-]{1,254}$/.test(identifier)||!password||password.length<16||password.length>128||!name)throw new Error('Set a valid BOOTSTRAP_LOGIN, BOOTSTRAP_NAME and BOOTSTRAP_PASSWORD (16–128 characters) locally. Never commit them.');
 const existing=await db.from('profiles').select('id').eq('role','admin').limit(1);if(existing.error||existing.data.length)throw new Error('Bootstrap closed or database unavailable.');
 const email=createHash('sha256').update(identifier).digest('hex')+'@login.campusfix.invalid';
 const result=await db.auth.admin.createUser({email,password,email_confirm:true});if(result.error)throw new Error('Auth creation failed. Reconcile any existing account before retrying.');
 const done=await db.rpc('college_bootstrap_admin',{p_user:result.data.user.id,p_name:name});if(done.error)throw new Error('Profile bootstrap failed. Preserve the auth identity and reconcile before retrying.');
 console.log('Administrator provisioned. Sign in with the chosen login ID; no email was verified or sent.');
}else if(command==='recover-admin'){
 await recoverAdministrator(db,{login:process.env.ADMIN_LOGIN,password:process.env.ADMIN_PASSWORD});
 console.log('Administrator password updated. Wait two seconds, then sign in. No account or role was created.');
}else if(command==='reconcile-storage'){
 const paused=await db.from('storage_policy').update({reconciled:false}).eq('id',true);if(paused.error)throw new Error('Unable to pause uploads for reconciliation.');
 const result=await db.rpc('reconcile_evidence_storage');if(result.error)throw new Error('Reconciliation failed. Inspect unknown objects or missing size metadata in the Supabase dashboard. Uploads remain blocked.');console.log(result.data);
}else if(command==='backup'){
 if(!process.env.BACKUP_PASSPHRASE||process.env.BACKUP_PASSPHRASE.length<20)throw new Error('Set a strong BACKUP_PASSPHRASE locally (20+ characters).');
 const tables=['profiles','hostels','staff_invites','staff_hostels','complaints','complaint_updates','complaint_attachments','college_credentials','student_admissions','account_audit','evidence_cleanup','storage_policy'];
 const data={created_at:new Date().toISOString(),warning:'Application export only: auth passwords, auth sessions and storage objects are NOT included. This is not a full disaster-recovery backup.',tables:{}};
 for(const table of tables){data.tables[table]=[];for(let offset=0;;offset+=500){const result=await db.from(table).select('*').range(offset,offset+499);if(result.error)throw new Error('Backup failed for '+table);data.tables[table].push(...result.data);if(result.data.length<500)break;}}
 const salt=randomBytes(16),iv=randomBytes(12),key=scryptSync(process.env.BACKUP_PASSPHRASE,salt,32),cipher=createCipheriv('aes-256-gcm',key,iv);
 const encrypted=Buffer.concat([cipher.update(JSON.stringify(data),'utf8'),cipher.final()]);
 const filename=`campusfix-backup-${Date.now()}.enc`;await writeFile(filename,JSON.stringify({version:1,kdf:'scrypt',salt:salt.toString('base64'),iv:iv.toString('base64'),tag:cipher.getAuthTag().toString('base64'),data:encrypted.toString('base64')}),{flag:'wx',mode:0o600});console.log('Encrypted application export written to '+filename+'. Store the passphrase separately.');
}else throw new Error('Choose bootstrap, recover-admin, reconcile-storage or backup.');

import {createHash} from 'node:crypto';

/** Operator-only helper. Never imported by browser code or route handlers. */
export async function recoverAdministrator(db,input){
 const identifier=input.login?.trim().toLowerCase(),password=input.password;
 if(!identifier||!/^[a-z0-9@._+\-]{1,254}$/.test(identifier)||!password||password.length<16||password.length>128)throw new Error('Set ADMIN_LOGIN and a unique ADMIN_PASSWORD (16–128 characters) in the local process.');
 const email=createHash('sha256').update(identifier).digest('hex')+'@login.campusfix.invalid';
 const account=await db.from('profiles').select('id').eq('email',email).eq('role','admin').eq('active',true).single();
 if(account.error||!account.data)throw new Error('An existing active college administrator is required. No account was created or reactivated.');
 const revoked=await db.from('profiles').update({session_invalid_before:Math.floor(Date.now()/1000)+1}).eq('id',account.data.id).eq('role','admin').eq('active',true).select('id').single();
 if(revoked.error||!revoked.data)throw new Error('Unable to revoke prior sessions. Recovery stopped.');
 const changed=await db.auth.admin.updateUserById(account.data.id,{password});
 if(changed.error)throw new Error('Password update failed. Prior sessions remain denied; retry operator recovery.');
 const audit=await db.from('account_audit').insert({actor_id:account.data.id,action:'operator_admin_recovery',target:account.data.id});
 if(audit.error)throw new Error('Password changed but audit recording failed. Record the operator recovery securely before proceeding.');
}

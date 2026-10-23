import {readFile,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const read=async p=>JSON.parse(await readFile(p,'utf8'));
const beforeAudit=await read('test-results/mobile-before-audit.json');
const afterAudit=await read('test-results/hosted-auth-audit.json');
const before=await read(beforeAudit.snapshotDirectory+'/records.json');
const after=await read(afterAudit.snapshotDirectory+'/records.json');
let checked=0;
for(const [table,rows] of Object.entries(before.tables)){
 for(const row of rows){
 const keys=table==='staff_hostels'?['profile_id','hostel_id']:[table==='student_identity_verifications'?'user_id':table==='auth_attempts'?'key':table==='staff_invites'||table==='student_admissions'?'email':table==='college_credentials'?'identifier':'id'];
 const current=after.tables[table].find(r=>keys.every(k=>r[k]===row[k]));assert.ok(current,table+' record retained');
 for(const key of Object.keys(row))assert.deepEqual(current[key],row[key],table+'.'+key);checked++;
 }
}
for(const user of before.identities)assert.ok(after.identities.some(u=>u.id===user.id),'Identity retained');
for(const hostel of after.tables.hostels)assert.equal(after.tables.hostel_floors.filter(f=>f.hostel_id===hostel.id).length,8);
const report={passed:true,at:new Date().toISOString(),checkedRows:checked,identityCount:after.identities.length,counts:afterAudit.counts,allExistingFieldsUnchanged:true,eightFloorsPerHostel:true};
await writeFile('test-results/mobile-hosted-preservation.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));

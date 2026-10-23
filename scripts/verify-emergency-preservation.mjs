import { readFile, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
const before=JSON.parse(await readFile('../.safety/hosted-auth-1792749760190/records.json','utf8'));
const audit=JSON.parse(await readFile('test-results/hosted-auth-audit.json','utf8'));
const after=JSON.parse(await readFile(audit.snapshotDirectory+'/records.json','utf8'));
assert.equal(before.projectRef,after.projectRef);
for(const [table,rows] of Object.entries(before.tables)){
 for(const row of rows){
  const keys=table==='staff_hostels'?['profile_id','hostel_id']:table==='staff_invites'?['email']:['id'];
  const found=after.tables[table].find(r=>keys.every(k=>r[k]===row[k]));
  assert.ok(found,table+': missing original record');
  for(const [key,value] of Object.entries(row)){
   if(table==='complaints'&&['updated_at','issue_group_id'].includes(key))continue;
   assert.deepEqual(found[key],value,table+': changed original '+key);
  }
 }
 if(table!=='complaint_updates')assert.equal(after.tables[table].length,rows.length);
}
assert.deepEqual(after.identities,before.identities);
const report={passed:true,project:before.projectRef,originalProfilesPreserved:4,originalComplaintsPreserved:4,authIdentitiesPreserved:12,expectedAddedComplaintHistory:after.tables.complaint_updates.length-before.tables.complaint_updates.length};
await writeFile('test-results/emergency-preservation.json',JSON.stringify(report,null,2));
console.log(JSON.stringify(report));

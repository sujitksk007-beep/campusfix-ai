import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir,mkdtemp } from 'node:fs/promises';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { setupDatabase } from './database-fixture.mjs';
test('complaint and identity survive a disk database close and reopen',async()=>{
  const root=path.resolve('test-results/overhaul');await mkdir(root,{recursive:true});const directory=await mkdtemp(path.join(root,'persistence-'));
  let db=await setupDatabase(directory);
  await db.exec("insert into student_admissions(email,enrollment_number,full_name,status) values('persistent@example.com','PERSIST-1','Persistent student','approved')");
  const profile=(await db.query("select provision_clerk_profile('user_persistent','https://test.clerk.accounts.dev','persistent@example.com','Persistent student',false) id")).rows[0].id;
  const complaint=(await db.query("insert into complaints(reporter_id,title,description,location,category,department,priority,priority_reason) values($1,'Persistent report','A complaint that must survive restart','Room 1','wifi','IT Services','low','Routine') returning id",[profile])).rows[0].id;
  await db.close();db=new PGlite(directory);
  try {
    assert.equal((await db.query('select reporter_id from complaints where id=$1',[complaint])).rows[0].reporter_id,profile);
    assert.equal((await db.query("select provision_clerk_profile('user_persistent','https://test.clerk.accounts.dev','persistent@example.com','Persistent student',false) id")).rows[0].id,profile);
    assert.equal((await db.query('select count(*)::int n from complaint_updates where complaint_id=$1',[complaint])).rows[0].n,1);
  }finally{await db.close();}
});


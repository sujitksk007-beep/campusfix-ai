import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {setupDatabase} from './database-fixture.mjs';
const id=n=>`95000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
test('eight-floor upgrade preserves historical records, enforces exact locations and immutable creation time',async()=>{
 const db=await setupDatabase();try{
 await db.query("insert into auth.users values($1,'owner@example.com',now())",[id(1)]);
 await db.query("insert into profiles(id,email,full_name,role) values($1,'owner@example.com','Owner','admin')",[id(1)]);
 await db.query("insert into hostels(id,name) values($1,'Historical Hostel')",[id(2)]);
 await db.query("insert into hostel_rooms(id,hostel_id,block,floor,room) values($1,$2,'A','unknown','204')",[id(3),id(2)]);
 await db.query("insert into complaints(id,reporter_id,title,description,location,hostel_id,category,department,priority,priority_reason) values($1,$2,'Old fan issue','Historical preserved complaint','Unknown old location',$3,'electrical','Electrical Maintenance','low','Routine')",[id(4),id(1),id(2)]);
 const before=(await db.query('select * from complaints')).rows[0];
 await db.exec(await readFile(new URL('../supabase/migrations/202610230013_hostel_floor_locations.sql',import.meta.url),'utf8'));
 const after=(await db.query('select * from complaints')).rows[0];for(const key of Object.keys(before))assert.deepEqual(after[key],before[key]);assert.equal(after.location_review_required,true);
 assert.equal((await db.query('select count(*)::int n from hostel_floors')).rows[0].n,8);
 assert.equal((await db.query('select floor_id from hostel_rooms')).rows[0].floor_id,null);
 await assert.rejects(db.query('delete from hostel_floors where ordinal=7'),e=>e.code==='23514');
 await db.query("insert into hostels(id,name,floor_numbering) values($1,'New Hostel','one')",[id(5)]);
 const floors=(await db.query('select * from hostel_floors where hostel_id=$1 order by ordinal',[id(5)])).rows;
 assert.equal(floors.length,8);assert.equal(floors[0].label,'Floor 1');assert.equal(floors[7].label,'Floor 8');
 await db.query("select import_hostel_rooms($1,$2,'Main',array['204','205'])",[id(5),floors[0].id]);
 await db.query("select import_hostel_rooms($1,$2,'Main',array['204','205'])",[id(5),floors[0].id]);
 assert.equal((await db.query('select count(*)::int n from hostel_rooms where hostel_id=$1',[id(5)])).rows[0].n,2);
 const room=(await db.query("select * from hostel_rooms where hostel_id=$1 and room='204'",[id(5)])).rows[0];
 await db.query("update hostel_floors set label='First Floor' where id=$1",[floors[0].id]);
 assert.equal((await db.query('select floor from hostel_rooms where id=$1',[room.id])).rows[0].floor,'First Floor');
 const insert=(hostel,floor)=>db.query("insert into complaints(id,reporter_id,title,description,location,hostel_id,floor_id,room_id,category,department,priority,priority_reason,created_at) values($1,$2,'New fan issue','Fan is broken in this room','Room 204',$3,$4,$5,'electrical','Electrical Maintenance','low','Routine','2000-01-01') returning created_at",[id(6),id(1),hostel,floor,room.id]);
 await assert.rejects(insert(id(2),floors[0].id),e=>e.code==='22023');
 await assert.rejects(insert(id(5),floors[1].id),e=>e.code==='22023');
 const saved=(await insert(id(5),floors[0].id)).rows[0].created_at;assert.ok(new Date(saved).getFullYear()>2000);
 await db.query("update complaints set created_at='2001-01-01' where id=$1",[id(6)]);assert.deepEqual((await db.query('select created_at from complaints where id=$1',[id(6)])).rows[0].created_at,saved);
 await db.exec('set role authenticated');await assert.rejects(db.query("select import_hostel_rooms($1,$2,'Main',array['999'])",[id(5),floors[0].id]),e=>e.code==='42501');await db.exec('reset role');
 }finally{await db.close();}
});


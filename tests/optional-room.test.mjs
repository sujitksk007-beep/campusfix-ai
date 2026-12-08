import test from "node:test";
import assert from "node:assert/strict";
import { setupDatabase } from "./database-fixture.mjs";
import { readFile } from "node:fs/promises";

test("complaints allow no room, a manual room label, and a linked room", async () => {
  const db=await setupDatabase();
  try {
    const hostel="72000000-0000-4000-8000-000000000001";
    const student="74000000-0000-4000-8000-000000000001";
    const manualStudent="74000000-0000-4000-8000-000000000002";
    const textOnlyStudent="74000000-0000-4000-8000-000000000003";
    const linkedStudent="74000000-0000-4000-8000-000000000004";
    const room="75000000-0000-4000-8000-000000000001";
    await db.exec(await readFile(new URL("../supabase/migrations/202610230013_hostel_floor_locations.sql",import.meta.url),"utf8"));
    await db.exec(await readFile(new URL("../supabase/migrations/202612060001_optional_complaint_room.sql",import.meta.url),"utf8"));
    await db.exec(`insert into public.hostels(id,name,active) values('${hostel}','Room Optional Hostel',true);`);
    await db.exec(`
      insert into auth.users(id,email,email_confirmed_at) values('${student}','student1@nitp.ac.in',now()),('${manualStudent}','student2@nitp.ac.in',now()),('${textOnlyStudent}','student3@nitp.ac.in',now()),('${linkedStudent}','student4@nitp.ac.in',now());
      insert into public.profiles(id,email,full_name,role,active) values('${student}','student1@nitp.ac.in','Student 1','student',true),('${manualStudent}','student2@nitp.ac.in','Student 2','student',true),('${textOnlyStudent}','student3@nitp.ac.in','Student 3','student',true),('${linkedStudent}','student4@nitp.ac.in','Student 4','student',true);
    `);
    const floorId=(await db.query("select id from public.hostel_floors where hostel_id=$1 and ordinal=0",[hostel])).rows[0].id;
    await db.exec(`insert into public.hostel_rooms(id,hostel_id,floor_id,block,floor,room,active) values('${room}','${hostel}','${floorId}','Main','Ground Floor','204',true);`);
    const insert=`insert into public.complaints(id,request_id,reporter_id,title,description,hostel_id,floor_id,room_id,room_number,location,category,department,priority,priority_reason,status,last_actor_id)
      values(gen_random_uuid(),gen_random_uuid(),$4,$1,'Detailed report description','${hostel}','${floorId}',$2,$3,'pending location','Other','General Administration','low','test','pending_approval',$4) returning room_id,room_number,location`;
    const blank=(await db.query(insert,["Blank room",null,null,student])).rows[0];
    assert.equal(blank.room_id,null);assert.equal(blank.room_number,null);assert.match(blank.location,/Ground Floor/);
    const manual=(await db.query(insert,["Manual room",null,"305",manualStudent])).rows[0];
    assert.equal(manual.room_id,null);assert.equal(manual.room_number,"305");assert.match(manual.location,/Room 305/);
    const textOnly=(await db.query(insert,["Text only",null,"Common Washroom",textOnlyStudent])).rows[0];
    assert.equal(textOnly.room_id,null);assert.equal(textOnly.room_number,"Common Washroom");
    const linked=(await db.query(insert,["Linked room",room,null,linkedStudent])).rows[0];
    assert.equal(linked.room_id,room);assert.equal(linked.room_number,"204");assert.match(linked.location,/Room 204/);
  } finally { await db.close(); }
});

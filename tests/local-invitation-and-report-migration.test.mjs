import test from "node:test";
import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";

const studentId = "71000000-0000-4000-8000-000000000001";
const hostelId = "72000000-0000-4000-8000-000000000001";
const floorId = "73000000-0000-4000-8000-000000000001";
const staffId = "74000000-0000-4000-8000-000000000001";

async function localDatabase() {
  const db = new PGlite({ extensions: { pgcrypto } });
  for (const file of ["001_campusfix_v2.sql", "003_migrated_workspace_policies.sql", "007_optional_complaint_room.sql", "008_staff_setup_and_student_complaints.sql", "009_complaint_workflow_policies.sql", "010_all_departments_staff.sql", "011_staff_resolution_photo.sql"]) {
    await db.exec(await readFile(new URL(`../db/migrations/${file}`, import.meta.url), "utf8"));
  }
  return db;
}

test("Staff invitation activates once and student report INSERT permits blank or custom room values", async () => {
  const db = await localDatabase();
  try {
    await db.exec(`
      INSERT INTO app.profiles(id,username,full_name,password_hash,role,account_status,identity_status,department)
        VALUES('${studentId}','student001','Test Student','test-hash','student','ACTIVE','SELF_REGISTERED_UNVERIFIED','Civil');
      INSERT INTO app.profiles(id,username,full_name,password_hash,role,account_status,identity_status,department,password_reset_required)
        VALUES('${staffId}','staff@example.com','Test Staff','random-hash','staff','ACTIVE','SELF_REGISTERED_UNVERIFIED','IT Services',true);
      INSERT INTO app.hostels(id,name,description,active) VALUES('${hostelId}','Test Hostel','Boys Hostel',true);
      INSERT INTO app.hostel_floors(id,hostel_id,ordinal,label) VALUES('${floorId}','${hostelId}',0,'Ground Floor');
      INSERT INTO private.context_key(id,secret) VALUES(true,'test-only-context-key');
    `);

    const tokenHash = "a".repeat(64);
    await db.query("INSERT INTO app.staff_setup_tokens(id,user_id,token_hash,expires_at) VALUES($1,$2,$3,now()+interval '1 hour')", [randomUUID(), staffId, tokenHash]);
    const passwordHash = "$argon2id$v=19$m=65536,t=3,p=1$synthetic$synthetic";
    const activated = await db.query("SELECT username FROM app.consume_staff_setup($1,$2)", [tokenHash, passwordHash]);
    assert.deepEqual(activated.rows, [{ username: "staff@example.com" }]);
    assert.equal((await db.query("SELECT count(*)::int AS count FROM app.consume_staff_setup($1,$2)", [tokenHash, passwordHash])).rows[0].count, 0);
    const staff = (await db.query("SELECT account_status,password_reset_required,session_version,password_hash FROM app.profiles WHERE id=$1", [staffId])).rows[0];
    assert.deepEqual(staff, { account_status: "ACTIVE", password_reset_required: false, session_version: 1, password_hash: passwordHash });

    await db.exec("SET ROLE campusfix_app");
    const signature = createHmac("sha256", "test-only-context-key").update(`${studentId}:student:0`).digest("hex");
    await db.query("SELECT set_config('campusfix.uid',$1,false),set_config('campusfix.role','student',false),set_config('campusfix.version','0',false),set_config('campusfix.sig',$2,false)", [studentId, signature]);
    const insert = `INSERT INTO app.complaints(id,public_id,request_id,reporter_id,title,description,hostel_id,floor_id,room_id,room_number,location,category,department,priority,priority_reason,status,last_actor_id,created_at,updated_at)
      VALUES($1,$2,$3,$4,'Test report','A detailed report for repair','${hostelId}','${floorId}',NULL,$5,'Test Hostel · Ground Floor','Other','General Administration','low','Routine','pending_approval',$4,now(),now()) RETURNING room_id,room_number`;
    for (const roomNumber of [null, "305"]) {
      const result = await db.query(insert, [randomUUID(), `CF-TEST-${randomUUID()}`, randomUUID(), studentId, roomNumber]);
      assert.equal(result.rows[0].room_id, null);
      assert.equal(result.rows[0].room_number, roomNumber);
    }
  } finally { await db.close(); }
});

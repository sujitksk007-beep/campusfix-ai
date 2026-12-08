import pg from "pg";
import { createHmac, randomUUID } from "node:crypto";
import argon2 from "argon2";

const app = new pg.Client({ connectionString: process.env.CAMPUSFIX_DATABASE_URL });
const bootstrap = new pg.Client({ connectionString: process.env.CAMPUSFIX_BOOTSTRAP_DATABASE_URL });
await app.connect();
await bootstrap.connect();
try {
  const username = `audit_${randomUUID().replaceAll("-", "").slice(0, 12)}`;
  const studentHash = await argon2.hash("Synthetic-only-test-password-582!", { type: argon2.argon2id, memoryCost: 65536, timeCost: 3, parallelism: 1 });
  await app.query("BEGIN");
  const userId = (await app.query("select app.register_student($1,$2,$3,$4,$5,$6) id", [username, "Synthetic Audit Student", studentHash, "AUDIT-ONLY", "Engineering", 2])).rows[0].id;
  const login = await app.query("select * from app.lookup_login($1)", [username]);
  if (login.rowCount !== 1 || login.rows[0].role !== "student") throw new Error("registration or credentials lookup failed");
  const signature = createHmac("sha256", process.env.CAMPUSFIX_DB_CONTEXT_SECRET).update(`${userId}:student:0`).digest("hex");
  await app.query("select app.set_request_context($1,$2,$3,$4)", [userId, "student", 0, signature]);
  const ownProfile = await app.query("select id from app.profiles");
  if (ownProfile.rowCount !== 1 || ownProfile.rows[0].id !== userId) throw new Error("student RLS profile scope failed");
  let writeDenied = false;
  await app.query("SAVEPOINT expected_write_denial");
  try { await app.query("insert into app.hostels(id,name,active) values($1,$2,true)", [randomUUID(), "Unauthorized test write"]); }
  catch { writeDenied = true; await app.query("ROLLBACK TO SAVEPOINT expected_write_denial"); }
  if (!writeDenied) throw new Error("student write unexpectedly passed RLS");
  if ((await app.query("select department from app.profiles where id=$1", [userId])).rowCount !== 1) throw new Error("signed session context did not permit own profile read");
  const location = (await app.query("select h.id hostel_id,h.name,f.id floor_id,f.label from app.hostels h join app.hostel_floors f on f.hostel_id=h.id where h.active order by h.name,f.ordinal limit 1")).rows[0];
  if (!location) throw new Error("complaint INSERT check requires an active hostel and floor");
  for (const roomNumber of [null, "305"]) {
    const complaintId = randomUUID();
    const inserted = await app.query(`insert into app.complaints(
      id,public_id,request_id,reporter_id,title,description,hostel_id,floor_id,room_id,room_number,location,
      category,department,priority,priority_reason,status,last_actor_id,created_at,updated_at,location_review_required
    ) values($1,$2,$3,$4,'Synthetic policy check','Rollback-only database policy verification',$5,$6,null,$7,$8,
      'Other','General Administration','low','Routine policy check','pending_approval',$4,now(),now(),false)
      returning room_id,room_number`, [complaintId, `CF-AUDIT-${complaintId.slice(0,8)}`, randomUUID(), userId, location.hostel_id, location.floor_id, roomNumber, `${location.name} · ${location.label}`]);
    if (inserted.rowCount !== 1 || inserted.rows[0].room_id !== null || inserted.rows[0].room_number !== roomNumber) {
      throw new Error(`student complaint INSERT RLS/optional-room check failed for room=${roomNumber ?? "blank"}`);
    }
    const photoPath = `${userId}/${randomUUID()}.webp`;
    const attachmentId = randomUUID();
    const attachment = await app.query(`insert into app.complaint_attachments(
      id,owner_id,storage_path,content_type,byte_size,state,created_at
    ) values($1,$2,$3,'image/webp',32,'uploaded',now()) returning id`, [attachmentId, userId, photoPath]);
    if (attachment.rowCount !== 1) throw new Error("student photo metadata INSERT RLS check failed");
    const linked = await app.query("update app.complaint_attachments set complaint_id=$1 where id=$2 and owner_id=$3 returning complaint_id", [complaintId, attachmentId, userId]);
    if (linked.rowCount !== 1 || linked.rows[0].complaint_id !== complaintId) throw new Error("student photo-to-complaint link UPDATE RLS check failed");
  }
  await app.query("ROLLBACK");

  await bootstrap.query("BEGIN");
  const adminName = `audit_${randomUUID().replaceAll("-", "").slice(0, 12)}`;
  const adminHash = await argon2.hash("Synthetic-only-admin-password-492!", { type: argon2.argon2id, memoryCost: 65536, timeCost: 3, parallelism: 1 });
  let firstAdminBootstrap = false;
  let duplicateDenied = false;
  try {
    await bootstrap.query("select app.bootstrap_admin($1,$2,$3)", [adminName, "Synthetic Bootstrap Admin", adminHash]);
    firstAdminBootstrap = true;
  } catch (error) {
    if (!String(error?.message).includes("An administrator already exists")) throw error;
    duplicateDenied = true;
  }
  if (firstAdminBootstrap) {
    try { await bootstrap.query("select app.bootstrap_admin($1,$2,$3)", [adminName, "Synthetic Bootstrap Admin", adminHash]); }
    catch { duplicateDenied = true; }
  }
  if (!duplicateDenied) throw new Error("duplicate admin bootstrap unexpectedly passed");
  await bootstrap.query("ROLLBACK");
  await app.query("BEGIN");
  const limiterKey = randomUUID().replaceAll("-", "").padStart(64,"0");
  const attempts=[];for(let i=0;i<11;i++)attempts.push((await app.query("select app.allow_login_attempt($1) allowed",[limiterKey])).rows[0].allowed);
  if(attempts.slice(0,10).some(v=>!v)||attempts[10]!==false)throw new Error(`login rate limiter threshold failed: ${JSON.stringify(attempts)}`);
  await app.query("ROLLBACK");
  console.log(JSON.stringify({ registration: "passed", credentialsLookup: "passed", signedStudentRls: "passed", studentWriteDenied: writeDenied, blankRoomComplaintInsert: "passed", customRoomComplaintInsert: "passed", photoMetadataAndLinkRls: "passed", loginRateLimit: "passed", firstAdminBootstrap: firstAdminBootstrap ? "passed" : "skipped: administrator already exists", duplicateBootstrapDenied: duplicateDenied, persistedTestRows: 0 }));
} finally { await app.end(); await bootstrap.end(); }

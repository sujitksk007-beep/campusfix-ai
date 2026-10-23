import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const migrations = new URL("../supabase/migrations/", import.meta.url);

test("complete migration chain preserves data and enforces current workflow and isolation", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role bypassrls;
      create schema auth;
      create schema storage;
      create function auth.jwt() returns jsonb language sql stable as $$
        select jsonb_build_object('sub',current_setting('request.jwt.claim.sub',true),'iss',current_setting('request.jwt.claim.iss',true))
      $$;
      create table auth.users(id uuid primary key, email text, email_confirmed_at timestamptz);
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
      $$;
      create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
      create table storage.objects(id uuid primary key default gen_random_uuid(), bucket_id text, name text);
      create function storage.foldername(text) returns text[] language sql immutable as $$
        select (string_to_array($1, '/'))[1:array_length(string_to_array($1, '/'),1)-1]
      $$;
      grant usage on schema public, auth, storage to anon, authenticated, service_role;
      grant execute on function auth.uid() to anon, authenticated, service_role;
      grant select on storage.objects to authenticated;
      alter table storage.objects enable row level security;
    `);
    // Exercise the historical provider transitions, then enforce the NITP cutover below.
    const files = (await readdir(migrations)).filter(f => f.endsWith(".sql") && f<'202610230011').sort();
    assert.ok(files.length >= 17);
    for (const [index, file] of files.entries()) {
      if (index === 7) await db.exec("create policy accidental_write on profiles for all to authenticated using (true)");
      // Reproduce the hosted installation whose recorded WhatsApp migration
      // did not actually contain the optional columns used by the dashboard.
      if (index === 10) await db.exec("alter table profiles drop column whatsapp_number; alter table complaints drop column eta; alter table complaints drop column stacked_count;");
      await db.exec(await readFile(new URL(file, migrations), "utf8"));
      if (index === 10) {
        assert.equal((await db.query("select stacked_count from complaints limit 1")).rows[0].stacked_count, 0);
        await db.query("select eta from complaints limit 0");
        await db.query("select whatsapp_number from profiles limit 0");
        // The repair can also run on an already-correct installation.
        await db.exec(await readFile(new URL(file, migrations), "utf8"));
      }
      if (index === 1) {
        for (const [n, role] of [[1, "student"], [2, "student"], [3, "admin"], [4, "staff"], [5, "staff"]]) {
          await db.query("insert into auth.users values($1,$2,now())", [id(n), `user${n}@example.com`]);
          await db.query(`insert into profiles(id,email,full_name,role,department,phone,call_enabled)
            values($1,$2,$3,$4,$5,$6,$7)`, [id(n), `user${n}@example.com`, `User ${n}`, role, role === "staff" ? "IT Services" : null, `+91999999999${n}`, role !== "student"]);
        }
        await db.query("insert into hostels(id,name) values($1,'Hostel A'),($2,'Hostel B')", [id(10), id(11)]);
        await db.query(`insert into complaints(id,reporter_id,title,description,hostel_id,location,category,department,priority,priority_reason)
          values($1,$2,'Legacy issue','A historical report to preserve',$3,'Room 101','wifi','IT Services','medium','Routine repair')`, [id(20), id(1), id(10)]);
      }
      if (index >= 1) {
        assert.equal((await db.query("select count(*)::int n from profiles")).rows[0].n, 5, file);
        assert.equal((await db.query("select count(*)::int n from complaints")).rows[0].n, 1, file);
      }
    }
    assert.equal((await db.query("select status from complaints where id=$1", [id(20)])).rows[0].status, "pending_approval");
    assert.equal((await db.query("select count(*)::int n from complaint_updates where complaint_id=$1", [id(20)])).rows[0].n, 2);
    await db.query("insert into staff_hostels(profile_id,hostel_id) values($1,$2),($3,$4)", [id(4), id(10), id(5), id(11)]);

    // Broad policies left behind by an older installation must be removed as well.
    const broad = await db.query("select policyname from pg_policies where schemaname='public' and cmd <> 'SELECT'");
    assert.deepEqual(broad.rows, []);
    for (const signature of [
      "public.upsert_staff(text,text,text,text,boolean,boolean,uuid[],boolean)",
      "public.claim_message_jobs(integer)", "public.claim_call_jobs(integer)",
      "public.provision_verified_profile(uuid,boolean)",
    ]) {
      const result = await db.query("select has_function_privilege('authenticated',$1,'execute') allowed", [signature]);
      assert.equal(result.rows[0].allowed, false, signature);
    }
    await db.query(`insert into complaints(id,reporter_id,title,description,hostel_id,location,category,department,priority,priority_reason)
      values($1,$2,'Urgent WiFi outage','The connection is down during classes',$3,'Room 202','wifi','IT Services','high','Classes disrupted')`, [id(21), id(2), id(10)]);
    const recipients = (await db.query("select recipient_id from call_jobs where complaint_id=$1 order by recipient_id", [id(21)])).rows.map(r => r.recipient_id);
    assert.deepEqual(recipients, []); // No paid jobs in zero-cost edition.
    assert.equal((await db.query("select count(*)::int n from notifications where complaint_id=$1", [id(21)])).rows[0].n, 3);

    async function asUser(userId, fn) {
      await db.exec("begin; set local role authenticated");
      try {
        await db.query("select set_config('request.jwt.claim.sub',$1,true)", [userId]);
        return await fn();
      } finally { await db.exec("rollback"); }
    }
    await asUser(id(1), async () => {
      assert.deepEqual((await db.query("select id from complaints")).rows, [{ id: id(20) }]);
      await assert.rejects(db.exec("update profiles set role='admin'"), /permission denied/i);
    });
    await asUser(id(4), async () => assert.equal((await db.query("select count(*)::int n from complaints")).rows[0].n, 2));
    await asUser(id(5), async () => assert.deepEqual((await db.query("select id from complaints")).rows, []));
    await asUser(id(5), async () => assert.deepEqual((await db.query("select id from complaint_updates")).rows, []));
    await asUser(id(5), async () => assert.deepEqual((await db.query("select id from notifications")).rows, []));

    // Every application state persists, generates a timeline, and terminal states cancel queued calls.
    for (const status of ["approved", "work_started", "in_progress", "resolved", "verified", "pending_approval", "rejected", "pending_approval", "duplicate"]) {
      await db.query("update complaints set status=$1 where id=$2", [status, id(21)]);
    }
    assert.equal((await db.query("select count(*)::int n from complaint_updates where complaint_id=$1", [id(21)])).rows[0].n, 10);
    assert.ok((await db.query("select status from call_jobs where complaint_id=$1", [id(21)])).rows.every(r => r.status === "canceled"));

    // The new staff RPC is callable by the trusted service, validates hostels, and syncs scope.
    await db.query("select upsert_staff($1,'Technician','IT Services',null,false,true,$2::uuid[],false)", ["user4@example.com", [id(11)]]);
    assert.deepEqual((await db.query("select hostel_id from staff_hostels where profile_id=$1", [id(4)])).rows, [{ hostel_id: id(11) }]);
    await assert.rejects(db.query("select upsert_staff($1,'Technician','IT Services',null,false,true,$2::uuid[],false)", ["user4@example.com", []]), /active hostels/i);
    await db.query("insert into auth.users values($1,'newstaff@example.com',now())", [id(6)]);
    await db.query("select upsert_staff('newstaff@example.com','New staff','IT Services',null,false,true,$1::uuid[],false)", [[id(10)]]);
    await db.query("select provision_verified_profile($1,false)", [id(6)]);
    assert.equal((await db.query("select role from profiles where id=$1", [id(6)])).rows[0].role, "staff");
    assert.deepEqual((await db.query("select hostel_id from staff_hostels where profile_id=$1", [id(6)])).rows, [{ hostel_id: id(10) }]);
    assert.equal((await db.query("select activation_status from staff_invites where email='newstaff@example.com'")).rows[0].activation_status, "ACTIVE");

    // Expired messaging claims are ambiguous, not safe to send a second time.
    await db.exec("update notifications set message_status='dispatching',message_attempts=3,claimed_at=now()-interval '10 minutes'");
    assert.deepEqual((await db.query("select * from claim_message_jobs(10)")).rows, []);
    assert.ok((await db.query("select message_status from notifications")).rows.every(r => r.message_status === "failed"));
    await db.exec("select * from claim_call_jobs(10)");

    // Verified Clerk ownership links existing UUIDs; repeated sign-in never duplicates data.
    const issuer = "https://synthetic.clerk.accounts.dev";
    const link = async (subject, email, bootstrap = false) => (await db.query("select provision_clerk_profile($1,$2,$3,'Test user',$4) id", [subject, issuer, email, bootstrap])).rows[0].id;
    assert.equal(await link("user_studentA", "user1@example.com"), id(1));
    assert.equal(await link("user_studentA", "user1@example.com"), id(1));
    assert.equal((await db.query("select reporter_id from complaints where id=$1", [id(20)])).rows[0].reporter_id, id(1));
    await assert.rejects(link("user_collision", "user1@example.com"), /administrator review/i);
    await db.query("update profiles set active=false where id=$1", [id(2)]);
    await assert.rejects(link("user_inactive", "user2@example.com"), /inactive/i);
    await db.query("update profiles set active=true where id=$1", [id(2)]);
    await db.exec("insert into student_admissions(email,enrollment_number,full_name,status) values ('new@example.com','N-001','New Student','approved'),('concurrent@example.com','N-002','Concurrent Student','approved')");
    const newId = await link("user_new", "new@example.com");
    assert.equal(newId, await link("user_new", "new@example.com"));
    const repeated = await Promise.all(Array.from({length:8}, () => link("user_concurrent", "concurrent@example.com")));
    assert.equal(new Set(repeated).size, 1);
    assert.equal((await db.query("select count(*)::int n from profiles where clerk_user_id='user_concurrent'")).rows[0].n, 1);
    assert.equal((await db.query("select role from profiles where id=$1", [newId])).rows[0].role, "student");
    await db.query("select set_config('request.jwt.claim.iss',$1,false)", [issuer]);
    await asUser("user_studentA", async () => {
      assert.deepEqual((await db.query("select id from complaints")).rows, [{ id: id(20) }]);
      assert.equal((await db.query("select campusfix_complaint_stats() s")).rows[0].s.total, 1);
      await assert.rejects(db.query("select provision_clerk_profile('user_attack',$1,'attack@example.com','Attack',true)", [issuer]), /permission denied/i);
    });
    await db.query("select set_config('request.jwt.claim.iss','https://wrong-issuer.invalid',false)");
    await asUser("user_studentA", async () => assert.deepEqual((await db.query("select id from complaints")).rows, []));

    // Assignment and status history are atomic with the complaint write.
    await db.query("update complaints set assigned_staff_id=$1,last_actor_id=$2,status='approved' where id=$3", [id(4), id(3), id(20)]);
    assert.equal((await db.query("select count(*)::int n from complaint_assignments where complaint_id=$1 and ended_at is null", [id(20)])).rows[0].n, 1);
    assert.equal((await db.query("select previous_status from complaint_updates where complaint_id=$1 and status='approved' order by created_at desc limit 1", [id(20)])).rows[0].previous_status, "pending_approval");
    await db.query("update complaints set assigned_staff_id=null where id=$1", [id(20)]);
    assert.equal((await db.query("select count(*)::int n from complaint_assignments where complaint_id=$1 and ended_at is null", [id(20)])).rows[0].n, 0);

    // Tracked files attach once; an invalid file rolls the entire complaint transaction back.
    const path = `${id(1)}/${id(40)}.png`;
    await db.query("insert into complaint_attachments(owner_id,storage_path,content_type,byte_size) values($1,$2,'image/png',100)", [id(1), path]);
    const insertPhoto = (complaintId, owner, imagePath) => db.query(`insert into complaints(id,reporter_id,title,description,location,category,department,priority,priority_reason,image_path) values($1,$2,'Photo issue','A persisted image complaint','Room 101','wifi','IT Services','low','Routine',$3)`, [complaintId, owner, imagePath]);
    await assert.rejects(insertPhoto(id(41), id(2), path), /Upload is missing/);
    assert.equal((await db.query("select count(*)::int n from complaints where id=$1", [id(41)])).rows[0].n, 0);
    await insertPhoto(id(42), id(1), path);
    assert.equal((await db.query("select state from complaint_attachments where storage_path=$1", [path])).rows[0].state, "attached");
    await assert.rejects(insertPhoto(id(43), id(1), path), /Upload is missing/);
    await db.query("insert into complaint_attachments(owner_id,storage_path,content_type,byte_size,created_at) values($1,'abandoned.png','image/png',100,now()-interval '25 hours')", [id(1)]);
    assert.deepEqual((await db.query("select storage_path from claim_abandoned_attachments(25)")).rows, [{ storage_path: "abandoned.png" }]);
    const countBefore=(await db.query('select count(*)::int n from complaints')).rows[0].n;
    await db.exec(await readFile(new URL('202610230011_nitp_identity_policy.sql',migrations),'utf8'));
    assert.equal((await db.query('select count(*)::int n from complaints')).rows[0].n,countBefore);
    await asUser(id(1),async()=>assert.equal((await db.query('select * from complaints')).rows.length,0));
    await asUser('user_studentA',async()=>assert.equal((await db.query('select * from complaints')).rows.length,0));
    await db.exec('create table auth.identities(user_id uuid,provider text,identity_data jsonb)');
    await db.exec(await readFile(new URL('202610230012_verified_student_onboarding.sql',migrations),'utf8'));
    assert.equal((await db.query('select count(*)::int n from complaints')).rows[0].n,countBefore);
    await asUser(id(1),async()=>assert.equal((await db.query('select * from complaints')).rows.length,0));
    await db.exec(await readFile(new URL('202610230013_hostel_floor_locations.sql',migrations),'utf8'));
    assert.equal((await db.query('select count(*)::int n from complaints')).rows[0].n,countBefore);
    assert.equal((await db.query('select count(*)::int n from hostel_floors')).rows[0].n,8*(await db.query('select count(*)::int n from hostels')).rows[0].n);
  } finally { await db.close(); }
});




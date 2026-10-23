import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const people = {
  student: id(1), other: id(2), admin: id(3), it: id(4), missingPhone: id(5), electrical: id(6), inactive: id(7), optOut: id(8), outsider: id(9), unverified: id(10), unprovisioned: id(11),
};
const firstComplaint = id(101);
const otherComplaint = id(102);

test("PostgreSQL migrations, role isolation, durable incident events and call scheduling", async (t) => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role bypassrls;
      create schema auth;
      create schema storage;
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
    await db.exec(await readFile(new URL("../supabase/migrations/202609100001_campusfix_secure.sql", import.meta.url), "utf8"));
    await db.exec(await readFile(new URL("../supabase/migrations/202609100002_staff_management.sql", import.meta.url), "utf8"));
    const profiles = [
      [people.student, "student@nitp.ac.in", "Student One", "student", null, null, true, false],
      [people.other, "other@nitp.ac.in", "Student Two", "student", null, null, true, false],
      [people.admin, "warden@gmail.com", "Warden", "admin", null, "+919999999991", true, true],
      [people.it, "technician@gmail.com", "IT technician", "staff", "IT Services", "+919999999992", true, true],
      [people.missingPhone, "it@nitp.ac.in", "IT staff no phone", "staff", "IT Services", null, true, true],
      [people.electrical, "electric@gmail.com", "Electrician", "staff", "Electrical Maintenance", "+919999999993", true, true],
      [people.inactive, "inactive@nitp.ac.in", "Inactive IT staff", "staff", "IT Services", "+919999999994", false, true],
      [people.optOut, "otherwarden@gmail.com", "Other warden", "admin", null, "+919999999995", true, false],
      [people.unverified, "unverified@nitp.ac.in", "Unverified", "student", null, null, true, false],
    ];
    for (const profile of profiles) {
      await db.query("insert into auth.users(id,email,email_confirmed_at) values($1,$2,$3)", [profile[0], profile[1], profile[0] === people.unverified ? null : new Date().toISOString()]);
      await db.query("insert into public.profiles(id,email,full_name,role,department,phone,active,call_enabled) values($1,$2,$3,$4,$5,$6,$7,$8)", profile);
    }
    await db.query("insert into auth.users(id,email,email_confirmed_at) values($1,'outside@gmail.com',now()),($2,'no-profile@nitp.ac.in',now())", [people.outsider, people.unprovisioned]);
    const addComplaint = async (complaintId, reporterId, priority = "high", department = "IT Services") => db.query(`
      insert into public.complaints(id,reporter_id,title,description,location,category,department,priority,priority_reason)
      values($1,$2,'Wi-Fi unavailable','The hostel Wi-Fi has been unavailable since this morning.','Hostel A, first floor','wifi',$3,$4,'Daytime connectivity outage') returning *
    `, [complaintId, reporterId, department, priority]);
    await addComplaint(firstComplaint, people.student);
    await addComplaint(otherComplaint, people.other, "medium", "Electrical Maintenance");

    const transaction = async (role, userId, fn) => {
      await db.exec("begin");
      try {
        if (role) {
          assert.ok(["authenticated", "service_role", "anon"].includes(role));
          await db.exec(`set local role ${role}`);
        }
        if (userId) await db.query("select set_config('request.jwt.claim.sub',$1,true)", [userId]);
        return await fn();
      } finally { await db.exec("rollback"); }
    };

    await t.test("creation commits the incident, timeline, all department notifications and urgent outbox", async () => {
      const events = await db.query("select * from complaint_updates where complaint_id=$1", [firstComplaint]);
      assert.equal(events.rows.length, 1);
      assert.equal(events.rows[0].actor_id, people.student);
      const notifications = await db.query("select user_id from notifications where complaint_id=$1", [firstComplaint]);
      assert.deepEqual(notifications.rows.map((r) => r.user_id).sort(), [people.student, people.admin, people.it, people.missingPhone, people.optOut].sort());
      const calls = await db.query("select recipient_id,status,last_error from call_jobs where complaint_id=$1", [firstComplaint]);
      assert.equal(calls.rows.length, 3);
      assert.equal(calls.rows.find((r) => r.recipient_id === people.missingPhone).status, "blocked");
      assert.match(calls.rows.find((r) => r.recipient_id === people.missingPhone).last_error, /phone/);
      assert.equal((await db.query("select count(*)::int n from call_jobs where complaint_id=$1", [otherComplaint])).rows[0].n, 0);
    });

    await t.test("students can only read their own records and cannot write roles or complaint priority", async () => {
      await transaction("authenticated", people.student, async () => {
        assert.deepEqual((await db.query("select id from complaints")).rows.map((r) => r.id), [firstComplaint]);
        assert.deepEqual((await db.query("select id from profiles")).rows.map((r) => r.id), [people.student]);
        assert.equal((await db.query("select * from staff_invites")).rows.length, 0);
        assert.equal((await db.query("select * from call_jobs")).rows.length, 0);
        assert.ok((await db.query("select * from notifications")).rows.every((r) => r.user_id === people.student));
      });
      await assert.rejects(transaction("authenticated", people.student, () => db.query("update profiles set role='admin' where id=$1", [people.student])), /permission denied/);
      await assert.rejects(transaction("authenticated", people.student, () => db.query("update complaints set priority='critical' where id=$1", [firstComplaint])), /permission denied/);
      await assert.rejects(transaction("authenticated", people.student, () => db.query("select * from claim_call_jobs(10)")), /permission denied/);
    });

    await t.test("staff see only their department and inactive/unverified/unprovisioned users see no records", async () => {
      await transaction("authenticated", people.it, async () => assert.deepEqual((await db.query("select id from complaints")).rows.map((r) => r.id), [firstComplaint]));
      await transaction("authenticated", people.electrical, async () => assert.deepEqual((await db.query("select id from complaints")).rows.map((r) => r.id), [otherComplaint]));
      for (const user of [people.inactive, people.unverified, people.unprovisioned]) {
        await transaction("authenticated", user, async () => {
          assert.equal((await db.query("select * from complaints")).rows.length, 0);
          assert.equal((await db.query("select * from profiles")).rows.length, 0);
          assert.equal((await db.query("select * from notifications")).rows.length, 0);
        });
      }
      await assert.rejects(transaction("anon", null, () => db.query("select * from complaints")), /permission denied/);
      await transaction("authenticated", people.admin, async () => assert.equal((await db.query("select * from complaints")).rows.length, 2));
    });

    await t.test("a stale staff assignment cannot bypass the current department's privacy or call scope", async () => {
      await transaction(null, null, async () => {
        await db.query("update complaints set assigned_staff_id=$2,last_actor_id=$3 where id=$1", [firstComplaint, people.electrical, people.admin]);
        assert.equal((await db.query("select count(*)::int n from call_jobs where complaint_id=$1 and recipient_id=$2", [firstComplaint, people.electrical])).rows[0].n, 0);
        assert.equal((await db.query("select count(*)::int n from notifications where complaint_id=$1 and user_id=$2", [firstComplaint, people.electrical])).rows[0].n, 0);
        await db.exec("set local role authenticated");
        await db.query("select set_config('request.jwt.claim.sub',$1,true)", [people.electrical]);
        assert.deepEqual((await db.query("select id from complaints")).rows.map((r) => r.id), [otherComplaint]);
      });
    });

    await t.test("rerouting preserves the administrator's reason in the incident timeline", async () => {
      await transaction(null, null, async () => {
        await db.query("update complaints set department='Electrical Maintenance',priority_reason='Administrator routing review: Confirmed a damaged power supply.',last_actor_id=$2 where id=$1", [firstComplaint, people.admin]);
        const events = (await db.query("select note,actor_id from complaint_updates where complaint_id=$1", [firstComplaint])).rows;
        assert.ok(events.some((event) => event.actor_id === people.admin && event.note.includes('Electrical Maintenance') && event.note.includes('damaged power supply')));
      });
    });

    await t.test("database permits external students and verified external staff/admin", async () => {
      await transaction(null, null, () => db.query("insert into profiles(id,email,full_name,role) values($1,'outside@gmail.com','Outside student','student') on conflict do nothing", [people.outsider]));
      await transaction("authenticated", people.admin, async () => assert.equal((await db.query("select campusfix_role() role")).rows[0].role, "admin"));
      await transaction("authenticated", people.it, async () => assert.equal((await db.query("select campusfix_role() role")).rows[0].role, "staff"));
    });

    await t.test("profile provisioning verifies email, uses server membership, respects revocation and denies direct bootstrap", async () => {
      await assert.rejects(transaction("authenticated", people.student, () => db.query("select provision_verified_profile($1,true)", [people.student])), /permission denied/);
      await assert.rejects(transaction("service_role", null, () => db.query("select provision_verified_profile($1,true)", [people.unverified])), /Verified email ownership/);
      await assert.rejects(transaction("service_role", null, () => db.query("select provision_verified_profile($1,true)", [people.inactive])), /inactive/);
      await transaction("service_role", null, async () => {
        await db.query("select provision_verified_profile($1,false)", [people.outsider]);
        assert.equal((await db.query("select role from profiles where id=$1", [people.outsider])).rows[0].role, "student");
      });
      await transaction("service_role", null, async () => {
        await db.query("select provision_verified_profile($1,false)", [people.unprovisioned]);
        assert.equal((await db.query("select role from profiles where id=$1", [people.unprovisioned])).rows[0].role, "student");
        await db.query("select provision_verified_profile($1,true)", [people.outsider]);
        assert.equal((await db.query("select role from profiles where id=$1", [people.outsider])).rows[0].role, "admin");
      });
      await transaction("service_role", null, async () => {
        await db.query("select upsert_staff('outside@gmail.com','Invited technician','IT Services','+919999999999',true,true,false)");
        await db.query("select provision_verified_profile($1,false)", [people.outsider]);
        const staff = (await db.query("select role,department from profiles where id=$1", [people.outsider])).rows[0];
        assert.deepEqual(staff, { role: "staff", department: "IT Services" });
        await db.query("select upsert_staff('outside@gmail.com','Invited technician','IT Services','+919999999999',true,false,false)");
        await db.exec("savepoint revoked_signin");
        await assert.rejects(db.query("select provision_verified_profile($1,false)", [people.outsider]), /inactive/);
        await db.exec("rollback to savepoint revoked_signin");
        assert.equal((await db.query("select active from profiles where id=$1", [people.outsider])).rows[0].active, false);
      });
    });

    await t.test("failed creation and duplicate request IDs cannot leave partial notifications or calls", async () => {
      await transaction(null, null, async () => {
        const before = (await db.query("select count(*)::int n from notifications")).rows[0].n;
        const duplicate = (await db.query("select request_id from complaints where id=$1", [firstComplaint])).rows[0].request_id;
        await db.exec("savepoint duplicate_check");
        await assert.rejects(db.query(`insert into complaints(reporter_id,request_id,title,description,location,category,department,priority,priority_reason)
          values($1,$2,'Duplicate report','Duplicate with same submission identifier.','Hostel A','wifi','IT Services','high','Outage')`, [people.student, duplicate]), /unique constraint/);
        await db.exec("rollback to savepoint duplicate_check");
        assert.equal((await db.query("select count(*)::int n from notifications")).rows[0].n, before);
      });
    });

    await t.test("escalation and assignment create auditable updates without duplicate calls", async () => {
      await transaction(null, null, async () => {
        await db.query("update complaints set priority='critical',last_actor_id=$2 where id=$1", [firstComplaint, people.admin]);
        await db.query("update complaints set assigned_staff_id=$2,last_actor_id=$3 where id=$1", [firstComplaint, people.it, people.admin]);
        assert.equal((await db.query("select count(*)::int n from call_jobs where complaint_id=$1", [firstComplaint])).rows[0].n, 3);
        assert.equal((await db.query("select count(*)::int n from complaint_updates where complaint_id=$1", [firstComplaint])).rows[0].n, 3);
        await db.query("update complaints set priority='critical',last_actor_id=$2 where id=$1", [otherComplaint, people.admin]);
        assert.equal((await db.query("select count(*)::int n from call_jobs where complaint_id=$1", [otherComplaint])).rows[0].n, 2);
      });
    });

    await t.test("database limits reports to three per ten minutes and preserves idempotency errors", async () => {
      await transaction(null, null, async () => {
        await addComplaint(id(104), people.student, "medium");
        await addComplaint(id(105), people.student, "medium");
        await db.exec("savepoint report_limit");
        await assert.rejects(addComplaint(id(106), people.student, "medium"), (error) => error.code === "P0429");
        await db.exec("rollback to savepoint report_limit");
        const original = (await db.query("select request_id from complaints where id=$1", [firstComplaint])).rows[0].request_id;
        await db.exec("savepoint duplicate_limit");
        await assert.rejects(db.query(`insert into complaints(reporter_id,request_id,title,description,location,category,department,priority,priority_reason)
          values($1,$2,'Duplicate report','Duplicate with same submission identifier.','Hostel A','wifi','IT Services','high','Outage')`, [people.student, original]), (error) => error.code === "23505");
        await db.exec("rollback to savepoint duplicate_limit");
        assert.equal((await db.query("select count(*)::int n from complaints where reporter_id=$1", [people.student])).rows[0].n, 3);
        await db.query("update complaints set created_at=now()-interval '11 minutes' where reporter_id=$1", [people.student]);
        await addComplaint(id(106), people.student, "medium");
        assert.equal((await db.query("select count(*)::int n from complaints where reporter_id=$1", [people.student])).rows[0].n, 4);
      });
    });

    await t.test("queued call snapshots refresh to the current priority, summary and location", async () => {
      await transaction(null, null, async () => {
        await db.query("update complaints set priority='critical',summary='Wi-Fi outage affects all floors.',location='Hostel A, entire building',last_actor_id=$2 where id=$1", [firstComplaint, people.admin]);
        const jobs = (await db.query("select * from claim_call_jobs(25)")).rows;
        assert.equal(jobs.length, 2);
        assert.ok(jobs.every((job) => job.priority === "critical" && job.issue_title === "Wi-Fi outage affects all floors." && job.location === "Hostel A, entire building"));
      });
    });

    await t.test("claim is atomic per recipient, honors cooldown, leaves missing phones blocked", async () => {
      await transaction(null, null, async () => {
        await addComplaint(id(103), people.other, "critical");
        const first = await db.query("select * from claim_call_jobs(25)");
        assert.equal(first.rows.length, 2);
        assert.equal(new Set(first.rows.map((r) => r.recipient_id)).size, first.rows.length);
        assert.ok(first.rows.every((r) => r.attempts === 1 && r.status === "dispatching"));
        assert.ok(first.rows.every((r) => r.complaint_id === id(103)), "critical jobs are dispatched first");
        assert.equal((await db.query("select * from claim_call_jobs(25)")).rows.length, 0);
        await db.query("update call_jobs set status='completed' where status='dispatching'");
        assert.equal((await db.query("select * from claim_call_jobs(25)")).rows.length, 0, "completed calls still enforce the cooldown");
        await db.query("update call_jobs set claimed_at=now()-interval '11 minutes' where status='completed'");
        assert.equal((await db.query("select * from claim_call_jobs(25)")).rows.length, 2);
        assert.ok((await db.query("select * from call_jobs where recipient_id=$1", [people.missingPhone])).rows.every((r) => r.status === "blocked" && r.attempts === 0));
      });
    });

    await t.test("resolution cancels queued calls and records the actor plus reporter notification", async () => {
      await transaction(null, null, async () => {
        await db.query("update complaints set status='resolved',resolution_note='Connectivity restored.',last_actor_id=$2 where id=$1", [firstComplaint, people.it]);
        assert.ok((await db.query("select * from call_jobs where complaint_id=$1", [firstComplaint])).rows.every((r) => r.status === "canceled"));
        assert.equal((await db.query("select * from claim_call_jobs(25)")).rows.length, 0);
        const event = (await db.query("select * from complaint_updates where complaint_id=$1 and status='resolved'", [firstComplaint])).rows[0];
        assert.equal(event.actor_id, people.it);
        assert.match(event.note, /Connectivity restored/);
        assert.ok((await db.query("select resolved_at from complaints where id=$1", [firstComplaint])).rows[0].resolved_at);
        assert.equal((await db.query("select count(*)::int n from notifications where complaint_id=$1 and user_id=$2", [firstComplaint, people.student])).rows[0].n, 2);
      });
    });

    await t.test("deactivation and call opt-out are rechecked before dispatch", async () => {
      await transaction(null, null, async () => {
        await db.query("update profiles set active=false where id=$1", [people.it]);
        await db.query("update profiles set call_enabled=false where id=$1", [people.admin]);
        assert.equal((await db.query("select * from claim_call_jobs(25)")).rows.length, 0);
        assert.ok((await db.query("select status from call_jobs where recipient_id in ($1,$2)", [people.it, people.admin])).rows.every((r) => r.status === "canceled"));
      });
    });

    await t.test("uncertain dispatches are not automatically retried and three-attempt limit holds", async () => {
      await transaction(null, null, async () => {
        await db.query("update call_jobs set status='dispatching',attempts=1,claimed_at=now()-interval '6 minutes' where recipient_id=$1", [people.admin]);
        await db.query("update call_jobs set attempts=3 where recipient_id=$1", [people.it]);
        assert.equal((await db.query("select * from claim_call_jobs(25)")).rows.length, 0);
        assert.equal((await db.query("select status from call_jobs where recipient_id=$1", [people.admin])).rows[0].status, "uncertain");
      });
    });

    await t.test("staff management updates invitation and profile atomically and cannot overwrite admins", async () => {
      await assert.rejects(transaction("authenticated", people.student, () => db.query("select upsert_staff('attacker@gmail.com','Attacker','IT Services',null,false,true,false)")), /permission denied/);
      await assert.rejects(transaction("service_role", null, () => db.query("select upsert_staff('warden@gmail.com','Overwrite','IT Services',null,false,true,false)")), /Administrator accounts cannot be managed as staff/);
      await transaction("service_role", null, async () => {
        await db.query("update complaints set assigned_staff_id=$2,last_actor_id=$3 where id=$1", [firstComplaint, people.it, people.admin]);
        await db.query("select upsert_staff('technician@gmail.com','Renamed staff','Electrical Maintenance','+919999999996',true,false,false)");
        const profile = (await db.query("select * from profiles where id=$1", [people.it])).rows[0];
        const invite = (await db.query("select * from staff_invites where email='technician@gmail.com'")).rows[0];
        assert.equal(profile.active, false);
        assert.equal(profile.department, "Electrical Maintenance");
        assert.equal(invite.department, profile.department);
        assert.equal(invite.phone, profile.phone);
        assert.equal((await db.query("select assigned_staff_id from complaints where id=$1", [firstComplaint])).rows[0].assigned_staff_id, null);
        assert.ok((await db.query("select actor_id,note from complaint_updates where complaint_id=$1", [firstComplaint])).rows.some((event) => event.actor_id === null && event.note === "Staff assignment updated."));
      });
    });

    await t.test("evidence bucket is private and evidence belonging to another report is hidden", async () => {
      await transaction(null, null, async () => {
        const path = `${people.student}/proof.jpg`;
        await db.query("insert into storage.objects(bucket_id,name) values('complaint-evidence',$1)", [path]);
        await db.query("update complaints set image_path=$2 where id=$1", [firstComplaint, path]);
        assert.equal((await db.query("select public from storage.buckets where id='complaint-evidence'")).rows[0].public, false);
        await db.exec("set local role authenticated");
        await db.query("select set_config('request.jwt.claim.sub',$1,true)", [people.other]);
        assert.equal((await db.query("select * from storage.objects")).rows.length, 0);
        await db.query("select set_config('request.jwt.claim.sub',$1,true)", [people.student]);
        assert.equal((await db.query("select * from storage.objects")).rows.length, 1);
        await db.query("select set_config('request.jwt.claim.sub',$1,true)", [people.it]);
        assert.equal((await db.query("select * from storage.objects")).rows.length, 1);
      });
    });
  } finally { await db.close(); }
});

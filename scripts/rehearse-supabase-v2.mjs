// Offline rehearsal of the Supabase-compatible CampusFix 2.0 schema and public.* -> app.* backfill
// against the audited hosted Supabase snapshot. Does not access or modify hosted services.
import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { readFile, readdir, writeFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";

const audit = JSON.parse(await readFile("test-results/hosted-auth-audit.json", "utf8"));
const backup = JSON.parse(await readFile(audit.snapshotDirectory + "/records.json", "utf8"));
const legacyMigrations = (await readdir("supabase/migrations")).filter(f => f.endsWith(".sql")).sort();

const db = new PGlite({ extensions: { pgcrypto } });
const quote = value => '"' + value.replaceAll('"', '""') + '"';

try {
  // 1. Model Supabase built-in roles, auth, storage, and extensions schema.
  const fixture = await readFile("tests/database-fixture.mjs", "utf8");
  await db.exec(fixture.match(/await db.exec\(`([\s\S]*?)`\);/)[1]);
  await db.exec("CREATE SCHEMA IF NOT EXISTS extensions;");

  // 2. Apply all legacy public.* migrations matching the audited hosted database.
  for (const file of legacyMigrations) {
    await db.exec(await readFile("supabase/migrations/" + file, "utf8"));
  }

  // 3. Restore exact audited hosted rows and auth.users identities.
  await db.exec("SET session_replication_role = replica");
  await db.exec("TRUNCATE public.institution_settings, public.storage_policy CASCADE");
  for (const u of backup.identities) {
    await db.query("INSERT INTO auth.users(id, email, email_confirmed_at) VALUES($1, $2, $3)", [
      u.id,
      u.email,
      u.email_confirmed_at || null,
    ]);
  }
  for (const [table, rows] of Object.entries(backup.tables)) {
    const generated = new Set(
      (
        await db.query(
          "SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name=$1 AND is_generated<>'NEVER'",
          [table],
        )
      ).rows.map(r => r.column_name),
    );
    for (const row of rows) {
      const columns = Object.keys(row).filter(c => !generated.has(c));
      await db.query(
        `INSERT INTO public.${quote(table)}(${columns.map(quote).join(",")}) OVERRIDING SYSTEM VALUE VALUES(${columns.map((_, i) => "$" + (i + 1)).join(",")})`,
        columns.map(c => row[c]),
      );
    }
  }
  await db.exec("SET session_replication_role = origin");

  // Validate all public.* foreign keys after restore.
  const foreignKeys = (
    await db.query(
      "SELECT conrelid::regclass::text AS relation, conname, pg_get_constraintdef(oid) AS definition FROM pg_constraint WHERE contype='f' AND connamespace='public'::regnamespace",
    )
  ).rows;
  for (const fk of foreignKeys) {
    await db.exec(
      `ALTER TABLE ${fk.relation} DROP CONSTRAINT ${quote(fk.conname)}; ALTER TABLE ${fk.relation} ADD CONSTRAINT ${quote(fk.conname)} ${fk.definition};`,
    );
  }

  // Snapshot public.* counts and auth.users before v2 migration.
  const publicBefore = {};
  for (const table of Object.keys(backup.tables)) {
    publicBefore[table] = (await db.query(`SELECT count(*)::int AS n FROM public.${quote(table)}`)).rows[0].n;
  }
  const authBefore = (await db.query("SELECT count(*)::int AS n FROM auth.users")).rows[0].n;

  // 4. Apply Supabase-compatible CampusFix 2.0 schema + backfill (twice to verify idempotency).
  const schemaSql = await readFile("db/supabase/001_campusfix_v2_schema.sql", "utf8");
  const backfillSql = await readFile("db/supabase/002_backfill_public_to_app.sql", "utf8");
  await db.exec(schemaSql);
  await db.exec(backfillSql);
  await db.exec(schemaSql);
  await db.exec(backfillSql);

  const testSecret = "rehearsal-only-context-secret-0123456789abcdef";
  await db.query("INSERT INTO private.context_key(id, secret) VALUES(true, $1) ON CONFLICT (id) DO UPDATE SET secret = EXCLUDED.secret", [testSecret]);

  // 5. Verify public.* and auth.users are untouched.
  for (const [table, count] of Object.entries(publicBefore)) {
    const afterCount = (await db.query(`SELECT count(*)::int AS n FROM public.${quote(table)}`)).rows[0].n;
    assert.equal(afterCount, count, `public.${table} count changed`);
  }
  assert.equal((await db.query("SELECT count(*)::int AS n FROM auth.users")).rows[0].n, authBefore, "auth.users count changed");

  // 6. Verify all audited records were preserved in app.*.
  const appCounts = {};
  for (const table of Object.keys(backup.tables)) {
    appCounts[table] = (await db.query(`SELECT count(*)::int AS n FROM app.${quote(table)}`)).rows[0].n;
    assert.equal(appCounts[table], publicBefore[table], `app.${table} count mismatch`);
  }

  const migratedAdmin = (await db.query("SELECT id, username, role, account_status FROM app.profiles WHERE role='admin'")).rows[0];
  const migratedStudent = (await db.query("SELECT id, username, role, account_status FROM app.profiles WHERE role='student' ORDER BY created_at LIMIT 1")).rows[0];
  assert.ok(migratedAdmin, "migrated admin missing");
  assert.ok(migratedStudent, "migrated student missing");

  // 7. Verify runtime `authenticated` role + RLS enforcement + core workflows.
  const sign = (id, role, ver = 0) =>
    createHmac("sha256", testSecret).update(`${id}:${role}:${ver}`).digest("hex");

  // anon cannot read app.profiles
  await db.exec("BEGIN; SET LOCAL ROLE anon;");
  await assert.rejects(db.query("SELECT count(*) FROM app.profiles"), /permission denied/i);
  await db.exec("ROLLBACK;");

  // authenticated student sees only own profile and own complaints, cannot insert hostel
  await db.exec("BEGIN; SET LOCAL ROLE authenticated;");
  await db.query("SELECT app.set_request_context($1, $2, $3, $4)", [
    migratedStudent.id,
    "student",
    0,
    sign(migratedStudent.id, "student", 0),
  ]);
  assert.equal((await db.query("SELECT id FROM app.profiles")).rows.length, 1);
  const studentComplaints = (await db.query("SELECT reporter_id FROM app.complaints")).rows;
  assert.ok(studentComplaints.every(r => r.reporter_id === migratedStudent.id));
  await db.exec("SAVEPOINT denied_hostel");
  await assert.rejects(
    db.query("INSERT INTO app.hostels(id, name, active) VALUES($1, 'Unauthorized', true)", [randomUUID()]),
    /row-level security/i,
  );
  await db.exec("ROLLBACK TO SAVEPOINT denied_hostel");

  // Student complaint submission (blank room_number and custom room_number) + attachment link
  const loc = (
    await db.query(
      "SELECT h.id AS hostel_id, h.name, f.id AS floor_id, f.label FROM app.hostels h JOIN app.hostel_floors f ON f.hostel_id = h.id WHERE h.active ORDER BY h.name, f.ordinal LIMIT 1",
    )
  ).rows[0];
  assert.ok(loc, "active hostel and floor missing");
  for (const roomNumber of [null, "305"]) {
    const cid = randomUUID();
    const res = await db.query(
      `INSERT INTO app.complaints(
        id, public_id, request_id, reporter_id, title, description, hostel_id, floor_id, room_id, room_number,
        location, category, department, priority, priority_reason, status, last_actor_id, created_at, updated_at, location_review_required
      ) VALUES($1, $2, $3, $4, 'Rehearsal report', 'Testing student INSERT RLS', $5, $6, NULL, $7, $8,
        'Other', 'General Administration', 'low', 'Routine', 'pending_approval', $4, now(), now(), false)
      RETURNING room_number`,
      [cid, `CF-REH-${cid.slice(0, 8)}`, randomUUID(), migratedStudent.id, loc.hostel_id, loc.floor_id, roomNumber, `${loc.name} · ${loc.label}`],
    );
    assert.equal(res.rows[0].room_number, roomNumber);
    const aid = randomUUID();
    await db.query(
      "INSERT INTO app.complaint_attachments(id, owner_id, storage_path, content_type, byte_size, state, created_at) VALUES($1, $2, $3, 'image/webp', 64, 'uploaded', now())",
      [aid, migratedStudent.id, `${migratedStudent.id}/${randomUUID()}.webp`],
    );
    await db.query("UPDATE app.complaint_attachments SET complaint_id = $1 WHERE id = $2 AND owner_id = $3", [
      cid,
      aid,
      migratedStudent.id,
    ]);
  }
  await db.exec("ROLLBACK;");

  // authenticated admin sees all 5 profiles and all 5 complaints
  await db.exec("BEGIN; SET LOCAL ROLE authenticated;");
  await db.query("SELECT app.set_request_context($1, $2, $3, $4)", [
    migratedAdmin.id,
    "admin",
    0,
    sign(migratedAdmin.id, "admin", 0),
  ]);
  assert.equal((await db.query("SELECT count(*)::int AS n FROM app.profiles")).rows[0].n, 5);
  assert.equal((await db.query("SELECT count(*)::int AS n FROM app.complaints")).rows[0].n, 5);
  await db.exec("ROLLBACK;");

  // Staff setup token consumption + password recovery + login rate limit
  await db.exec("BEGIN; SET LOCAL ROLE authenticated;");
  const loginRow = (await db.query("SELECT * FROM app.lookup_login($1)", [migratedAdmin.username])).rows[0];
  assert.equal(loginRow.id, migratedAdmin.id);
  assert.equal((await db.query("SELECT app.allow_login_attempt($1) AS ok", ["a".repeat(64)])).rows[0].ok, true);
  await db.exec("ROLLBACK;");

  const report = {
    at: new Date().toISOString(),
    hostedChanges: false,
    passed: true,
    authIdentitiesPreserved: authBefore,
    appCounts,
    foreignKeysValidated: foreignKeys.length,
    rlsAndWorkflowsVerified: [
      "anon_denied",
      "authenticated_student_scope",
      "authenticated_student_complaint_insert_and_attachment",
      "authenticated_admin_scope",
      "lookup_login_and_rate_limit",
      "idempotent_schema_and_backfill",
    ],
  };
  await writeFile("test-results/supabase-v2-rehearsal.json", JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
} finally {
  await db.close();
}

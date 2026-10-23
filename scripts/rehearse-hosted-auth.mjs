// Offline rehearsal of the latest read-only export. Does not access hosted services.
import { PGlite } from '@electric-sql/pglite';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
const audit = JSON.parse(await readFile('test-results/hosted-auth-audit.json', 'utf8'));
const backup = JSON.parse(await readFile(audit.snapshotDirectory + '/records.json', 'utf8'));
const files = (await readdir('supabase/migrations')).filter(f => f.endsWith('.sql')).sort();
const baseline = files.filter(f => f < '202610230001');
const candidates = files.filter(f => f >= '202610230001');
const db = new PGlite();
const quote = value => '"' + value.replaceAll('"', '""') + '"';
try {
  const fixture = await readFile('tests/database-fixture.mjs', 'utf8');
  await db.exec(fixture.match(/await db.exec\(`([\s\S]*?)`\);/)[1]);
  for (const file of baseline) await db.exec(await readFile('supabase/migrations/' + file, 'utf8'));
  // Restore historical rows exactly, then explicitly validate every foreign key.
  await db.exec('set session_replication_role=replica');
  for (const u of backup.identities) await db.query('insert into auth.users values($1,$2,$3)', [u.id, u.email, u.email_confirmed_at || null]);
  for (const [table, rows] of Object.entries(backup.tables)) {
    const generated = new Set((await db.query("select column_name from information_schema.columns where table_schema='public' and table_name=$1 and is_generated<>'NEVER'", [table])).rows.map(r => r.column_name));
    for (const row of rows) {
      const columns = Object.keys(row).filter(c => !generated.has(c));
      await db.query(`insert into public.${quote(table)}(${columns.map(quote).join(',')}) overriding system value values(${columns.map((_, i) => '$' + (i + 1)).join(',')})`, columns.map(c => row[c]));
    }
  }
  await db.exec('set session_replication_role=origin');
  const foreignKeys = (await db.query("select conrelid::regclass::text as relation,conname,pg_get_constraintdef(oid) as definition from pg_constraint where contype='f' and connamespace='public'::regnamespace")).rows;
  for (const fk of foreignKeys) {
    await db.exec(`alter table ${fk.relation} drop constraint ${quote(fk.conname)}; alter table ${fk.relation} add constraint ${quote(fk.conname)} ${fk.definition};`);
  }
  const before = {};
  for (const table of Object.keys(backup.tables)) before[table] = (await db.query(`select * from public.${quote(table)}`)).rows;
  for (const file of candidates) await db.exec(await readFile('supabase/migrations/' + file, 'utf8'));
  for (const [table, rows] of Object.entries(before)) {
    const after = (await db.query(`select * from public.${quote(table)}`)).rows;
    if (table === 'complaint_updates') {
      const additions = after.filter(next => !rows.some(row => row.id === next.id));
      assert.equal(additions.length, before.complaints.length, 'One backfill event per complaint');
      assert.ok(additions.every(row => row.note === 'Complaint details updated.'), 'Unexpected timeline event');
    } else assert.equal(after.length, rows.length, table + ': row count changed');
    for (const row of rows) {
      const keys = table === 'staff_hostels' ? ['profile_id', 'hostel_id'] : [table === 'staff_invites' ? 'email' : 'id'];
      const found = after.find(next => keys.every(k => next[k] === row[k]));
      assert.ok(found, table + ': record missing');
      for (const key of Object.keys(row)) {
        // The issue_group_id backfill invokes the existing updated_at trigger.
        if (table === 'complaints' && key === 'updated_at') continue;
        assert.deepEqual(found[key], row[key], table + ': existing field changed: ' + key);
      }
    }
  }
  const report = { at: new Date().toISOString(), hostedChanges: false, passed: true,
    baselineAssumption: 'First 11 files; live ledger remains unverified. This is a rehearsal, not migration history.',
    candidates, foreignKeysValidated: foreignKeys.length,
    existingRowsAndFieldsPreserved: true, expectedChange: 'Complaint issue_group_id backfill updates updated_at and appends one details-updated timeline event per complaint; existing timeline rows are preserved.',
    limitations: 'PGlite fixture models Auth/Storage; this is not a full hosted schema clone or a hosted sign-in test.' };
  await writeFile('test-results/hosted-auth-rehearsal.json', JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
} finally { await db.close(); }

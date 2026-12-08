import assert from "node:assert/strict";
import { loadTs } from "../tests/load-ts.mjs";
const { lookupLogin, withIdentity, query } = loadTs("lib/database.ts");

const identities = {};
for (const name of ["auditstudenta", "auditstudentb", "auditstaff", "auditadmin"]) {
  identities[name] = await lookupLogin(name);
  assert.ok(identities[name], `missing disposable identity ${name}`);
}
const sequence = [
  ["auditstudenta", 1], ["auditstaff", 2], ["auditstudentb", 2], ["auditadmin", 3], ["auditstudenta", 1],
];
const backends = [];
for (const [username, expected] of sequence) {
  const result = await withIdentity(identities[username], async client => {
    const pid = (await client.query("select pg_backend_pid() pid")).rows[0].pid;
    const visible = await client.query("select id,reporter_id,department from app.complaints order by id");
    return { pid, rows: visible.rows };
  });
  assert.equal(result.rows.length, expected, `${username} complaint RLS scope`);
  backends.push(result.pid);
  const cleared = await query("select nullif(current_setting('campusfix.uid',true),'') uid");
  assert.equal(cleared.rows[0].uid, null, "transaction-local identity leaked after pool release");
}
assert.equal(new Set(backends).size, 1, "test must reuse the same pooled PostgreSQL connection");
const staffRows = await withIdentity(identities.auditstaff, async client => (await client.query("select distinct department from app.complaints")).rows.map(r => r.department));
assert.deepEqual(staffRows, ["Civil"], "Staff must not see unrelated departments");
console.log(JSON.stringify({ roles: { studentA: 1, staffCivil: 2, studentB: 2, admin: 3 }, samePooledConnection: true, identityResetAfterTransactions: true }));
process.exit(0);

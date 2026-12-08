import test from "node:test";
import assert from "node:assert/strict";
import { loadTs } from "./load-ts.mjs";

const studentId = "71000000-0000-4000-8000-000000000001";
const hostelId = "72000000-0000-4000-8000-000000000001";
const rows = [
  { id: "73000000-0000-4000-8000-000000000002", created_at: "2026-12-04T10:00:00.000Z", updated_at: "2026-12-04T10:00:00.000Z", resolved_at: null, reporter_id: studentId },
  { id: "73000000-0000-4000-8000-000000000001", created_at: "2026-12-03T10:00:00.000Z", updated_at: "2026-12-03T10:00:00.000Z", resolved_at: null, reporter_id: studentId },
];

function service(returnedRows = rows) {
  const calls = [];
  const { listCampusComplaints } = loadTs("lib/campusfix-complaints.ts", {
    "./database": { withIdentity: async (identity, operation) => { calls.push({ identity }); return operation({ query: async (sql, values) => { calls.push({ sql, values }); return { rows: returnedRows }; } }); } },
  });
  return { calls, listCampusComplaints };
}

test("Student report query applies role scope, filters, bounded pagination, and a validated cursor", async () => {
  const { calls, listCampusComplaints } = service();
  const identity = { id: studentId, username: "student001", full_name: "Student", role: "student", account_status: "ACTIVE", session_version: 0 };
  const profile = { id: studentId, role: "student", department: null, staff_hostels: [] };
  const first = await listCampusComplaints(identity, profile, "http://127.0.0.1:3000/api/complaints?limit=1&status=active&priority=high&from=2026-12-01");
  assert.equal(first.complaints.length, 1);
  assert.ok(first.next_cursor);
  assert.equal(calls[0].identity, identity);
  assert.match(calls[1].sql, /reporter_id = \$\d+::uuid/);
  assert.match(calls[1].sql, /status = ANY\(\$\d+::text\[\]\)/);
  assert.match(calls[1].sql, /priority = \$\d+/);
  assert.match(calls[1].sql, /created_at >= \$\d+::timestamptz/);
  assert.match(calls[1].sql, /ORDER BY created_at DESC,id DESC LIMIT \$\d+/);
  assert.ok(calls[1].values.includes(studentId));
  assert.equal(calls[1].values.at(-1), 2);

  const secondUrl = new URL("http://127.0.0.1:3000/api/complaints?limit=1&status=active&priority=high&from=2026-12-01");
  secondUrl.searchParams.set("cursor", first.next_cursor);
  const second = await listCampusComplaints(identity, profile, secondUrl.toString());
  assert.equal(second.complaints.length, 1);
  assert.match(calls[3].sql, /created_at < \$\d+::timestamptz OR \(created_at = \$\d+::timestamptz AND id < \$\d+::uuid\)/);
  await assert.rejects(listCampusComplaints(identity, profile, "http://127.0.0.1/api/complaints?from=2026-02-31"), error => error.status === 400);
  await assert.rejects(listCampusComplaints(identity, profile, "http://127.0.0.1/api/complaints?cursor=not-a-valid-cursor"), error => error.status === 400);
});

test("Staff report query constrains department and assigned hostels; Admin query stays role-wide", async () => {
  const { calls, listCampusComplaints } = service([]);
  const staffIdentity = { id: studentId, username: "staff001", full_name: "Staff", role: "staff", account_status: "ACTIVE", session_version: 0 };
  const staffProfile = { id: studentId, role: "staff", department: "Civil Maintenance", staff_hostels: [{ hostel_id: hostelId }] };
  const staffPage = await listCampusComplaints(staffIdentity, staffProfile, "http://127.0.0.1/api/complaints?limit=20&status=all");
  assert.deepEqual(staffPage.complaints, []);
  assert.match(calls[1].sql, /department = \$\d+/);
  assert.match(calls[1].sql, /hostel_id IS NULL OR hostel_id = ANY\(\$\d+::uuid\[\]\)/);
  assert.ok(calls[1].values.includes("Civil Maintenance"));
  assert.ok(calls[1].values.some(value => Array.isArray(value) && value.includes(hostelId)));

  const adminIdentity = { ...staffIdentity, role: "admin" };
  const adminProfile = { ...staffProfile, role: "admin" };
  await listCampusComplaints(adminIdentity, adminProfile, "http://127.0.0.1/api/complaints?limit=20");
  assert.doesNotMatch(calls[3].sql, /reporter_id =|department =/);
});

test("complaint report queries include nullable room IDs and custom room numbers", async () => {
  const complaint={...rows[0],hostel_id:hostelId,floor_id:"74000000-0000-4000-8000-000000000001",room_id:null,room_number:"Common Washroom",location:"Aryabhatta Hostel · Ground Floor · Room Common Washroom"};
  const {calls,listCampusComplaints}=service([complaint]);
  const identity={id:studentId,username:"student001",full_name:"Student",role:"student",account_status:"ACTIVE",session_version:0};
  const profile={id:studentId,role:"student",department:null,staff_hostels:[]};
  const result=await listCampusComplaints(identity,profile,"http://127.0.0.1/api/complaints");
  assert.match(calls[1].sql,/room_id,room_number/);
  assert.equal(result.complaints[0].room_id,null);
  assert.equal(result.complaints[0].room_number,"Common Washroom");
});

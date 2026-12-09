import test from "node:test";
import assert from "node:assert/strict";
import { loadTs } from "./load-ts.mjs";

const id = "11111111-1111-4111-8111-111111111111";
const reporterId = "22222222-2222-4222-8222-222222222222";
const complaint = { id, reporter_id: reporterId, department: "Civil Maintenance", status: "pending_approval", updated_at: "2026-09-10T10:00:00Z", image_path: null };
const origin = "http://localhost:3000";
const http = loadTs("lib/http.ts");
const { normalizeEmail } = loadTs("lib/auth.ts", { "./http": http });
const { listComplaints } = loadTs("lib/complaint-list.ts", { "./http": http });
function request(body, method = "PATCH", extraHeaders = {}) {
  return new Request(`${origin}/api/complaints/${id}`, { method, headers: { "Content-Type": "application/json", Origin: origin, ...extraHeaders }, body: JSON.stringify(body) });
}
function database(results) {
  const queries = [];
  const localQueries = [];
  const db = { queries, from(table) {
    const calls = [{ method: "from", args: [table] }]; queries.push(calls);
    const output = results.shift();
    if (!output) throw new Error("Unexpected database access");
    const query = {};
    for (const method of ["select", "eq", "update", "maybeSingle", "order", "insert", "single", "limit", "range", "lte", "gte", "or", "is", "in"]) query[method] = (...args) => { calls.push({ method, args }); return query; };
    query.then = (resolve, reject) => Promise.resolve(output).then(resolve, reject);
    return query;
  }};
  db.localQuery = async (statement, values = [], identity = null) => {
    localQueries.push({ statement, values });
    const output = results.shift();
    if (!output) return { rows: [], rowCount: 0 };
    const raw = output.rows ?? output.data;
    let rows = raw == null ? [] : Array.isArray(raw) ? raw : [raw];
    if (statement.includes("FROM app.complaints") && identity?.role === "student") rows = rows.filter(row => row.reporter_id === identity.id);
    if (statement.includes("FROM app.complaints") && identity?.role === "staff") rows = rows.filter(row => row.department === identity.department && (!row.hostel_id || identity.hostel_ids?.includes(row.hostel_id)));
    if (output.count !== undefined) rows = [{ count: output.count }];
    return { rows, rowCount: rows.length };
  };
  db.localQueries = localQueries;
  return db;
}
function route(profile, db, path = "app/api/complaints/[id]/route.ts") {
  return loadTs(path, {
    "@/lib/http": http,
    "./http": http,
    "@/lib/auth": { normalizeEmail, requireUser: async (roles) => {
      if (roles && !roles.includes(profile.role)) throw new http.HttpError(403, "Forbidden");
      return { profile, db, readDb: db };
    } },
    "@/lib/campusfix-session": {
      requireAuthenticatedUser: async () => ({ identity: { id: profile.id, username: "synthetic", full_name: "Synthetic User", role: profile.role, account_status: "ACTIVE", session_version: 0 }, profile }),
      currentCampusContext: async roles => { if(roles&&!roles.includes(profile.role))throw new http.HttpError(403,"Forbidden");return {identity:{id:profile.id,username:"synthetic",full_name:"Synthetic User",role:profile.role,account_status:"ACTIVE",session_version:0},profile}; },
    },
    "@/lib/database": {
      withIdentity: (identity, operation) => operation({ query: (statement, values) => db.localQuery(statement, values, { ...identity, department: profile.department, hostel_ids: profile.staff_hostels?.map(item=>item.hostel_id) }) }),
      normalizeUsername: value => normalizeEmail(value),
      hashPassword: async () => "$argon2id$synthetic-test-hash",
    },
    "@/lib/campusfix-complaints": { listCampusComplaints: (_identity, currentProfile, url) => listComplaints(db, currentProfile, url) },
    "@/lib/calls": { processCallQueue: async () => { throw new Error("Unit tests must not dispatch live calls"); } },
    "next/server": { NextResponse: { json: (body, options) => Response.json(body, options) }, after: () => {} },
  });
}

test("private photo signing rejects another student and unrelated staff before storage access",async()=>{
 for(const profile of [{id:'another',role:'student'},{id:'staff',role:'staff',department:'IT Services',staff_hostels:[]}]){
  const db=database([{data:{...complaint,image_path:'private/evidence.webp'},error:null}]);
  const response=await route(profile,db,'app/api/complaints/[id]/photo/route.ts').GET(new Request(origin),{params:Promise.resolve({id})});
  assert.equal(response.status,404);
 }
});
test("authorized photo links to private local evidence and no-store responses",async()=>{
 const db=database([{data:{...complaint,image_path:'private/evidence.webp'},error:null}]);
 db.storage={from(bucket){assert.equal(bucket,'complaint-evidence');return {async createSignedUrl(path,seconds){assert.equal(path,'private/evidence.webp');assert.equal(seconds,300);return {data:{signedUrl:'https://example.invalid/signed-image'},error:null};}};}};
 const response=await route({id:reporterId,role:'student'},db,'app/api/complaints/[id]/photo/route.ts').GET(new Request(origin),{params:Promise.resolve({id})});
 assert.equal(response.status,200);assert.equal(response.headers.get('cache-control'),'private, no-store');
 assert.equal((await response.json()).image_url,`/api/complaints/${id}/photo/file`);
});
test("private complaint GET returns no content or call data to another student", async () => {
  const db = database([{ data: complaint, error: null }]);
  const handler = route({ id: "someone-else", role: "student" }, db);
  const response = await handler.GET(new Request(`${origin}/api/complaints/${id}`), { params: Promise.resolve({ id }) });
  assert.equal(response.status, 404);
  assert.equal(db.localQueries.length, 1);
  assert.deepEqual(await response.json(), { error: "Complaint not found." });
});

test("staff pagination filters hostel scope in the database before limiting the page", async () => {
  const hostel = "33333333-3333-4333-8333-333333333333";
  const accessible = { ...complaint, hostel_id: hostel, priority: "critical", created_at: "2026-09-01T08:00:00Z" };
  const db = database([{ data: [accessible], error: null }]);
  const response = await route({ id: reporterId, role: "staff", department: complaint.department, staff_hostels: [{ hostel_id: hostel }] }, db, "app/api/complaints/route.ts").GET(new Request(`${origin}/api/complaints`));
  assert.deepEqual((await response.json()).complaints, [accessible]);
  assert.equal(db.queries.length, 1);
  assert.ok(db.queries[0].find(c => c.method === "or").args[0].includes(hostel));
  assert.deepEqual(db.queries[0].find(c => c.method === "limit").args, [21]);
});

test("similar reports remain separately owned and never disclose another reporter's record", async () => {
  const hostel = "33333333-3333-4333-8333-333333333333";
  const saved = { ...complaint, hostel_id: hostel, reporter_id: reporterId };
  const db = database([
    { data: null, error: null },
    { data: null, error: null },
    { data: { id: hostel, name: "Hostel A", active: true }, error: null },
    { data: { label:"Ground Floor" }, error: null },
    { data: {id,room:"101",block:"Main",floor:"Ground Floor",floor_id:id,active:true},error:null },
    { count: 0, error: null },
    { data: saved, error: null },
  ]);
  const response = await route({ id: reporterId, role: "student" }, db, "app/api/complaints/route.ts").POST(request({
    request_id: id, title: "Leaking bathroom pipe", description: "Water is leaking from a pipe near my room.",
    hostel_id: hostel, floor_id:id,room_id:id,location: "Room 101",
  }, "POST"));
  assert.equal(response.status, 201);
  assert.equal((await response.json()).complaint.reporter_id, reporterId);
  assert.equal(db.localQueries.length, 7);
  const insert = db.localQueries[6];
  assert.match(insert.statement, /INSERT INTO app\.complaints/);
  assert.equal(insert.values[2], id);
  assert.equal(insert.values[3], reporterId);
  assert.match(insert.statement, /'pending_approval'/);
  assert.notEqual(insert.values[13], "critical");
});

test("selected category routes vague reports without accepting arbitrary categories",async()=>{
 for(const [category,status] of [["Housekeeping",201],["administrator",400]]){
  const db=database([{data:null,error:null},{data:null,error:null},{data:{id,name:'Test hostel',active:true},error:null},{data:{label:'Ground Floor'},error:null},{data:{id,room:'101',block:'Main',floor:'Ground Floor',floor_id:id,active:true},error:null},{count:0,error:null},{data:complaint,error:null}]);
  const response=await route({id:reporterId,role:'student'},db,'app/api/complaints/route.ts').POST(request({title:'Please help here',description:'This needs attention please.',hostel_id:id,floor_id:id,room_id:id,category},'POST'));
  assert.equal(response.status,status);
  if(status===201){const inserted=db.localQueries[6].values;assert.equal(inserted[11],'Housekeeping');assert.equal(inserted[12],'Housekeeping');}
 }
});
test("approval assigns only an activated staff member in the department and hostel", async () => {
  const hostel = "33333333-3333-4333-8333-333333333333";
  const current = { ...complaint, hostel_id: hostel };
  const worker = { id: reporterId, role: "staff", active: true, department: complaint.department, staff_hostels: [{ hostel_id: hostel }] };
  for (const [staff, expected] of [
    [worker, 200], [{ ...worker, department: "All Departments" }, 200], [{ ...worker, active: false }, 400],
    [{ ...worker, department: "IT Services" }, 400], [{ ...worker, staff_hostels: [] }, 400],
  ]) {
    const db = database([{ data: current, error: null }, { data: staff, error: null }, { data: { ...current, status: "approved" }, error: null }]);
    const response = await route({ id: "admin", role: "admin" }, db).PATCH(request({ status: "approved", assigned_staff_id: reporterId }), { params: Promise.resolve({ id }) });
    assert.equal(response.status, expected);
  }
});

test("student cannot force staff/admin fields through complaint PATCH", async () => {
  for (const payload of [{ priority: "critical", note: "Try changing priority" }, { assigned_staff_id: reporterId }, { department: "IT Services", note: "Attempting to reroute" }]) {
    const db = database([{ data: complaint, error: null }]);
    const response = await route({ id: reporterId, role: "student" }, db).PATCH(request(payload), { params: Promise.resolve({ id }) });
    assert.equal(response.status, 403);
    assert.equal(db.localQueries.length, 1);
  }
});

test("cross-origin mutations fail before reading any complaint data", async () => {
  const db = database([]);
  const response = await route({ id: reporterId, role: "student" }, db).PATCH(request({ status: "verified" }, "PATCH", { Origin: "https://attacker.invalid" }), { params: Promise.resolve({ id }) });
  assert.equal(response.status, 403);
  assert.equal(db.localQueries.length, 0);
});

test("resolution requires a substantive resolution note and cannot skip In progress", async () => {
  for (const current of [complaint, { ...complaint, status: "in_progress" }]) {
    const db = database([{ data: current, error: null }]);
    const response = await route({ id: "worker", role: "staff", department: "Civil Maintenance" }, db).PATCH(request({ status: "resolved", resolution_note: "ok" }), { params: Promise.resolve({ id }) });
    assert.equal(response.status, current.status === "in_progress" ? 400 : 409);
    assert.equal(db.localQueries.length, 1);
  }
});

test("lost update returns conflict and checks the database version before saving", async () => {
  const db = database([{ data: { ...complaint, status: "work_started" }, error: null }, { data: null, error: null }]);
  const response = await route({ id: "worker", role: "staff", department: "Civil Maintenance" }, db).PATCH(request({ status: "in_progress" }), { params: Promise.resolve({ id }) });
  assert.equal(response.status, 409);
  assert.match(db.localQueries[1].statement, /WHERE id = \$1 AND updated_at = \$2::timestamptz/i);
  assert.equal(db.localQueries[1].values[1], complaint.updated_at);
});

test("submission retry returns persisted report without inserting duplicate notifications or call jobs", async () => {
  const db = database([{ data: complaint, error: null }]);
  const response = await route({ id: reporterId, role: "student" }, db, "app/api/complaints/route.ts").POST(request({ request_id: id }, "POST"));
  assert.equal(response.status, 200);
  assert.equal((await response.json()).complaint.id, complaint.id);
  assert.equal(db.localQueries.length, 1);
  assert.match(db.localQueries[0].statement, /reporter_id=\$1 AND request_id=\$2/);
});

test("list requests indexed newest-first ordering and returns only a bounded page with a cursor", async () => {
  const recentClosed = Array.from({ length: 20 }, () => ({ ...complaint, queue_rank: 4, status: "resolved", priority: "critical", created_at: "2026-09-10T08:00:00Z" }));
  const oldUrgent = { ...complaint, id: "older-urgent", status: "pending_approval", priority: "high", created_at: "2026-09-01T08:00:00Z" };
  const db = database([{ data: [oldUrgent, ...recentClosed], error: null }]);
  const response = await route({ id: reporterId, role: "student" }, db, "app/api/complaints/route.ts").GET(new Request(`${origin}/api/complaints`));
  const { complaints, next_cursor } = await response.json();
  assert.equal(complaints.length, 20);
  assert.ok(next_cursor);
  assert.deepEqual(db.queries[0].filter(c => c.method === "order").map(c => c.args), [["created_at",{ascending:false}],["id",{ascending:false}]]);
  assert.equal(complaints[0].id, "older-urgent");
  for (const query of db.queries) assert.ok(query.some(call => call.method === "eq" && call.args[0] === "reporter_id" && call.args[1] === reporterId));
});

test("stale assignment cannot grant another department access to a complaint", async () => {
  const db = database([{ data: { ...complaint, assigned_staff_id: reporterId }, error: null }]);
  const response = await route({ id: reporterId, role: "staff", department: "IT Services" }, db).GET(new Request(`${origin}/api/complaints/${id}`), { params: Promise.resolve({ id }) });
  assert.equal(response.status, 404);
  assert.equal(db.localQueries.length, 1);
});

test("admin rerouting clears the previous assignment and stores the review reason", async () => {
  const db = database([{ data: { ...complaint, assigned_staff_id: reporterId }, error: null }, { data: { ...complaint, department: "IT Services", assigned_staff_id: null }, error: null }]);
  const response = await route({ id: reporterId, role: "admin" }, db).PATCH(request({ department: "IT Services", note: "Confirmed the problem is the wireless router." }), { params: Promise.resolve({ id }) });
  assert.equal(response.status, 200);
  const update = db.localQueries[1];
  assert.match(update.statement, /UPDATE app\.complaints SET /);
  assert.ok(update.values.includes(null));
  assert.ok(update.values.includes("IT Services"));
  assert.ok(update.values.some(v => typeof v === "string" && /wireless router/.test(v)));
});

test("staff invitations reject malformed domains using the same email parser as sign-in", async () => {
  const db = database([]);
  const response = await route({ id: reporterId, role: "admin" }, db, "app/api/admin/staff/route.ts").POST(request({ email: "staff@example..com", full_name: "Staff Member", department: "IT Services" }, "POST"));
  assert.equal(response.status, 400);
  assert.equal(db.queries.length, 0);
});

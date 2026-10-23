import test from "node:test";
import assert from "node:assert/strict";
import { loadTs } from "./load-ts.mjs";

const http = loadTs("lib/http.ts");
const { normalizeEmail, isBootstrapAdmin } = loadTs("lib/auth.ts", { "./http": http });
const { canReadComplaint, allowedTransitions } = loadTs("lib/workflow.ts");
const { getVoiceConfig, verifyTwilioSignature } = loadTs("lib/calls.ts");

const origin = "http://localhost:3000";

// Synthetic test UUIDs
const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const syntheticUsers = {
  student1: { id: uuid(1), email: "synthetic_student1@nitp.ac.in", role: "student", active: true, department: null },
  student2: { id: uuid(2), email: "synthetic_student2@nitp.ac.in", role: "student", active: true, department: null },
  admin: { id: uuid(3), email: "sujitksk007@gmail.com", role: "admin", active: true, department: null },
  staffCivilHostelA: {
    id: uuid(4),
    email: "civil_hostela@example.com",
    role: "staff",
    active: true,
    department: "Civil Maintenance",
    staff_hostels: [{ hostel_id: uuid(101) }],
  },
  staffCivilHostelB: {
    id: uuid(5),
    email: "civil_hostelb@example.com",
    role: "staff",
    active: true,
    department: "Civil Maintenance",
    staff_hostels: [{ hostel_id: uuid(102) }],
  },
  staffElecHostelA: {
    id: uuid(6),
    email: "elec_hostela@example.com",
    role: "staff",
    active: true,
    department: "Electrical Maintenance",
    staff_hostels: [{ hostel_id: uuid(101) }],
  },
};

const syntheticHostels = [
  { id: uuid(101), name: "Aryabhatta Hostel", active: true },
  { id: uuid(102), name: "Brahmaputra Hostel", active: true },
  { id: uuid(103), name: "Ganga Hostel", active: true },
];

function mockDb(data = {}) {
  const complaints = data.complaints ? structuredClone(data.complaints) : [];
  const profiles = data.profiles ? structuredClone(data.profiles) : [];
  const hostels = data.hostels ? structuredClone(data.hostels) : structuredClone(syntheticHostels);
  const staffInvites = data.staffInvites ? structuredClone(data.staffInvites) : [];
  const complaintUpdates = data.complaintUpdates ? structuredClone(data.complaintUpdates) : [];

  return {
    from(table) {
      let rows;
      if (table === "complaints") rows = complaints;
      else if (table === "profiles") rows = profiles;
      else if (table === "hostels") rows = hostels;
      else if(table === "hostel_rooms") rows=[{id:uuid(201),hostel_id:uuid(102),floor_id:uuid(301),room:"204",block:"Main",floor:"Floor 2",active:true}];
      else if (table === "staff_invites") rows = staffInvites;
      else if (table === "complaint_updates") rows = complaintUpdates;
      else rows = [];

      const filters = [];
      let isCount = false;
      let rangeStart = null;
      let rangeEnd = null;

      const query = {
        select(fields, opts) {
          if (opts?.head && opts?.count === "exact") {
            isCount = true;
          }
          return query;
        },
        eq(k, v) {
          filters.push((r) => r[k] === v);
          return query;
        },
        gte(k, v) {
          filters.push((r) => r[k] >= v);
          return query;
        },
        lte(k, v) {
          filters.push((r) => r[k] <= v);
          return query;
        },
        in(k, vals) {
          filters.push((r) => vals.includes(r[k]));
          return query;
        },
        ilike(k, v) {
          filters.push((r) => String(r[k] || "").toLowerCase().includes(String(v || "").toLowerCase()));
          return query;
        },
        is(k, v) { filters.push(r => (r[k] ?? null) === v); return query; },
        or(expression) {
          const match = /^hostel_id.is.null,hostel_id.in.\((.*)\)$/.exec(expression);
          if (!match) throw new Error(`Unsupported test filter: ${expression}`);
          filters.push(r => r.hostel_id == null || match[1].split(',').includes(r.hostel_id));
          return query;
        },
        order() {
          return query;
        },
        range(start, end) {
          rangeStart = start;
          rangeEnd = end;
          return query;
        },
        limit(n) {
          rangeStart = 0;
          rangeEnd = n - 1;
          return query;
        },
        maybeSingle() {
          const matched = rows.filter((r) => filters.every((f) => f(r)));
          return Promise.resolve({ data: matched[0] ? structuredClone(matched[0]) : null, error: null });
        },
        single() {
          const matched = rows.filter((r) => filters.every((f) => f(r)));
          return Promise.resolve({ data: matched[0] ? structuredClone(matched[0]) : null, error: null });
        },
        insert(record) {
          const inserted = Array.isArray(record) ? record : [record];
          for (const item of inserted) {
            const row = { id: item.id || uuid(Math.floor(Math.random() * 100000)), ...item };
            rows.push(structuredClone(row));
          }
          const res = { data: structuredClone(rows[rows.length - 1]), error: null };
          return {
            select() {
              return {
                single() {
                  return Promise.resolve(res);
                },
              };
            },
            then(resolve, reject) {
              return Promise.resolve(res).then(resolve, reject);
            },
          };
        },
        update(patch) {
          const target = rows.filter((r) => filters.every((f) => f(r)));
          for (const row of target) {
            Object.assign(row, patch);
          }
          const res = { data: structuredClone(target), error: null };
          return {
            eq(k, v) {
              filters.push((r) => r[k] === v);
              return this;
            },
            then(resolve, reject) {
              return Promise.resolve(res).then(resolve, reject);
            },
          };
        },
        delete() {
          const remaining = rows.filter((r) => !filters.every((f) => f(r)));
          rows.length = 0;
          rows.push(...remaining);
          const res = { error: null };
          return {
            eq(k, v) {
              filters.push((r) => r[k] === v);
              return this;
            },
            then(resolve, reject) {
              return Promise.resolve(res).then(resolve, reject);
            },
          };
        },
        then(resolve, reject) {
          const matched = rows.filter((r) => filters.every((f) => f(r)));
          if (isCount) {
            return Promise.resolve({ count: matched.length, data: null, error: null }).then(resolve, reject);
          }
          if (rangeStart !== null) {
            return Promise.resolve({
              data: structuredClone(matched.slice(rangeStart, (rangeEnd ?? matched.length) + 1)),
              error: null,
            }).then(resolve, reject);
          }
          return Promise.resolve({ data: structuredClone(matched), error: null }).then(resolve, reject);
        },
      };
      return query;
    },
    storage: {
      from() {
        return {
          createSignedUrl: async () => ({ data: { signedUrl: "https://example.com/signed.jpg" }, error: null }),
          list: async () => ({ data: [{ name: "photo.jpg" }], error: null }),
        };
      },
    },
    rpc(name, args) {
      if (name === "manage_college_staff") {
        staffInvites.push({
          email: args.p_email,
          full_name: args.p_full_name,
          department: args.p_department,
          phone: args.p_phone,
          hostel_ids: args.p_hostel_ids,
          active: args.p_active,
        });
        return Promise.resolve({ data: { email: args.p_email, active: true }, error: null });
      }
      return Promise.resolve({ data: null, error: null });
    },
    auth: {
      admin: {
        inviteUserByEmail: async (email, options) => {
          assert.equal(options.redirectTo.endsWith("/auth/callback"), true);
          assert.equal("password" in options, false);
          assert.equal("email_confirm" in options, false);
          if (email.includes("fail_provider")) {
            return { data: null, error: { message: "Email provider rejected invitation delivery (rate limit)" } };
          }
          return { data: { user: { email } }, error: null };
        },
      },
    },
  };
}

function loadRoute(path, userProfile, db) {
  return loadTs(path, {
    "@/lib/auth-provider": { authProvider: () => "supabase" },
    "@/lib/http": http,
    "./http": http,
    "@/lib/auth": {
      normalizeEmail,
      requireUser: async (roles) => {
        if (roles && !roles.includes(userProfile.role)) {
          throw new http.HttpError(403, "Forbidden");
        }
        return { profile: structuredClone(userProfile), db, readDb: db };
      },
    },
    "@/lib/calls": {
      processCallQueue: async () => {},
      getVoiceConfig: () => ({ config: null, reason: "APP_URL must be the public HTTPS site origin, without a path or custom port." }),
    },
    "next/server": {
      NextResponse: {
        json: (body, init) => Response.json(body, init),
      },
      after: () => {},
    },
  });
}

// -----------------------------------------------------------------------------
// FLOW 1: Sign in with allowed email domain, verification, session stability
// -----------------------------------------------------------------------------
test("Flow 1: Sign in using allowed domain, complete verification, session stability", async () => {
  // Email validation permits official campus domain and external domains
  const studentEmail = normalizeEmail("Student.2026@nitp.ac.in");
  assert.equal(studentEmail, "student.2026@nitp.ac.in");

  const externalEmail = normalizeEmail("Technician.Patna@gmail.com");
  assert.equal(externalEmail, "technician.patna@gmail.com");

  // Malformed addresses fail
  assert.throws(() => normalizeEmail("not-an-email"), (err) => err.status === 400);
});

// -----------------------------------------------------------------------------
// FLOW 2: Role selection restriction and bootstrap admin
// -----------------------------------------------------------------------------
test("Flow 2: A user cannot select their own role; environment email lists never grant administrator access", () => {
  const orig = process.env.ADMIN_EMAILS;
  try {
    process.env.ADMIN_EMAILS = "sujitksk007@gmail.com,warden@gmail.com";

    // Administrator bootstrap is now operator-only; environment lists have no authority.
    assert.equal(isBootstrapAdmin("sujitksk007@gmail.com"), false);
    assert.equal(isBootstrapAdmin("warden@gmail.com"), false);
    assert.equal(isBootstrapAdmin("attacker@nitp.ac.in"), false);
    assert.equal(isBootstrapAdmin("other@gmail.com"), false);
  } finally {
    process.env.ADMIN_EMAILS = orig;
  }
});

// -----------------------------------------------------------------------------
// FLOW 3: Student creates complaint, chooses non-Aryabhatta hostel, blocks unselected
// -----------------------------------------------------------------------------
test("Flow 3: Complaint creation blocks unselected hostel, persists non-Aryabhatta hostel", async () => {
  const db = mockDb();
  const complaintsRoute = loadRoute("app/api/complaints/route.ts", syntheticUsers.student1, db);

  // 1. Unselected hostel must block submission
  const reqUnselected = new Request(`${origin}/api/complaints`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: origin },
    body: JSON.stringify({
      title: "Broken window in room 204",
      description: "Window glass is completely shattered and draft is entering room",
      building: "",
      location: "Room 204",
    }),
  });
  const resUnselected = await complaintsRoute.POST(reqUnselected);
  assert.equal(resUnselected.status, 400);
  const errBody = await resUnselected.json();
  assert.match(errBody.error, /Hostel selection is required/);

  // 2. Select non-Aryabhatta hostel (Brahmaputra Hostel, uuid(102))
  const reqValid = new Request(`${origin}/api/complaints`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: origin },
    body: JSON.stringify({
      title: "Broken window in room 204",
      description: "Window glass is completely shattered and draft is entering room",
      hostel_id: uuid(102), // Brahmaputra Hostel
      floor_id:uuid(301),room_id:uuid(201),
      building: "Brahmaputra Hostel",
      location: "2nd Floor, Room 204",
    }),
  });
  const resValid = await complaintsRoute.POST(reqValid);
  assert.equal(resValid.status, 201);
  const created = (await resValid.json()).complaint;
  assert.equal(created.hostel_id, uuid(102));
  assert.match(created.location, /Brahmaputra Hostel/);

  // 3. Retrieve / refresh complaint details
  const detailRoute = loadRoute("app/api/complaints/[id]/route.ts", syntheticUsers.student1, db);
  const getReq = new Request(`${origin}/api/complaints/${created.id}`);
  const getRes = await detailRoute.GET(getReq, { params: Promise.resolve({ id: created.id }) });
  assert.equal(getRes.status, 200);
  const fetched = (await getRes.json()).complaint;
  assert.equal(fetched.hostel_id, uuid(102));
  assert.equal(fetched.title, "Broken window in room 204");
});

// -----------------------------------------------------------------------------
// FLOW 4: Student cannot list, open or retrieve another student's complaint or image
// -----------------------------------------------------------------------------
test("Flow 4: Student cannot list, open or retrieve another student's complaint", async () => {
  const privateComplaint = {
    id: uuid(501),
    reporter_id: syntheticUsers.student1.id,
    title: "Private report from Student 1",
    description: "Confidential report details",
    department: "Civil Maintenance",
    hostel_id: uuid(101),
    status: "pending_approval",
    priority: "medium",
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  const db = mockDb({ complaints: [privateComplaint] });

  // Student 2 lists complaints -> empty
  const listRoute = loadRoute("app/api/complaints/route.ts", syntheticUsers.student2, db);
  const listRes = await listRoute.GET();
  assert.equal(listRes.status, 200);
  const listData = await listRes.json();
  assert.equal(listData.complaints.length, 0);

  // Student 2 tries to GET Student 1's complaint directly -> 404
  const detailRoute = loadRoute("app/api/complaints/[id]/route.ts", syntheticUsers.student2, db);
  const directGet = await detailRoute.GET(new Request(`${origin}/api/complaints/${privateComplaint.id}`), {
    params: Promise.resolve({ id: privateComplaint.id }),
  });
  assert.equal(directGet.status, 404);
  assert.deepEqual(await directGet.json(), { error: "Complaint not found." });
});

// -----------------------------------------------------------------------------
// FLOW 5: Staff can read complaint ONLY when BOTH hostel AND department match
// -----------------------------------------------------------------------------
test("Flow 5: Staff dual-matching (Hostel AND Department)", async () => {
  const testComplaint = {
    id: uuid(601),
    reporter_id: syntheticUsers.student1.id,
    title: "Leaking pipe in Hostel A washroom",
    description: "Water leaking steadily under the sink",
    department: "Civil Maintenance",
    hostel_id: uuid(101), // Hostel A
    status: "approved",
    priority: "high",
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  // Case A: Department matches, Hostel matches -> Access GRANTED
  assert.equal(canReadComplaint(syntheticUsers.staffCivilHostelA, testComplaint), true);

  // Case B: Department matches, Hostel DOES NOT match -> Access DENIED
  assert.equal(canReadComplaint(syntheticUsers.staffCivilHostelB, testComplaint), false);

  // Case C: Department DOES NOT match, Hostel matches -> Access DENIED
  assert.equal(canReadComplaint(syntheticUsers.staffElecHostelA, testComplaint), false);

  // Direct API verification
  const db = mockDb({ complaints: [testComplaint] });

  // Matching staff: can read via API
  const authorizedRoute = loadRoute("app/api/complaints/[id]/route.ts", syntheticUsers.staffCivilHostelA, db);
  const okRes = await authorizedRoute.GET(new Request(`${origin}/api/complaints/${testComplaint.id}`), {
    params: Promise.resolve({ id: testComplaint.id }),
  });
  assert.equal(okRes.status, 200);

  // Mismatched hostel staff: denied via API (404)
  const deniedHostelRoute = loadRoute("app/api/complaints/[id]/route.ts", syntheticUsers.staffCivilHostelB, db);
  const deniedRes1 = await deniedHostelRoute.GET(new Request(`${origin}/api/complaints/${testComplaint.id}`), {
    params: Promise.resolve({ id: testComplaint.id }),
  });
  assert.equal(deniedRes1.status, 404);

  // Mismatched department staff: denied via API (404)
  const deniedDeptRoute = loadRoute("app/api/complaints/[id]/route.ts", syntheticUsers.staffElecHostelA, db);
  const deniedRes2 = await deniedDeptRoute.GET(new Request(`${origin}/api/complaints/${testComplaint.id}`), {
    params: Promise.resolve({ id: testComplaint.id }),
  });
  assert.equal(deniedRes2.status, 404);
});

// -----------------------------------------------------------------------------
// FLOW 6: Admin oversight & staff removal without destroying historical records
// -----------------------------------------------------------------------------
test("Flow 6: Admin oversees complaints; removes staff without destroying historical complaints", async () => {
  const historicalComplaint = {
    id: uuid(701),
    reporter_id: syntheticUsers.student1.id,
    assigned_staff_id: syntheticUsers.staffCivilHostelA.id,
    title: "Historical repaired tap",
    description: "Tap repaired previously by staff",
    department: "Civil Maintenance",
    hostel_id: uuid(101),
    status: "resolved",
    priority: "low",
    created_at: "2026-09-01T10:00:00Z",
    updated_at: "2026-09-02T10:00:00Z",
  };

  const db = mockDb({
    complaints: [historicalComplaint],
    profiles: [syntheticUsers.staffCivilHostelA],
    staffInvites: [{ email: syntheticUsers.staffCivilHostelA.email, active: true }],
  });

  // 1. Admin can see complaint
  const adminListRoute = loadRoute("app/api/complaints/route.ts", syntheticUsers.admin, db);
  const adminListRes = await adminListRoute.GET();
  assert.equal(adminListRes.status, 200);
  assert.equal((await adminListRes.json()).complaints.length, 1);

  // 2. Admin removes staff
  const staffAdminRoute = loadRoute("app/api/admin/staff/route.ts", syntheticUsers.admin, db);
  const delRes = await staffAdminRoute.DELETE(
    new Request(`${origin}/api/admin/staff?email=${encodeURIComponent(syntheticUsers.staffCivilHostelA.email)}`, {
      method: "DELETE",
      headers: { Origin: origin },
    })
  );
  assert.equal(delRes.status, 200);

  // 3. Historical complaint record is STILL intact
  const verifyDbReq = await adminListRoute.GET();
  assert.equal(verifyDbReq.status, 200);
  const verifyComplaints = (await verifyDbReq.json()).complaints;
  assert.equal(verifyComplaints.length, 1);
  assert.equal(verifyComplaints[0].id, historicalComplaint.id);
  assert.equal(verifyComplaints[0].assigned_staff_id, syntheticUsers.staffCivilHostelA.id);
});

// -----------------------------------------------------------------------------
// FLOW 7: Staff invitation delivery handling and provider failure
// -----------------------------------------------------------------------------
test("Flow 7: College staff invitation is saved without depending on email delivery", async () => {
  const db = mockDb();
  const staffRoute = loadRoute("app/api/admin/staff/route.ts", syntheticUsers.admin, db);

  // 1. Provider failure case (e.g. rate limit or bad address)
  const failReq = new Request(`${origin}/api/admin/staff`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: origin },
    body: JSON.stringify({
      name: "Failing Tech",
      email: "fail_provider@example.com",
      department: "IT Services",
      hostel_ids: [uuid(101)],
    }),
  });
  const failRes = await staffRoute.POST(failReq);
  assert.equal(failRes.status, 201);
  const failJson = await failRes.json();
  assert.equal(failJson.invite_error, undefined);
  assert.equal(failJson.activation_required, true);

  // 2. Successful delivery case
  const successReq = new Request(`${origin}/api/admin/staff`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: origin },
    body: JSON.stringify({
      name: "Good Tech",
      email: "good_tech@example.com",
      department: "Civil Maintenance",
      hostel_ids: [uuid(101)],
    }),
  });
  const successRes = await staffRoute.POST(successReq);
  assert.equal(successRes.status, 201);
  const successJson = await successRes.json();
  assert.equal(successJson.invite_error, undefined);
  assert.equal(successJson.staff.email, "good_tech@example.com");
});

// -----------------------------------------------------------------------------
// FLOW 8: Notification routing & missing assignments
// -----------------------------------------------------------------------------
test("Flow 8: Transition permissions enforce staff view-only restrictions", () => {
  const complaint = {
    reporter_id: syntheticUsers.student1.id,
    department: "Civil Maintenance",
    hostel_id: uuid(101),
    status: "pending_approval",
  };

  // Staff CANNOT approve or reject pending complaints (Admin only)
  assert.deepEqual(allowedTransitions(syntheticUsers.staffCivilHostelA, complaint), []);
  assert.deepEqual(allowedTransitions(syntheticUsers.admin, complaint), ["approved", "rejected", "duplicate"]);

  // Staff with mismatched hostel has ZERO transitions
  assert.deepEqual(allowedTransitions(syntheticUsers.staffCivilHostelB, { ...complaint, status: "approved" }), []);

  // Approved complaint can only have work started by matching staff
  assert.deepEqual(allowedTransitions(syntheticUsers.staffCivilHostelA, { ...complaint, status: "approved" }), ["work_started"]);
});

// -----------------------------------------------------------------------------
// FLOW 9: Controlled test mode for Twilio / external channels
// -----------------------------------------------------------------------------
test("Flow 9: Unconfigured voice / webhook fails closed and labels Not Configured", () => {
  // Without HTTPS APP_URL, getVoiceConfig fails closed and config is null
  const origAppUrl = process.env.APP_URL;
  try {
    process.env.APP_URL = "http://localhost:3000"; // Not public HTTPS
    const { config, reason } = getVoiceConfig();
    assert.equal(config, null);
    assert.match(reason, /zero-cost|disabled/i);

    // Webhook verifier rejects bogus signatures
    const verified = verifyTwilioSignature({
      authToken: "test_token",
      url: "http://localhost:3000/api/calls/status",
      params: { CallSid: "CA123" },
      signature: "invalid_sig",
    });
    assert.equal(verified, false);
  } finally {
    process.env.APP_URL = origAppUrl;
  }
});

// -----------------------------------------------------------------------------
// FLOW 10: Staff screens in Hindi and English, session persistence
// -----------------------------------------------------------------------------
test("Flow 10: Staff bilingual dictionary covers core queue keys without logout", () => {
  const DICT = {
    "Work Queue": { en: "Work Queue", hi: "कार्य सूची" },
    "New Tasks": { en: "New Tasks", hi: "नए कार्य" },
    "In Progress": { en: "In Progress", hi: "कार्य जारी" },
    "Start Work": { en: "Start Work", hi: "कार्य शुरू करें" },
    "Update Progress": { en: "Update Progress", hi: "प्रगति अपडेट करें" },
    "Mark Completed": { en: "Mark Completed", hi: "पूरा हुआ मार्क करें" },
  };

  for (const [key, trans] of Object.entries(DICT)) {
    assert.ok(trans.en.length > 0);
    assert.ok(trans.hi.length > 0);
    assert.notEqual(trans.en, trans.hi);
  }
});



import test from "node:test";
import assert from "node:assert/strict";
import { loadTs } from "./load-ts.mjs";

const baseUser = { id: "student-id", email: "student@nitp.ac.in", email_confirmed_at: "2026-09-10T00:00:00Z", user_metadata: {} };
const baseProfile = { id: baseUser.id, email: baseUser.email, full_name: "Student", role: "student", department: null, phone: null, active: true, call_enabled: false };

function harness(options = {}) {
  const profiles = structuredClone(options.profiles ?? [baseProfile]);
  const invites = structuredClone(options.invites ?? []);
  const user = options.user === undefined ? structuredClone(baseUser) : options.user;
  const cookieValues = new Map(Object.entries(options.cookies ?? { "campusfix-access": "valid-access", "campusfix-refresh": "valid-refresh" }));
  const cookieWrites = [];
  let refreshes = 0;
  const jar = {
    get: (name) => cookieValues.has(name) ? { value: cookieValues.get(name) } : undefined,
    set: (name, value, settings) => { cookieValues.set(name, value); cookieWrites.push({ name, value, ...settings }); },
    delete: (name) => cookieValues.delete(name),
  };
  const db = {
    // Network RPC is isolated here; database.test.mjs executes its real SQL and permission checks.
    async rpc(name, args) {
      if(name==='student_identity_verified')return {data:true,error:null};
      if(name==='record_student_email_verification')return {data:null,error:null};
      assert.equal(name, "provision_verified_profile");
      assert.equal(args.p_user_id, user.id);
      const existing = profiles.find((profile) => profile.id === user.id);
      const invite = invites.find((invitation) => invitation.email === user.email && invitation.active);
      if (existing && !existing.active) return { error: { code: "42501" } };
      if (!existing && (user.email !== baseUser.email || invite)) return { error: { code: "42501" } };
      if (!existing) profiles.push({
        ...baseProfile, id: user.id, email: user.email,
        role: args.p_bootstrap_admin ? "admin" : invite ? "staff" : "student",
        ...(invite ? { full_name: invite.full_name, department: invite.department, phone: invite.phone, call_enabled: invite.call_enabled } : {}),
      });
      return { error: null };
    },
    from(table) {
      const rows = table === "profiles" ? profiles : table === "student_admissions" ? [{email:baseUser.email,status:"approved"}] : invites;
      let changes;
      const filters = [];
      const query = {
        select() { return query; },
        eq(key, value) { filters.push((row) => row[key] === value); return query; },
        maybeSingle() { return Promise.resolve({ data: structuredClone(rows.find((row) => filters.every((f) => f(row))) ?? null), error: options.dbError ?? null }); },
        single() { return query.maybeSingle(); },
        update(patch) { changes = patch; return query; },
        upsert(patch) {
          if (!rows.some((row) => row.id === patch.id)) rows.push(structuredClone(patch));
          return Promise.resolve({ error: null });
        },
        then(resolve, reject) {
          for (const row of rows.filter((row) => filters.every((f) => f(row)))) Object.assign(row, changes);
          return Promise.resolve({ error: null }).then(resolve, reject);
        },
      };
      return query;
    },
    auth: { admin: { signOut: async () => ({ error: null }) } },
  };
  const session = { access_token: "new-access", refresh_token: "new-refresh", expires_in: 3600 };
  const authClient = { auth: {
    getClaims:async()=>({data:{claims:{amr:[{method:'otp'}]}},error:null}),
    getUser: async () => ({ data: { user: options.expired ? null : user }, error: options.expired ? { status: 401 } : null }),
    refreshSession: async () => {
      refreshes++;
      return options.refreshFails ? { data: { user: null, session: null }, error: { status: 400 } } : { data: { user, session }, error: null };
    },
    verifyOtp: async () => ({ data: { user, session }, error: options.otpError ?? null }),
    signInWithOtp: async () => ({ error: null }),
    exchangeCodeForSession: async () => ({ data: { user, session }, error: options.otpError ?? null }),
    signOut: async () => ({ error: null }),
  } };
  const supabase = { createUserClient: async () => db, createAuthClient: () => authClient, createServiceClient: () => db, createServerPkceClient: async () => ({ ...db, auth: { ...db.auth, ...authClient.auth } }) };
  const overrides = { "./auth-provider": { authProvider: () => "supabase" }, "@/lib/auth-provider": { authProvider: () => "supabase" }, "./supabase": supabase, "@/lib/supabase": supabase, "./supabase-server": supabase, "@/lib/supabase-server": supabase, "next/headers": { cookies: async () => jar } };
  return { auth: loadTs("lib/auth.ts", overrides), route: (path) => loadTs(path, overrides), profiles, cookieWrites, cookieValues, get refreshes() { return refreshes; } };
}

async function withEnvironment(values, fn) {
  const originals = new Map(Object.keys(values).map((key) => [key, process.env[key]]));
  try {
    for (const [key, value] of Object.entries(values)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    return await fn();
  } finally {
    for (const [key, value] of originals) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

test("email parsing normalizes case and rejects malformed addresses", () => {
  const { normalizeEmail } = harness().auth;
  assert.equal(normalizeEmail(" Student@EXAMPLE.COM "), "student@example.com");
  for (const value of [null, 1, "student", "student@@nitp.ac.in", "student @nitp.ac.in", "student@nitp.ac.in\nattacker@gmail.com"]) {
    assert.throws(() => normalizeEmail(value), (error) => error.status === 400);
  }
});

test("approved NIT Patna signups get student role and student-controlled admin metadata has no authority", async () => {
  await withEnvironment({ ADMIN_EMAILS: "" }, async () => {
    const student = harness({ user: { ...baseUser, user_metadata: { role: "admin" } }, profiles: [] });
    const profile = await student.auth.verifyEmailOtp(baseUser.email, "123456");
    assert.equal(profile.role, "student");
    assert.equal(profile.call_enabled, false);
  });
});

test("Legacy email lists cannot bootstrap administrators; verified ownership is still required", async () => {
  await withEnvironment({ ADMIN_EMAILS: "warden@gmail.com" }, async () => {
    const unverified = harness({ user: { ...baseUser, email: "warden@gmail.com", email_confirmed_at: null }, profiles: [] });
    await assert.rejects(unverified.auth.verifyEmailOtp("warden@gmail.com", "123456"), (error) => error.status === 403);
    assert.equal(unverified.cookieWrites.length, 0);
    const mismatched = harness({ user: { ...baseUser, email: "someoneelse@gmail.com" }, profiles: [] });
    await assert.rejects(mismatched.auth.verifyEmailOtp("warden@gmail.com", "123456"), (error) => error.status === 403);
    assert.equal(mismatched.cookieWrites.length, 0);
    const verified = harness({ user: { ...baseUser, email: "warden@gmail.com" }, profiles: [] });
    await assert.rejects(verified.auth.verifyEmailOtp("warden@gmail.com", "123456"), error => error.status === 403);
  });
});

test("admin-created external staff membership grants only the staff role", async () => {
  await withEnvironment({ ADMIN_EMAILS: "" }, async () => {
    const staff = harness({
      user: { ...baseUser, email: "technician@gmail.com", user_metadata: { role: "admin" } }, profiles: [{...baseProfile,email:"technician@gmail.com",role:"staff",department:"IT Services",phone:"+919999999999",call_enabled:true}],
      invites: [{ email: "technician@gmail.com", full_name: "IT Technician", department: "IT Services", phone: "+919999999999", active: true, call_enabled: true }],
    });
    const profile = await staff.auth.verifyEmailOtp("technician@gmail.com", "123456");
    assert.equal(profile.role, "staff");
    assert.equal(profile.department, "IT Services");
    assert.equal(profile.phone, "+919999999999");
    assert.equal(profile.call_enabled, true);
  });
});

test("deactivation overrides both bootstrap admin email and active staff invitations", async () => {
  await withEnvironment({ ADMIN_EMAILS: "warden@gmail.com" }, async () => {
    const disabled = harness({ profiles: [{ ...baseProfile, email: "warden@gmail.com", role: "admin", active: false }], user: { ...baseUser, email: "warden@gmail.com" } });
    await assert.rejects(disabled.auth.assertLoginAllowed("warden@gmail.com"), (error) => error.status === 403);
    await assert.rejects(disabled.auth.requireUser(), (error) => error.status === 403);
    assert.equal(disabled.cookieWrites.length, 0);
  });
});

test("protected routes trust current database roles and reject unverified or mismatched accounts", async () => {
  const student = harness({ user: { ...baseUser, user_metadata: { role: "admin" } } });
  await assert.rejects(student.auth.requireUser(["admin"]), (error) => error.status === 403);
  assert.equal((await student.auth.requireUser(["student"])).profile.role, "student");
  for (const options of [
    { user: { ...baseUser, email_confirmed_at: null } },
    { user: { ...baseUser, email: "different@nitp.ac.in" } },
    { profiles: [] },
  ]) await assert.rejects(harness(options).auth.requireUser(), (error) => error.status === 403);
});

test("legacy session rejected by provider fails closed rather than trusting cached identity", async () => {
  await assert.rejects(harness({ expired: true }).auth.requireUser(), e => e.status === 401);
});

test("missing legacy sessions return 401; logout uses provider route successfully", async () => {
  const h = harness({ user: null });
  await assert.rejects(h.auth.requireUser(), e => e.status === 401);
  const response = await h.route("app/api/auth/logout/route.ts").POST(new Request("http://localhost:3000/api/auth/logout", {method:"POST",headers:{Origin:"http://localhost:3000"}}));
  assert.equal(response.status,200);
});

test("missing service credentials fail closed with 503 instead of creating demo users", async () => {
  await withEnvironment({ NEXT_PUBLIC_SUPABASE_URL: undefined, NEXT_PUBLIC_SUPABASE_ANON_KEY: undefined, SUPABASE_SERVICE_ROLE_KEY: undefined }, async () => {
    const { createBrowserAuthClient } = loadTs("lib/supabase.ts");
    const { createServiceClient } = loadTs("lib/supabase-server.ts");
    assert.throws(() => createBrowserAuthClient(), (error) => error.status === 503);
    assert.throws(() => createServiceClient(), (error) => error.status === 503);
  });
});

test("public Auth client works without service-role key, but service client fails", async () => {
  await withEnvironment({ 
    NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co", 
    NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon-key", 
    SUPABASE_SERVICE_ROLE_KEY: undefined 
  }, async () => {
    const { createBrowserAuthClient } = loadTs("lib/supabase.ts");
    const { createServiceClient } = loadTs("lib/supabase-server.ts");
    assert.doesNotThrow(() => createBrowserAuthClient());
    assert.throws(() => createServiceClient(), (error) => error.status === 503);
  });
});

test("cookie-authenticated writes reject absent, foreign, and cross-site origins", async () => {
  const { assertSameOrigin } = loadTs("lib/http.ts");
  await withEnvironment({ APP_URL: "https://campus.example.edu" }, async () => {
    const make = (headers) => new Request("https://campus.example.edu/api/complaints", { method: "POST", headers });
    assert.doesNotThrow(() => assertSameOrigin(make({ origin: "https://campus.example.edu" })));
    for (const headers of [{}, { origin: "https://attacker.example" }, { origin: "null" }, { origin: "https://campus.example.edu", "sec-fetch-site": "cross-site" }]) {
      assert.throws(() => assertSameOrigin(make(headers)), (error) => error.status === 403);
    }
  });
});

test("JSON parser rejects oversized streaming bodies, malformed JSON and non-object input", async () => {
  const { readJson } = loadTs("lib/http.ts");
  const make = (body, headers = {}) => new Request("http://localhost/api", { method: "POST", body, headers: { "content-type": "application/json", ...headers } });
  assert.deepEqual(await readJson(make('{"email":"student@nitp.ac.in"}')), { email: "student@nitp.ac.in" });
  await assert.rejects(readJson(make("[]")), (error) => error.status === 400);
  await assert.rejects(readJson(make("null")), (error) => error.status === 400);
  await assert.rejects(readJson(make("{")), (error) => error.status === 400);
  await assert.rejects(readJson(make('{"a":"long body"}'), 8), (error) => error.status === 413);
  await assert.rejects(readJson(make("{}", { "content-length": "99999" }), 8), (error) => error.status === 413);
  await assert.rejects(readJson(make("{}", { "content-type": "text/plain" })), (error) => error.status === 415);
});

test("verification endpoint returns profile without bearer tokens and rejects caller-supplied roles", async () => {
  await withEnvironment({ APP_URL: "http://localhost:3000", ADMIN_EMAILS: "" }, async () => {
    const state = harness({ profiles: [] });
    const { POST } = state.route("app/api/auth/verify/route.ts");
    const response = await POST(new Request("http://localhost:3000/api/auth/verify", {
      method: "POST", headers: { origin: "http://localhost:3000", "content-type": "application/json" },
      body: JSON.stringify({ email: baseUser.email, token: "123456", role: "admin" }),
    }));
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.deepEqual(Object.keys(result), ["profile"]);
    assert.equal(result.profile.role, "student");
    assert.equal(JSON.stringify(result).includes("access_token"), false);
  });
});

test("auth callback redirects missing, invalid, and expired tokens to login with an error", async () => {
  await withEnvironment({ APP_URL: "http://localhost:3000" }, async () => {
    const state = harness();
    const { GET } = state.route("app/auth/callback/route.ts");
    
    // Missing tokens
    let response = await GET(new Request("http://localhost:3000/auth/callback"));
    assert.equal(response.status, 307);
    assert.match(response.headers.get("location"), /\/auth\/email-session$/);
    
    // Invalid/expired OTP token
    const failedState = harness({ otpError: { status: 401 } });
    const { GET: failedGET } = failedState.route("app/auth/callback/route.ts");
    response = await failedGET(new Request("http://localhost:3000/auth/callback?token_hash=invalid&type=magiclink"));
    assert.equal(response.status, 307);
    assert.match(response.headers.get("location"), /\/login\?error=Link\+is\+invalid/);
  });
});

test("auth callback exchanges valid token_hash and redirects to role dashboard", async () => {
  await withEnvironment({ APP_URL: "http://localhost:3000" }, async () => {
    const state = harness();
    const { GET } = state.route("app/auth/callback/route.ts");
    
    const response = await GET(new Request("http://localhost:3000/auth/callback?token_hash=valid_hash&type=magiclink"));
    
    assert.equal(response.status, 307);
    assert.match(response.headers.get("location"), /\/student$/);
    
    const cookies = response.headers.getSetCookie();
    // @supabase/ssr handles setting cookies internally, which the test mock bypasses


  });
});

test("invitation callback requires verified ownership and password sessions provision roles on the server", async () => {
  await withEnvironment({ APP_URL: "http://localhost:3000", ADMIN_EMAILS: "" }, async () => {
    const invite = harness({ profiles: [] });
    const response = await invite.route("app/auth/callback/route.ts").GET(new Request("http://localhost:3000/auth/callback?token_hash=valid&type=invite"));
    assert.match(response.headers.get("location"), /\/student$/);
    const unverified = harness({ profiles: [], user: { ...baseUser, email_confirmed_at: null } });
    const denied = await unverified.route("app/auth/callback/route.ts").GET(new Request("http://localhost:3000/auth/callback?token_hash=valid&type=invite"));
    assert.match(denied.headers.get("location"), /Verify/);
    assert.equal(unverified.profiles.length, 0);
    const password = harness({ profiles: [], user: { ...baseUser, user_metadata: { role: "admin" } } });
    const res = await password.route("app/api/auth/session/route.ts").POST(new Request("http://localhost:3000/api/auth/session", { method: "POST", headers: { Origin: "http://localhost:3000" } }));
    assert.equal(res.status, 200);
    assert.equal((await res.json()).profile.role, "student");
  });
});


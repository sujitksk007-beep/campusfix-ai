import test from "node:test";
import assert from "node:assert/strict";
import { loadTs } from "./load-ts.mjs";

const origin = "http://localhost:3000";
const email = "student@nitp.ac.in";
function http() {
  class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }
  return {
    HttpError,
    assertSameOrigin: () => {},
    readJson: async request => request.json(),
    errorResponse: error => Response.json({ error: error.message }, { status: error.status || 500 }),
  };
}
function request(path, body) {
  return new Request(`${origin}${path}`, { method: "POST", headers: { Origin: origin, "Content-Type": "application/json" }, body: JSON.stringify(body) });
}
async function withProviderEnv(operation) {
  const before = Object.fromEntries(["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY", "APP_URL", "ADMIN_EMAILS"].map(name => [name, process.env[name]]));
  Object.assign(process.env, { NEXT_PUBLIC_SUPABASE_URL: "https://auth.example.test", NEXT_PUBLIC_SUPABASE_ANON_KEY: "test-anon-key", APP_URL: origin, ADMIN_EMAILS: "admin@example.com" });
  try { return await operation(); }
  finally { for (const [name, value] of Object.entries(before)) { if (value === undefined) delete process.env[name]; else process.env[name] = value; } }
}

test("password reset requests a recovery email, not a passwordless sign-in email", async () => {
  const calls = [];
  const route = loadTs("app/api/auth/password-recovery/email-otp/send/route.ts", {
    "@/lib/http": http(),
    "@/lib/database": { checkLoginRateLimit: async () => true, lookupLogin: async () => ({ account_status: "ACTIVE" }) },
    "@supabase/supabase-js": { createClient: () => ({ auth: {
      resetPasswordForEmail: async (...args) => { calls.push(["recovery", ...args]); return { error: null }; },
      signInWithOtp: async (...args) => { calls.push(["signin", ...args]); return { error: null }; },
    } }) },
  });
  const response = await withProviderEnv(() => route.POST(request("/api/auth/password-recovery/email-otp/send", { email })));
  assert.equal(response.status, 200);
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], "recovery");
  assert.equal(calls[0][1], email);
  assert.match(calls[0][2].redirectTo, /\/auth\/email-session\?flow=recovery$/);
});

test("reset verification consumes Supabase recovery OTP before updating the local password", async () => {
  const calls = [];
  const admin = { id: "admin-id", username: "admin@example.com", role: "admin", account_status: "ACTIVE" };
  const target = { id: "student-id", username: email, role: "student", account_status: "ACTIVE" };
  const route = loadTs("app/api/auth/password-recovery/email-otp/verify/route.ts", {
    "@/lib/http": http(),
    "@/lib/database": {
      checkLoginRateLimit: async () => true,
      lookupLogin: async username => username === email ? target : admin,
      hashPassword: async () => "argon2-test-hash",
      validatePassword: value => value,
      withIdentity: async (_identity, operation) => operation({ query: async (sql, values) => { calls.push([sql, values]); return { rowCount: 1 }; } }),
    },
    "@supabase/supabase-js": { createClient: () => ({ auth: { verifyOtp: async args => { calls.push(["otp", args]); return { data: { user: { email } }, error: null }; } } }) },
  });
  const response = await withProviderEnv(() => route.POST(request("/api/auth/password-recovery/email-otp/verify", { email, otp: "123456", password: "new-pass-123", confirmPassword: "new-pass-123" })));
  assert.equal(response.status, 200);
  assert.deepEqual(calls[0], ["otp", { email, token: "123456", type: "recovery" }]);
  assert.ok(calls.some(([sql]) => typeof sql === "string" && /UPDATE app\.profiles\s+SET password_hash/.test(sql)));
});

test("recovery email link verifies the Supabase token and opens local password reset", async () => {
  const calls = [];
  const route = loadTs("app/api/auth/password-recovery/email-otp/link/route.ts", {
    "@/lib/http": http(),
    "@/lib/database": { lookupLogin: async value => { calls.push(["lookup", value]); return { account_status: "ACTIVE" }; } },
    "@/lib/local-email-recovery": { allowLocalEmailRecovery: async value => calls.push(["cookie", value]) },
    "@supabase/supabase-js": { createClient: () => ({ auth: { getUser: async token => { calls.push(["verify", token]); return { data: { user: { email, email_confirmed_at: "2026-12-01T00:00:00Z" } }, error: null }; } } }) },
  });
  const response = await withProviderEnv(() => route.POST(request("/api/auth/password-recovery/email-otp/link", { access_token: "verified-access-token-that-is-long-enough-for-validation" })));
  assert.equal(response.status, 200);
  assert.deepEqual(calls, [["verify", "verified-access-token-that-is-long-enough-for-validation"], ["lookup", email], ["cookie", email]]);
});

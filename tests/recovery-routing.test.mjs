import test from "node:test";
import assert from "node:assert/strict";
import { loadTs } from "./load-ts.mjs";

test("retired email callback rejects OTP, invitation, code and recovery links", async () => {
  const { GET } = loadTs("app/auth/callback/route.ts");
  for (const query of ["?token_hash=forged&type=invite", "?code=forged&flow=recovery", "?token_hash=forged&type=recovery"]) {
    const response = await GET(new Request(`http://localhost:3000/auth/callback${query}`));
    assert.equal(response.status, 307);
    assert.equal(new URL(response.headers.get("location")).pathname, "/login");
  }
});

test("retired email fragment exchange cannot create a recovery session", async () => {
  const { POST } = loadTs("app/api/auth/email-session/route.ts");
  const response = await POST(new Request("http://localhost:3000/api/auth/email-session", {
    method: "POST", headers: { origin: "http://localhost:3000", "content-type": "application/json" },
    body: JSON.stringify({ access_token: "forged", refresh_token: "forged", flow: "recovery" }),
  }));
  assert.equal(response.status, 410);
  assert.equal((await response.json()).redirect, undefined);
});

test("email recovery endpoint is retired without attempting external delivery", async () => {
  const { POST } = loadTs("app/api/auth/recover/route.ts");
  const response = await POST(new Request("http://localhost:3000/api/auth/recover", {
    method: "POST", headers: { origin: "http://localhost:3000", "content-type": "application/json" }, body: JSON.stringify({ email: "student@example.invalid" }),
  }));
  assert.equal(response.status, 410);
  assert.equal((await response.json()).error.includes("email"), false);
});

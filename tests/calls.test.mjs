// Archived adapter behavior under explicit test-only override. Production policy is separately tested.
import assert from "node:assert/strict";
import test from "node:test";
import { createHmac } from "node:crypto";
import { loadTs } from "./load-ts.mjs";

const { buildVoiceTwiml, getVoiceConfig, sendVoiceCall, processCallQueue, verifyTwilioSignature, canAdvanceCall } = loadTs("lib/calls.ts", { "./zero-cost": { paidDeliveryDisabled: () => false } });
const env = { TWILIO_ACCOUNT_SID: `AC${"a".repeat(32)}`, TWILIO_AUTH_TOKEN: "test-token-only", TWILIO_FROM_NUMBER: "+15005550006", APP_URL: "https://campus.example.edu" };
const config = getVoiceConfig(env).config;
const sid = `CA${"b".repeat(32)}`;
const job = { id: "12345678-1234-4123-8123-123456789012", complaint_id: "complaint", recipient_id: "recipient", phone: "+15005550009", status: "dispatching", attempts: 1, issue_title: "Insects reported in food", location: "Hostel A, mess", priority: "critical", provider_sid: null, callback_sequence: -1 };

function mockDb(rows) {
  let claims = 0;
  return {
    get claims() { return claims; },
    rpc: async (name) => {
      assert.equal(name, "claim_call_jobs");
      claims++;
      const selected = rows.filter((row) => ["queued", "blocked"].includes(row.status) && row.attempts < 3);
      for (const row of selected) { row.status = "dispatching"; row.attempts++; }
      return { data: structuredClone(selected), error: null };
    },
    from(table) {
      assert.equal(table, "call_jobs");
      return { update(patch) {
        const filters = [];
        const query = {
          eq(key, value) { filters.push((row) => row[key] === value); return query; },
          is(key, value) { filters.push((row) => row[key] === value); return query; },
          then(resolve, reject) {
            for (const row of rows.filter((row) => filters.every((matches) => matches(row)))) Object.assign(row, patch);
            return Promise.resolve({ error: null }).then(resolve, reject);
          },
        };
        return query;
      } };
    },
  };
}

test("voice configuration requires public HTTPS and valid provider identifiers", () => {
  assert.equal(getVoiceConfig({}).config, null);
  for (const url of ["http://campus.example.edu", "https://localhost", "https://127.0.0.1", "https://campus.example.edu/path", "https://campus.example.edu:444", "https://user:pass@campus.example.edu"]) assert.equal(getVoiceConfig({ ...env, APP_URL: url }).config, null);
  assert.equal(config.appUrl, "https://campus.example.edu");
});

test("call speech escapes untrusted report content and includes issue, location and requested action", () => {
  const xml = buildVoiceTwiml({ ...job, issue_title: "<Dial>+123</Dial> & \"unsafe\"" });
  assert.ok(xml.includes("&lt;Dial&gt;"));
  assert.ok(!xml.includes("<Dial>"));
  assert.ok(xml.includes("critical priority"));
  assert.ok(xml.includes(job.location));
  assert.ok(xml.includes("update the complaint status"));
  assert.ok(xml.includes('language="en-IN"'));
});

test("provider request supplies escaped inline speech and all call progress callbacks", async () => {
  let requests = 0;
  const result = await sendVoiceCall(job, config, async (url, init) => {
    requests++;
    assert.equal(url, `https://api.twilio.com/2010-04-01/Accounts/${env.TWILIO_ACCOUNT_SID}/Calls.json`);
    const body = new URLSearchParams(init.body);
    assert.equal(body.get("To"), job.phone);
    assert.equal(body.get("From"), env.TWILIO_FROM_NUMBER);
    assert.deepEqual(body.getAll("StatusCallbackEvent"), ["initiated", "ringing", "answered", "completed"]);
    assert.equal(body.get("StatusCallback"), `https://campus.example.edu/api/calls/status?job=${job.id}`);
    assert.equal(init.redirect, "error");
    return Response.json({ sid, status: "queued" }, { status: 201 });
  });
  assert.equal(requests, 1);
  assert.deepEqual(result, { status: "initiated", sid });
});

test("ambiguous provider failures never authorize an automatic second call", async () => {
  for (const fetcher of [async () => { throw new TypeError("network error"); }, async () => new Response("", { status: 503 }), async () => Response.json({}, { status: 201 })]) {
    const result = await sendVoiceCall(job, config, fetcher);
    assert.equal(result.status, "uncertain");
    assert.ok(!result.retry);
  }
});

test("only explicit rate-limit rejection is retried, credentials and invalid destination are blocked", async () => {
  assert.equal((await sendVoiceCall(job, config, async () => new Response("", { status: 429 }))).retry, true);
  assert.equal((await sendVoiceCall(job, config, async () => new Response("", { status: 401 }))).status, "blocked");
  assert.equal((await sendVoiceCall({ ...job, phone: "1234" }, config, async () => { throw new Error("must not send"); })).status, "blocked");
});

test("queue retains blocked work without credentials and dispatches it when configured", async () => {
  const rows = [{ ...job, status: "queued", attempts: 0 }];
  const db = mockDb(rows);
  const blocked = await processCallQueue(db, 10, { env: {} });
  assert.equal(blocked.configured, false);
  assert.equal(rows[0].status, "blocked");
  assert.equal(rows[0].attempts, 0);
  assert.equal(db.claims, 0);
  const sent = await processCallQueue(db, 10, { env, fetcher: async () => Response.json({ sid, status: "queued" }, { status: 201 }) });
  assert.equal(sent.submitted, 1);
  assert.equal(rows[0].provider_sid, sid);
  assert.equal(rows[0].status, "initiated");
});

test("unknown transport result remains uncertain on the next dispatch", async () => {
  const rows = [{ ...job, status: "queued", attempts: 0 }];
  const db = mockDb(rows);
  let requests = 0;
  const options = { env, fetcher: async () => { requests++; throw new Error("socket closed"); } };
  await processCallQueue(db, 10, options);
  await processCallQueue(db, 10, options);
  assert.equal(requests, 1);
  assert.equal(rows[0].status, "uncertain");
});

test("rate-limit retries stop after three attempts and apply backoff", async () => {
  const rows = [{ ...job, status: "queued", attempts: 2 }];
  const now = new Date("2026-09-10T10:00:00Z");
  const db = mockDb(rows);
  await processCallQueue(db, 10, { env, now, fetcher: async () => new Response("", { status: 429 }) });
  assert.equal(rows[0].attempts, 3);
  assert.equal(rows[0].status, "failed");
  assert.ok(new Date(rows[0].available_at) > now);
});

test("webhook that beats provider response cannot be overwritten by dispatch", async () => {
  const rows = [{ ...job, status: "queued", attempts: 0 }];
  const db = mockDb(rows);
  await processCallQueue(db, 10, { env, fetcher: async () => {
    Object.assign(rows[0], { status: "completed", provider_sid: sid, callback_sequence: 3 });
    return Response.json({ sid, status: "queued" }, { status: 201 });
  } });
  assert.equal(rows[0].status, "completed");
  assert.equal(rows[0].callback_sequence, 3);
});

test("signature verifier matches Twilio's published reference vector", () => {
  const url = "https://example.com/myapp.php?foo=1&bar=2";
  const params = new URLSearchParams({ CallSid: "CA1234567890ABCDE", Caller: "+14158675310", Digits: "1234", From: "+14158675310", To: "+18005551212" });
  assert.equal(verifyTwilioSignature("12345", "L/OH5YylLD5NRKLltdqwSvS0BnU=", url, params), true);
  assert.equal(verifyTwilioSignature("12345", "L/OH5YylLD5NRKLltdqwSvS0BnU=", `${url}&extra=1`, params), false);
  params.set("To", "+18005550000");
  assert.equal(verifyTwilioSignature("12345", "L/OH5YylLD5NRKLltdqwSvS0BnU=", url, params), false);
});

test("signature includes newly added provider fields and exact whitespace", () => {
  const url = "https://campus.example.edu/api/calls/status?job=1";
  const params = new URLSearchParams({ A: " leading space ", ExtraField: "extra" });
  const signature = createHmac("sha1", "token").update(`${url}A leading space ExtraFieldextra`).digest("base64");
  assert.equal(verifyTwilioSignature("token", signature, url, params), true);
  params.set("A", "leading space");
  assert.equal(verifyTwilioSignature("token", signature, url, params), false);
});

test("call progression rejects stale, duplicate, regressive and terminal changes", () => {
  assert.equal(canAdvanceCall("dispatching", "initiated", -1, 0), true);
  assert.equal(canAdvanceCall("uncertain", "completed", -1, 3), true);
  assert.equal(canAdvanceCall("ringing", "in-progress", 1, 2), true);
  assert.equal(canAdvanceCall("ringing", "initiated", 1, 2), false);
  assert.equal(canAdvanceCall("in-progress", "ringing", 2, 1), false);
  assert.equal(canAdvanceCall("completed", "ringing", 3, 4), false);
  assert.equal(canAdvanceCall("initiated", "initiated", 0, 0), false);
  assert.equal(canAdvanceCall("ringing", "verified", 1, 2), false);
});

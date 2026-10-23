import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { loadTs } from "./load-ts.mjs";

const require = createRequire(import.meta.url);
const { NextRequest } = require("next/server");

async function withEnv(values, fn) {
  const saved = Object.fromEntries(Object.keys(values).map(key => [key, process.env[key]]));
  try {
    for (const [key, value] of Object.entries(values)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    return await fn();
  } finally {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

test("signed-out callback reaches its handler; protected redirects retain refreshed cookies without leaking tokens", async () => {
  await withEnv({ NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co", NEXT_PUBLIC_SUPABASE_ANON_KEY: "test-key" }, async () => {
    const { proxy } = loadTs("proxy.ts", {
      "./lib/auth-provider": { authProvider: () => "supabase" },
      "@supabase/ssr": {
        createServerClient: (_url, _key, options) => ({ auth: {
          getClaims: async () => {
            options.cookies.setAll([{ name: "test-session", value: "", options: { maxAge: 0, path: "/" } }]);
            return { data: { claims: null } };
          },
        } }),
      },
    });
    for (const query of ["code=test-code", "token_hash=test-hash&type=invite"]) {
      const response = await proxy(new NextRequest(`http://localhost:3000/auth/callback?${query}`));
      assert.equal(response.status, 200);
      assert.equal(response.headers.get("location"), null);
    }
    const redirect = await proxy(new NextRequest("http://localhost:3000/student?code=private-token"));
    assert.equal(redirect.status, 307);
    assert.equal(redirect.headers.get("location"), "http://localhost:3000/login");
    assert.match(redirect.headers.get("set-cookie"), /test-session=/);
  });
});

const credentials = { TWILIO_ACCOUNT_SID: "AC00000000000000000000000000000000", TWILIO_AUTH_TOKEN: "test-token", TWILIO_WHATSAPP_NUMBER: "+919999999999" };
function messageDb() {
  const writes = [];
  return {
    writes,
    rpc: async () => ({ data: [{ id: "notification", user_id: "staff", title: "Issue", body: "Repair needed", message_attempts: 1 }], error: null }),
    from(table) {
      const query = {
        select: () => query, eq: () => query,
        single: async () => ({ data: { phone: "+919999999998" }, error: null }),
        update: patch => { writes.push({ table, patch }); return query; },
        then: resolve => Promise.resolve({ error: null }).then(resolve),
      };
      return query;
    },
  };
}

test("incomplete WhatsApp configuration leaves messages queued and makes no provider request", async () => {
  for (const missing of Object.keys(credentials)) {
    await withEnv({ ...credentials, [missing]: undefined }, async () => {
      const { processMessageQueue } = loadTs("lib/whatsapp.ts", { twilio: () => { throw new Error("Must not send"); } });
      const result = await processMessageQueue({ rpc: () => { throw new Error("Must not claim"); } });
      assert.equal(result.configured, false);
      assert.equal(result.processed, 0);
    });
  }
});

test("WhatsApp marks accepted messages only; ambiguous errors are not automatically retried", async () => {
  await withEnv(credentials, async () => {
    for (const [outcome, status] of [
      [{ sid: "SMtest" }, "sent"],
      [{}, "failed"],
      [new Error("network disconnected"), "failed"],
      [Object.assign(new Error("rate limited"), { status: 429 }), "queued"],
    ]) {
      const { processMessageQueue } = loadTs("lib/whatsapp.ts", {
        "./zero-cost": { paidDeliveryDisabled: () => false },
        twilio: () => ({ messages: { create: async () => {
          if (outcome instanceof Error) throw outcome;
          return outcome;
        } } }),
      });
      const db = messageDb();
      await processMessageQueue(db);
      assert.equal(db.writes.at(-1).patch.message_status, status);
    }
  });
});

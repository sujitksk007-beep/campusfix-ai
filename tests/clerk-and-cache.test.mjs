import test from "node:test";
import assert from "node:assert/strict";
import { loadTs } from "./load-ts.mjs";

function clerkHarness(options = {}) {
  const calls = [];
  const profile = options.profile ?? { id: "internal-uuid", role: "student", active: true };
  let provisioned = false;
  const db = {
    from: table => { calls.push(table); const q = { select: () => q, eq: (k,v) => { calls.push([k,v]); return q; }, maybeSingle: async () => ({ data: options.missing && !provisioned ? null : profile, error: options.dbError }) }; return q; },
    rpc: async (name, args) => { calls.push({ name, args }); provisioned = true; return { error: options.rpcError }; },
  };
  const authModule = loadTs("lib/clerk-auth.ts", {
    "@clerk/nextjs/server": {
      auth: async () => ({ userId: options.signedOut ? null : "user_verified", sessionClaims: { iss: "https://issuer.test" } }),
      currentUser: async () => { calls.push("currentUser"); return { id: options.wrongUser ? "user_other" : "user_verified", primaryEmailAddressId: "email1", firstName: "Student", publicMetadata: { role: "admin" }, emailAddresses: [{ id: "email1", emailAddress: "student@example.com", verification: { status: options.unverified ? "unverified" : "verified" } }] }; },
    },
    "./supabase-server": { createServiceClient: () => db },
  });
  return { ...authModule, calls };
}
test("Clerk API reads use verified subject and issuer without fetching provider user repeatedly", async () => {
  const h = clerkHarness();
  assert.equal((await h.clerkContext()).profile.id, "internal-uuid");
  assert.ok(h.calls.some(c => Array.isArray(c) && c[0] === "clerk_user_id" && c[1] === "user_verified"));
  assert.ok(h.calls.some(c => Array.isArray(c) && c[0] === "clerk_issuer" && c[1] === "https://issuer.test"));
  assert.ok(!h.calls.includes("currentUser"));
});
test("Clerk synchronization requires verified primary email and matching account", async () => {
  for (const opts of [{ unverified:true }, { wrongUser:true }, { signedOut:true }]) {
    const h = clerkHarness({ ...opts, missing: true });
    await assert.rejects(h.syncClerkProfile(), e => [401,403].includes(e.status));
    assert.ok(!h.calls.some(c => c?.name === "provision_clerk_profile"));
  }
  const h = clerkHarness({ missing: true }); await h.syncClerkProfile();
  const provision = h.calls.find(c => c?.name === "provision_clerk_profile");
  assert.equal(provision.args.p_bootstrap_admin, false);
  assert.equal(provision.args.p_subject, "user_verified");
});
test("Clerk deactivated accounts and unavailable database fail closed", async () => {
  await assert.rejects(clerkHarness({profile:{active:false}}).clerkContext(), e => e.status === 403);
  await assert.rejects(clerkHarness({dbError:{code:"42703"}}).clerkContext(), e => e.status === 503);
  await assert.rejects(clerkHarness({missing:true,rpcError:{code:"23505"}}).syncClerkProfile(), e => e.status === 409);
});
test("logout revokes actual Clerk session and never reports provider failure as success", async () => {
  for (const failed of [false,true]) {
    const revoked = [];
    const { POST } = loadTs("app/api/auth/logout/route.ts", {
      "@/lib/auth-provider": { authProvider: () => "clerk" },
      "@clerk/nextjs/server": { auth: async () => ({sessionId:"session_test"}), clerkClient: async () => ({sessions:{revokeSession: async id => {revoked.push(id); if(failed) throw new Error("provider failed");}}}) },
    });
    const response = await POST(new Request("http://localhost:3000/api/auth/logout", {method:"POST",headers:{Origin:"http://localhost:3000"}}));
    assert.equal(response.status, failed ? 503 : 200); assert.deepEqual(revoked,["session_test"]);
  }
});
test("private request cache deduplicates reads and discards results from signed-out sessions", async () => {
  const { createRequestCache } = loadTs("lib/client-cache.ts");
  const cache = createRequestCache();
  let finish; let requests=0;
  const loader = () => { requests++; return new Promise(resolve => {finish=resolve;}); };
  const a=cache.fetch("/private",loader); const b=cache.fetch("/private",loader);
  assert.equal(requests,1); cache.clear(); finish({private:"old-session"}); await Promise.all([a,b]);
  assert.equal(cache.get("/private").data,null);
  await cache.fetch("/private", async () => ({private:"new-session"}));
  assert.deepEqual(cache.get("/private").data,{private:"new-session"});
  assert.equal(createRequestCache().get("/private").data,null);
  await cache.fetch("/private",async () => {throw Object.assign(new Error("Signed out"),{status:401});},true);
  assert.equal(cache.get("/private").data,null);
});
test("pagination rejects injected cursors, oversized pages and changed filters", () => {
  const { parseComplaintQuery } = loadTs("lib/complaint-list.ts");
  for (const query of ["limit=0","limit=1000","status=arbitrary","cursor=bad!","cursor=e30"]) assert.throws(() => parseComplaintQuery(`http://localhost/?${query}`),e => e.status===400);
  assert.equal(parseComplaintQuery("http://localhost/").limit,20);
});


test("existing profile synchronization preserves identity and role without provider or provisioning calls", async () => {
  for (const role of ["student", "staff", "admin"]) {
    const h = clerkHarness({profile:{id:"stable-id",active:true,role}});
    const profiles = await Promise.all(Array.from({length:8},()=>h.syncClerkProfile()));
    assert.ok(profiles.every(p=>p.id==="stable-id" && p.role===role));
    assert.ok(!h.calls.includes("currentUser"));
    assert.ok(!h.calls.some(c=>c?.name==="provision_clerk_profile"));
  }
});
test("account sync distinguishes missing migrations, collisions and transient database failures", async () => {
  for (const [code,retryable] of [["PGRST202",false],["42703",false],["42501",false],["23505",false],["",true],["57014",true]]) {
    await assert.rejects(clerkHarness({missing:true,rpcError:{code}}).syncClerkProfile(), e=>e.retryable===retryable && e.stage==="profile_provision" && e.databaseCode===(code||undefined));
  }
  await assert.rejects(clerkHarness({profile:{active:false}}).syncClerkProfile(),e=>e.status===403);
});

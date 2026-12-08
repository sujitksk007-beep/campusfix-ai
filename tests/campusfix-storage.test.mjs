import test from "node:test";
import assert from "node:assert/strict";
import { loadTs } from "./load-ts.mjs";

const owner = "00000000-0000-4000-8000-000000000001";

function storageHarness(response = {}) {
  const calls = [];
  const module = loadTs("lib/campusfix-storage.ts", {
    "./http": { HttpError: class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } } },
    "./supabase-server": {
      createServiceClient: () => ({ storage: { from: bucket => ({
        upload: async (...args) => { calls.push(["upload", bucket, ...args]); return response.upload ?? { error: null }; },
        download: async (...args) => { calls.push(["download", bucket, ...args]); return response.download ?? { data: new Blob([new Uint8Array([1, 2, 3])]), error: null }; },
        remove: async (...args) => { calls.push(["remove", bucket, ...args]); return response.remove ?? { error: null }; },
      }) } }),
    },
  });
  return { ...module, calls };
}

test("evidence uses the private Supabase bucket with owner-scoped unique paths", async () => {
  const h = storageHarness();
  const path = await h.saveCampusEvidence(owner, new Uint8Array([1, 2, 3]));
  assert.match(path, new RegExp(`^${owner}/[0-9a-f-]{36}\\.webp$`));
  assert.deepEqual(h.calls[0], ["upload", "complaint-evidence", path, new Uint8Array([1, 2, 3]), { contentType: "image/webp", cacheControl: "3600", upsert: false }]);
});

test("evidence reads and deletes remain scoped to the owner folder", async () => {
  const h = storageHarness();
  const path = `${owner}/00000000-0000-4000-8000-000000000002.webp`;
  assert.deepEqual([...await h.readCampusEvidence(owner, path)], [1, 2, 3]);
  await h.deleteCampusEvidenceBatch([path]);
  assert.deepEqual(h.calls.map(call => call.slice(0, 3)), [["download", "complaint-evidence", path], ["remove", "complaint-evidence", [path]]]);
  await assert.rejects(() => h.readCampusEvidence("00000000-0000-4000-8000-000000000003", path), { status: 400 });
});

test("storage provider failures stay visible as retryable service errors", async () => {
  const h = storageHarness({ upload: { error: new Error("provider unavailable") } });
  await assert.rejects(() => h.saveCampusEvidence(owner, new Uint8Array([1])), { status: 503 });
});

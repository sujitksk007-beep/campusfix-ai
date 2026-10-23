import type { SupabaseClient } from "@supabase/supabase-js";

export async function cleanupVerifiedEvidence(db: SupabaseClient) {
  const { data, error } = await db.rpc("claim_verified_evidence");
  if (error) throw new Error("Unable to claim verified evidence cleanup.");
  let removed = 0;
  for (const job of data ?? []) {
    const result = await db.storage.from("complaint-evidence").remove([job.storage_path]);
    const { error: finishError } = await db.rpc("finish_evidence_cleanup", { p_job: job.id, p_error: result.error ? "Storage deletion failed; retry scheduled." : null });
    if (finishError) throw new Error("Unable to record deletion; retry remains queued.");
    if (!result.error) removed++;
  }
  return { removed };
}

/** Claim before deleting so a concurrent complaint cannot attach a file under cleanup. */
export async function cleanupAbandonedAttachments(db: SupabaseClient) {
  const { data, error } = await db.rpc("claim_abandoned_attachments", { p_limit: 25 });
  if (error) throw new Error("Unable to claim abandoned uploads.");
  let removed = 0;
  for (const row of data ?? []) {
    const { error: storageError } = await db.storage.from("complaint-evidence").remove([row.storage_path]);
    if (storageError) continue; // Keep the deleting record for the next scheduled retry.
    const { error: recordError } = await db.from("complaint_attachments").delete().eq("id", row.id).eq("state", "deleting");
    if (recordError) throw new Error("Unable to finish upload cleanup.");
    removed++;
  }
  return { removed };
}

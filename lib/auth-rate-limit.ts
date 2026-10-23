import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { HttpError } from "./http";
import { databaseError } from "./validation";
export async function limitAuth(db: SupabaseClient, email: string) {
  for (const key of ["college:global", "nitp:" + createHash("sha256").update(email).digest("hex")]) {
    const { data, error } = await db.rpc("college_auth_attempt", { p_key: key });
    databaseError(error, undefined, "auth.rate_limit.college_auth_attempt");
    if (!data) throw new HttpError(429, "Too many attempts. Please wait fifteen minutes before trying again.");
  }
}

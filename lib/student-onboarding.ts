import type { SupabaseClient, User } from "@supabase/supabase-js";
import { HttpError } from "./http";
import { databaseError } from "./validation";
import { studentEmail } from "./nitp-policy";
// getUser identities are provider-owned. user_metadata and request fields are not proof.
export function assertGoogleInstitution(user: User) {
  const email = studentEmail(user.email);
  const claims = user.identities?.find(i => i.provider === "google" && i.identity_data?.email === email)?.identity_data;
  if (!user.email_confirmed_at || !claims || claims.email_verified !== true || claims.iss !== "https://accounts.google.com" || claims.custom_claims?.hd !== "nitp.ac.in" || typeof claims.sub !== "string" || !claims.sub) throw new HttpError(403, "Google account not eligible. Select your managed NIT Patna account, or use a college verification link.");
}
export async function provisionAndDestination(db: SupabaseClient, user: User) {
  const provision = await db.rpc("provision_verified_profile", { p_user_id: user.id, p_bootstrap_admin: false });
  if (provision.error?.code === "42501") throw new HttpError(403, "Verify your college identity first. Disabled accounts or identity conflicts require administrator help.");
  databaseError(provision.error, undefined, "auth.provision_verified_profile");
  const profile = await db.from("profiles").select("id,role,active,email").eq("id", user.id).single();
  databaseError(profile.error);
  if (!profile.data?.active || profile.data.email !== user.email?.toLowerCase() || !["student","staff","admin"].includes(profile.data.role)) throw new HttpError(403, "Account unavailable. Contact the administrator.");
  if (profile.data.role === "student") {
    const check = await db.rpc("student_identity_verified", { p_user: user.id, p_complete: true });
    databaseError(check.error);
    if (!check.data) return "/auth/setup-password";
  }
  return "/" + profile.data.role;
}

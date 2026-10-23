import "server-only";
import { createServerPkceClient } from "./supabase-server";
import { HttpError } from "./http";
import { studentEmail } from "./nitp-policy";
/** The provider's verified identity supplies email, never the request body. */
export async function admissionIdentity() {
  const { data: { user }, error } = await (await createServerPkceClient()).auth.getUser();
  if (error || !user) throw new HttpError(401, "Sign in to continue.");
  if (!user.email_confirmed_at) throw new HttpError(403, "Verify your college email first.");
  return { subject: user.id, issuer: process.env.NEXT_PUBLIC_SUPABASE_URL || "", email: studentEmail(user.email), name: "Student" };
}

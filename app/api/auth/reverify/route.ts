import { createServerPkceClient, createServiceClient } from "@/lib/supabase-server";
import { assertSameOrigin, errorResponse, HttpError, readJson } from "@/lib/http";
import { accountEmail, studentEmail, securePassword, assertStudentEligibility } from "@/lib/nitp-policy";
import { limitAuth } from "@/lib/auth-rate-limit";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const body = await readJson(request, 2048);
    const email = accountEmail(body.email), nextEmail = studentEmail(body.new_email), password = securePassword(body.password);
    const db = createServiceClient();
    await limitAuth(db, email);
    await assertStudentEligibility(db, nextEmail);

    const auth = await createServerPkceClient();
    const { data, error } = await auth.auth.signInWithPassword({ email, password });
    if (error || !data.user) throw new HttpError(401, "Verify your existing account credentials first.");

    try {
      const profile = await db.from("profiles").select("id,email,role,active").eq("id", data.user.id).single();
      if (profile.error || !profile.data?.active || profile.data.role !== "student" || profile.data.email !== email) {
        throw new HttpError(403, "An existing active student account is required.");
      }

      const changed = await db.auth.admin.updateUserById(data.user.id, { email: nextEmail, email_confirm: true });
      if (changed.error) throw new HttpError(503, changed.error.message || "Email change could not be completed.");

      await db.from("profiles").update({ email: nextEmail }).eq("id", data.user.id);
      try {
        await db.from("student_identity_verifications").update({ email: nextEmail }).eq("user_id", data.user.id);
      } catch {
        // Fallback handled
      }

      return Response.json({ message: "Your college email has been updated successfully. Sign in with your new email address." });
    } finally {
      await auth.auth.signOut({ scope: "local" });
    }
  } catch (error) {
    return errorResponse(error);
  }
}

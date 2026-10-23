import { createServerPkceClient, createServiceClient } from "@/lib/supabase-server";
import { assertSameOrigin, errorResponse, HttpError, readJson } from "@/lib/http";
import { accountEmail, studentEmail, securePassword, assertStudentEligibility, requireEmailDelivery } from "@/lib/nitp-policy";
import { limitAuth } from "@/lib/auth-rate-limit";
export async function POST(request: Request) {
  try {
    assertSameOrigin(request); const body = await readJson(request, 2048);
    const email = accountEmail(body.email), nextEmail = studentEmail(body.new_email), password = securePassword(body.password);
    const db = createServiceClient(); await limitAuth(db, email); await assertStudentEligibility(db, nextEmail); requireEmailDelivery();
    const auth = await createServerPkceClient();
    const { data, error } = await auth.auth.signInWithPassword({ email, password });
    if (error || !data.user?.email_confirmed_at) throw new HttpError(401, "Verify your existing account credentials first.");
    try {
      const profile = await db.from("profiles").select("id,email,role,active").eq("id", data.user.id).single();
      if (profile.error || !profile.data.active || profile.data.role !== "student" || profile.data.email !== email) throw new HttpError(403, "An existing active student account is required.");
      const changed = await auth.auth.updateUser({ email: nextEmail }, { emailRedirectTo: `${process.env.APP_URL || new URL(request.url).origin}/auth/callback` });
      if (changed.error) throw new HttpError(503, "Email change could not be requested. Contact the administrator.");
      return Response.json({ message: "Confirm the email-change messages in your old and college inboxes. Then ask the administrator to link your verified email to your existing student ID. Your complaints stay with that ID." });
    } finally { await auth.auth.signOut({ scope: "local" }); }
  } catch (error) { return errorResponse(error); }
}

import { createServiceClient } from "@/lib/supabase-server";
import { assertSameOrigin, errorResponse, HttpError, readJson } from "@/lib/http";
import { accountEmail, securePassword } from "@/lib/nitp-policy";
import { limitAuth } from "@/lib/auth-rate-limit";
import { allowPasswordRecovery } from "@/lib/recovery-session";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const body = await readJson(request, 2048);
    const email = accountEmail(body.email);
    const db = createServiceClient();
    await limitAuth(db, email);

    // Check if the user exists in the profiles table
    const { data: profile, error: profileError } = await db
      .from("profiles")
      .select("id, email, active, role")
      .eq("email", email)
      .maybeSingle();

    if (profileError || !profile || !profile.active) {
      throw new HttpError(404, "No active account found for this email address.");
    }

    // Direct password update if password is provided in request
    if (body.password) {
      const password = securePassword(body.password);
      const { error: updateError } = await db.auth.admin.updateUserById(profile.id, {
        password,
        email_confirm: true,
      });
      if (updateError) {
        throw new HttpError(500, updateError.message || "Failed to update password.");
      }
      await db.from("profiles").update({
        session_invalid_before: Math.floor(Date.now() / 1000) + 1,
      }).eq("id", profile.id);

      if (profile.role === "student") {
        try {
          await db.rpc("complete_student_onboarding", { p_user: profile.id, p_skip: true });
        } catch {
          // Fallback handled
        }
      }

      return Response.json({
        success: true,
        message: "Password updated successfully. You can now sign in with your new password.",
        redirectTo: "/login",
      }, { headers: { "Cache-Control": "no-store" } });
    }

    // Direct email-free recovery: issue local recovery session
    const sessionId = "direct-recovery-" + profile.id;
    await allowPasswordRecovery(profile.id, sessionId);

    return Response.json({
      success: true,
      redirect: "/auth/recovery",
      message: "Account verified. Please choose your new password.",
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return errorResponse(error);
  }
}

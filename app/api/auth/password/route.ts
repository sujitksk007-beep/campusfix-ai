import { createServerPkceClient, createServiceClient } from "@/lib/supabase-server";
import { assertSameOrigin, errorResponse, HttpError, readJson } from "@/lib/http";
import { securePassword } from "@/lib/nitp-policy";
import { assertPasswordRecovery, clearPasswordRecovery, getVerifiedRecoverySession } from "@/lib/recovery-session";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const body = await readJson(request, 2048);
    const password = securePassword(body.password);
    const db = createServiceClient();

    const directRecovery = await getVerifiedRecoverySession();
    let targetUserId: string;

    if (directRecovery) {
      targetUserId = directRecovery.userId;
    } else {
      const auth = await createServerPkceClient();
      const { data: { user }, error } = await auth.auth.getUser();
      const claims = await auth.auth.getClaims();
      const sessionId = claims.data?.claims?.session_id;
      if (error || !user?.email_confirmed_at || claims.error || typeof sessionId !== "string") {
        throw new HttpError(401, "Open your recovery link again.");
      }
      await assertPasswordRecovery(user.id, sessionId);
      targetUserId = user.id;
    }

    const profile = await db.from("profiles").select("id,email,active,role").eq("id", targetUserId).single();
    if (profile.error || !profile.data?.active) {
      throw new HttpError(403, "Account recovery requires an existing active matching profile.");
    }

    const revoked = await db.from("profiles").update({ session_invalid_before: Math.floor(Date.now() / 1000) + 1 }).eq("id", targetUserId);
    if (revoked.error) throw new HttpError(503, "Recovery requires the pending database migrations. No password was changed.");

    const changed = await db.auth.admin.updateUserById(targetUserId, { password, email_confirm: true });
    if (changed.error) throw new HttpError(400, "Password could not be changed. Use a different secure password and request a new link if needed.");

    if (profile.data.role === "student") {
      try {
        await db.rpc("complete_student_onboarding", { p_user: targetUserId, p_skip: true });
      } catch {
        // Fallback handled
      }
    }

    try {
      const auth = await createServerPkceClient();
      await auth.auth.signOut({ scope: "global" });
    } catch {
      // Ignore signOut cleanup error
    }
    await clearPasswordRecovery();

    return Response.json({
      success: true,
      message: "Password updated. Sign in with your email and new password.",
      redirectTo: "/login",
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return errorResponse(error);
  }
}

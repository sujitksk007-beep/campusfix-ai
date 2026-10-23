import { createServerPkceClient, createServiceClient } from "@/lib/supabase-server";
import { assertSameOrigin, errorResponse, HttpError, readJson } from "@/lib/http";
import { securePassword } from "@/lib/nitp-policy";
import { assertPasswordRecovery, clearPasswordRecovery } from "@/lib/recovery-session";
export async function POST(request: Request) {
  try {
    assertSameOrigin(request); const body = await readJson(request, 2048), password = securePassword(body.password);
    const auth = await createServerPkceClient();
    const { data: { user }, error } = await auth.auth.getUser();
    const claims = await auth.auth.getClaims();
    const sessionId = claims.data?.claims?.session_id;
    if (error || !user?.email_confirmed_at || claims.error || typeof sessionId !== "string") throw new HttpError(401, "Open your recovery link again.");
    await assertPasswordRecovery(user.id, sessionId);
    // Recovery cannot create a profile, grant a role, or reactivate an account.
    const db = createServiceClient();
    const profile = await db.from("profiles").select("id,email,active").eq("id", user.id).single();
    if (profile.error || !profile.data.active || profile.data.email !== user.email?.toLowerCase()) throw new HttpError(403, "Account recovery requires an existing active matching profile.");
    const revoked = await db.from("profiles").update({ session_invalid_before: Math.floor(Date.now() / 1000) + 1 }).eq("id", user.id);
    if (revoked.error) throw new HttpError(503, "Recovery requires the pending database migrations. No password was changed.");
    const changed = await auth.auth.updateUser({ password });
    if (changed.error) throw new HttpError(400, "Password could not be changed. Use a different secure password and request a new link if needed.");
    await auth.auth.signOut({ scope: "global" }); await clearPasswordRecovery();
    return Response.json({ message: "Password updated. Sign in with your email and new password." }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return errorResponse(error); }
}

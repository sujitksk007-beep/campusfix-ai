import { assertSameOrigin, errorResponse, HttpError, readJson } from "@/lib/http";
import { clearLocalEmailRecovery, getLocalEmailRecovery } from "@/lib/local-email-recovery";
import { checkLoginRateLimit, hashPassword, lookupLogin, validatePassword, withIdentity } from "@/lib/database";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const body = await readJson(request, 4096);
    const email = await getLocalEmailRecovery();
    if (!email) throw new HttpError(403, "Open the verified password recovery link again.");
    if (!(await checkLoginRateLimit(`email-recovery-complete:${email}`))) throw new HttpError(429, "Too many reset attempts. Please wait 15 minutes and try again.");
    const password = validatePassword(body.password);
    if (password !== body.confirmPassword) throw new HttpError(400, "Passwords do not match.");
    const account = await lookupLogin(email);
    if (!account || account.account_status !== "ACTIVE") throw new HttpError(404, "No active CampusFix account was found for that email.");
    const adminEmail = (process.env.ADMIN_EMAILS ?? "").split(",")[0]?.trim().toLowerCase();
    const admin = adminEmail ? await lookupLogin(adminEmail) : null;
    if (!admin || admin.role !== "admin" || admin.account_status !== "ACTIVE") throw new HttpError(503, "Password update context is unavailable.");
    const passwordHash = await hashPassword(password);
    await withIdentity(admin, async client => {
      const updated = await client.query("UPDATE app.profiles SET password_hash=$1,session_version=session_version+1,password_reset_required=false,updated_at=now() WHERE id=$2 AND account_status='ACTIVE' RETURNING id", [passwordHash, account.id]);
      if (updated.rowCount !== 1) throw new HttpError(404, "No active CampusFix account was found for that email.");
      await client.query("INSERT INTO app.account_audit(actor_id,action,target,details) VALUES($1,'email_link_password_reset',$2,$3::jsonb)", [account.id, email, JSON.stringify({ provider: "supabase_recovery_link", session_version_incremented: true })]);
    });
    await clearLocalEmailRecovery();
    return Response.json({ message: "Password updated. Sign in with your new password." }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return errorResponse(error); }
}

import { createServerPkceClient, createServiceClient } from "@/lib/supabase-server";
import { assertSameOrigin, errorResponse, HttpError, readJson } from "@/lib/http";
import { studentEmail, requireEmailDelivery } from "@/lib/nitp-policy";
import { limitAuth } from "@/lib/auth-rate-limit";
export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const body = await readJson(request, 2048);
    if (Object.keys(body).some(k => k !== "email")) throw new HttpError(400, "Enter only your college email. Set a password after verification.");
    const email = studentEmail(body.email), db = createServiceClient();
    await limitAuth(db, email); requireEmailDelivery();
    const { data: membership, error: lookupError } = await db.from("staff_invites").select("email").eq("email", email).maybeSingle();
    if (lookupError) throw new HttpError(503, "Account verification is unavailable.");
    if (membership) throw new HttpError(403, "Staff must use their administrator-issued invitation.");
    const auth = await createServerPkceClient();
    const { error } = await auth.auth.signInWithOtp({ email, options: { shouldCreateUser: true, emailRedirectTo: `${new URL(process.env.APP_URL || request.url).origin}/auth/callback` } });
    if (error) throw new HttpError(error.status === 429 ? 429 : 503, "Verification email could not be requested. Please contact the administrator or try again later.");
    return Response.json({ message: "Verification link requested. Open your college inbox and click the link; no code entry is needed." }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return errorResponse(error); }
}

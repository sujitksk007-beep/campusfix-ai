import { createServerPkceClient, createServiceClient } from "@/lib/supabase-server";
import { assertSameOrigin, errorResponse, HttpError, readJson } from "@/lib/http";
import { accountEmail, authCallbackUrl, requireEmailDelivery, securePassword, studentEmail } from "@/lib/nitp-policy";
import { limitAuth } from "@/lib/auth-rate-limit";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const body = await readJson(request, 2048);
    const email = accountEmail(body.email);
    const nextEmail = studentEmail(body.new_email);
    const password = securePassword(body.password);

    requireEmailDelivery();
    const db = createServiceClient();
    await limitAuth(db, email);
    const auth = await createServerPkceClient();
    const { data, error } = await auth.auth.signInWithPassword({ email, password });
    if (error || !data.user) throw new HttpError(401, "Verify your existing account credentials first.");

    const { data: profile, error: profileError } = await db
      .from("profiles")
      .select("id,email,role,active")
      .eq("id", data.user.id)
      .maybeSingle();
    if (profileError) throw new HttpError(503, "Account verification is unavailable.");
    if (!profile?.active || profile.role !== "student" || profile.email !== email) {
      throw new HttpError(403, "An existing active student account is required.");
    }
    if (nextEmail === email) throw new HttpError(400, "Enter a different college email address.");

    const changed = await auth.auth.updateUser({ email: nextEmail }, { emailRedirectTo: authCallbackUrl("reverify") });
    if (changed.error) {
      if (changed.error.status === 429) throw new HttpError(429, "Too many email change requests. Please wait before trying again.");
      throw new HttpError(503, "Email change verification could not be started. Try again later or contact the administrator.");
    }

    return Response.json({
      message: "Verification messages were requested for your current and new addresses. Confirm both links, then ask an administrator to finish linking your existing student account.",
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return errorResponse(error);
  }
}

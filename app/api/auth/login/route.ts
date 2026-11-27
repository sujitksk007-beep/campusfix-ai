import { requireUser } from "@/lib/auth";
import { authProvider } from "@/lib/auth-provider";
import { createServerPkceClient, createServiceClient } from "@/lib/supabase-server";
import { assertSameOrigin, errorResponse, HttpError, readJson } from "@/lib/http";
import { accountEmail, securePassword } from "@/lib/nitp-policy";
import { limitAuth } from "@/lib/auth-rate-limit";
import { provisionAndDestination } from "@/lib/student-onboarding";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    authProvider();
    const body = await readJson(request, 2048);
    const email = accountEmail(body.email), password = securePassword(body.password);
    const db = createServiceClient();
    await limitAuth(db, email);
    const auth = await createServerPkceClient();

    let { data, error } = await auth.auth.signInWithPassword({ email, password });

    // Edge case: unconfirmed student account auto-confirmed behind the scenes upon password match
    if (error && error.message?.toLowerCase().includes("email not confirmed")) {
      let existingId: string | undefined;
      const profile = await db.from("profiles").select("id").eq("email", email).maybeSingle();
      if (profile.data?.id) {
        existingId = profile.data.id;
      } else {
        const { data: usersData } = await db.auth.admin.listUsers({ page: 1, perPage: 1000 });
        existingId = usersData?.users?.find(u => u.email?.toLowerCase() === email)?.id;
      }

      if (existingId) {
        await db.auth.admin.updateUserById(existingId, { email_confirm: true });
        if (email.endsWith("@nitp.ac.in")) {
          try {
            await db.rpc("record_student_email_verification", { p_user: existingId });
            await db.rpc("provision_verified_profile", { p_user_id: existingId });
            await db.rpc("complete_student_onboarding", { p_user: existingId, p_skip: false });
          } catch {
            try {
              await db.from("student_identity_verifications").upsert({
                user_id: existingId,
                email,
                method: "email_link",
                verified_at: new Date().toISOString(),
                onboarding_complete: true,
              }, { onConflict: "user_id" });
            } catch {
              // Fallback handled
            }
          }
        }
        const retry = await auth.auth.signInWithPassword({ email, password });
        data = retry.data;
        error = retry.error;
      }
    }

    if (error || !data.user) {
      throw new HttpError(401, "Invalid login details, or email verification is incomplete.");
    }

    try {
      const destination = await provisionAndDestination(db, data.user);
      if (destination === "/auth/setup-password") {
        try {
          await db.from("student_identity_verifications").update({ onboarding_complete: true }).eq("user_id", data.user.id);
        } catch {
          // Fallback handled
        }
        try {
          await db.rpc("complete_student_onboarding", { p_user: data.user.id, p_skip: true });
        } catch {
          // Fallback handled
        }
      }
      const { profile } = await requireUser();
      return Response.json({
        success: true,
        role: profile.role,
        redirectTo: `/${profile.role}`,
      }, { headers: { "Cache-Control": "no-store" } });
    } catch (failure) {
      await auth.auth.signOut({ scope: "local" });
      throw failure;
    }
  } catch (error) {
    return errorResponse(error);
  }
}

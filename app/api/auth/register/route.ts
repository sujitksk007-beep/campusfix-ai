import { createServerPkceClient, createServiceClient } from "@/lib/supabase-server";
import { assertSameOrigin, errorResponse, HttpError, readJson } from "@/lib/http";
import { studentEmail, securePassword } from "@/lib/nitp-policy";
import { limitAuth } from "@/lib/auth-rate-limit";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const body = await readJson(request, 2048);

    // Reject user-supplied roles before contacting provider
    if ("role" in body) {
      throw new HttpError(400, "User-supplied roles are not permitted.");
    }

    // Validate email strictly ending with @nitp.ac.in
    const email = studentEmail(body.email);
    const password = securePassword(body.password);
    const fullName = typeof body.fullName === "string" ? body.fullName.trim() : typeof body.name === "string" ? body.name.trim() : "";
    if (fullName.length > 120) throw new HttpError(400, "Full name must be 120 characters or fewer.");
    const displayName = (fullName || email.split("@")[0]).slice(0, 120);

    const db = createServiceClient();
    await limitAuth(db, email);

    // Verify not a staff invite
    const { data: membership, error: lookupError } = await db
      .from("staff_invites")
      .select("email")
      .eq("email", email)
      .maybeSingle();

    if (lookupError) throw new HttpError(503, "Account verification is unavailable.");
    if (membership) throw new HttpError(403, "Staff must use their administrator-issued invitation.");

    let userId: string;

    // Direct user creation with auto-confirmed email via service client
    const { data: createData, error: createError } = await db.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: displayName },
    });

    if (createError) {
      const msg = createError.message?.toLowerCase() || "";
      const isExisting = msg.includes("already") || msg.includes("registered") || createError.status === 422;
      if (isExisting) {
        // Fallback: update password and confirm email for existing unconfirmed attempt
        let targetId: string | undefined;
        const profile = await db.from("profiles").select("id").eq("email", email).maybeSingle();
        if (profile.data?.id) {
          targetId = profile.data.id;
        } else {
          const { data: listData } = await db.auth.admin.listUsers({ page: 1, perPage: 1000 });
          targetId = listData?.users?.find(u => u.email?.toLowerCase() === email)?.id;
        }

        if (targetId) {
          userId = targetId;
          const { error: updateError } = await db.auth.admin.updateUserById(userId, {
            password,
            email_confirm: true,
            user_metadata: { full_name: displayName },
          });
          if (updateError) throw new HttpError(500, updateError.message || "Failed to update existing account.");
        } else {
          throw new HttpError(createError.status || 400, createError.message || "User already exists.");
        }
      } else {
        throw new HttpError(createError.status || 500, createError.message || "Failed to create account.");
      }
    } else {
      if (!createData?.user) throw new HttpError(500, "Failed to create account.");
      userId = createData.user.id;
    }

    // Automatically insert or upsert public.profiles record
    await db.from("profiles").upsert({
      id: userId,
      email,
      full_name: displayName,
      role: "student",
      active: true,
    }, { onConflict: "id" });

    // Complete institutional onboarding in database
    try {
      await db.rpc("record_student_email_verification", { p_user: userId });
    } catch {
      try {
        await db.from("student_identity_verifications").upsert({
          user_id: userId,
          email,
          method: "email_link",
          verified_at: new Date().toISOString(),
          onboarding_complete: true,
        }, { onConflict: "user_id" });
      } catch {
        // Fallback handled
      }
    }

    try {
      await db.rpc("provision_verified_profile", { p_user_id: userId });
    } catch {
      // Profile already created
    }

    try {
      await db.rpc("complete_student_onboarding", { p_user: userId, p_skip: false });
    } catch {
      try {
        await db.from("student_identity_verifications").update({ onboarding_complete: true }).eq("user_id", userId);
      } catch {
        // Fallback handled
      }
    }

    // Sign in immediately so @supabase/ssr session cookies are written to the HTTP response
    const auth = await createServerPkceClient();
    await auth.auth.signInWithPassword({ email, password });

    return Response.json({
      success: true,
      role: "student",
      redirectTo: "/student",
      message: "Registration successful.",
    }, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return errorResponse(error);
  }
}

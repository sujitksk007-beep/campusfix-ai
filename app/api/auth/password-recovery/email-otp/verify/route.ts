import { createClient } from "@supabase/supabase-js";
import { assertSameOrigin, errorResponse, HttpError, readJson } from "@/lib/http";
import { checkLoginRateLimit, hashPassword, lookupLogin, validatePassword, withIdentity } from "@/lib/database";

const emailPattern = /^[a-z0-9][a-z0-9._-]{1,63}@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;
const otpPattern = /^\d{6}$/;

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const body = await readJson(request, 4096);
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    if (!email || email.length > 120 || !emailPattern.test(email)) {
      throw new HttpError(400, "Enter a valid email address.");
    }

    if (!(await checkLoginRateLimit(`otp-verify:${email}`))) {
      throw new HttpError(429, "Too many verification attempts. Please wait 15 minutes before trying again.");
    }

    const otp = typeof body.otp === "string" ? body.otp.trim() : "";
    if (!otpPattern.test(otp)) {
      throw new HttpError(400, "Enter the 6-digit OTP sent to your email.");
    }

    const password = validatePassword(body.password);
    if (password !== body.confirmPassword) {
      throw new HttpError(400, "Passwords do not match.");
    }

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
    const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
    if (!supabaseUrl || !supabaseKey) {
      throw new HttpError(503, "Supabase email OTP is not configured.");
    }

    const supabase = createClient(supabaseUrl, supabaseKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    let { data, error } = await supabase.auth.verifyOtp({
      email,
      token: otp,
      type: "recovery",
    });

    // Accounts created before CampusFix moved to local Credentials may have a
    // passwordless Supabase sign-in OTP rather than a recovery OTP. It still
    // proves control of this same email before changing the local password.
    if (error) ({ data, error } = await supabase.auth.verifyOtp({ email, token: otp, type: "email" }));

    if (error || !data.user || data.user.email?.toLowerCase() !== email) {
      throw new HttpError(400, error?.message || "Invalid or expired email OTP.");
    }

    const account = await lookupLogin(email);
    if (!account || account.account_status !== "ACTIVE") {
      throw new HttpError(404, "No active CampusFix account was found for that email.");
    }

    const adminEmail = (process.env.ADMIN_EMAILS ?? "").split(",")[0]?.trim().toLowerCase();
    const admin = adminEmail ? await lookupLogin(adminEmail) : null;
    if (!admin || admin.role !== "admin") {
      throw new HttpError(503, "Password update context is unavailable.");
    }

    const passwordHash = await hashPassword(password);

    await withIdentity(admin, async (client) => {
      const updated = await client.query(
        `UPDATE app.profiles
         SET password_hash = $1,
             session_version = session_version + 1,
             password_reset_required = false,
             updated_at = now()
         WHERE id = $2 AND account_status = 'ACTIVE'
         RETURNING id`,
        [passwordHash, account.id],
      );
      if (updated.rowCount !== 1) {
        throw new HttpError(404, "No active CampusFix account was found for that email.");
      }
      await client.query(
        `INSERT INTO app.account_audit(actor_id, action, target, details)
         VALUES ($1, 'email_otp_password_reset', $2, $3::jsonb)`,
        [
          account.id,
          email,
          JSON.stringify({ provider: "supabase_email_otp", session_version_incremented: true }),
        ],
      );
    });

    return Response.json(
      { message: "Password updated. Sign in with your new password." },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return errorResponse(error);
  }
}

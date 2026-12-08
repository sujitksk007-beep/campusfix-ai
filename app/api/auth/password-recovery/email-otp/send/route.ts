import { createClient } from "@supabase/supabase-js";
import { assertSameOrigin, errorResponse, HttpError, readJson } from "@/lib/http";
import { checkLoginRateLimit, lookupLogin } from "@/lib/database";

const emailPattern = /^[a-z0-9][a-z0-9._-]{1,63}@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const body = await readJson(request, 2048);
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    if (!email || email.length > 120 || !emailPattern.test(email)) {
      throw new HttpError(400, "Enter a valid email address.");
    }

    if (!(await checkLoginRateLimit(`otp-send:${email}`))) {
      throw new HttpError(429, "Too many OTP requests. Please wait 15 minutes before trying again.");
    }

    const account = await lookupLogin(email);
    if (!account || account.account_status !== "ACTIVE") {
      throw new HttpError(404, "No active CampusFix account was found for that email.");
    }

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
    const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
    if (!supabaseUrl || !supabaseKey) {
      throw new HttpError(503, "Supabase email OTP is not configured.");
    }

    const supabase = createClient(supabaseUrl, supabaseKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const appUrl = process.env.APP_URL?.trim();
    if (!appUrl) throw new HttpError(503, "Password recovery is not configured with an application URL.");
    const redirectTo = new URL("/auth/email-session?flow=recovery", appUrl).toString();
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo });

    if (error) {
      const status = error.status && error.status >= 400 && error.status < 500 ? error.status : 502;
      throw new HttpError(status, error.message || "Failed to send verification OTP.");
    }

    return Response.json(
      { message: `Password recovery instructions were requested for ${email}. Check your inbox and spam folder for a reset code or secure reset link.` },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return errorResponse(error);
  }
}

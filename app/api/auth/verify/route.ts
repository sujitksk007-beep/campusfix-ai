import { authProvider } from "@/lib/auth-provider";
import { NextResponse } from "next/server";
import { normalizeEmail, verifyEmailOtp } from "@/lib/auth";
import { assertSameOrigin, errorResponse, HttpError, readJson } from "@/lib/http";

export async function POST(request: Request) {
  try {
    if (authProvider() !== "supabase") throw new HttpError(409, "Use the Clerk sign-in screen.");
    assertSameOrigin(request);
    const body = await readJson(request, 2048);
    const email = normalizeEmail(body.email);
    if (typeof body.token !== "string" || !/^\d{6,8}$/.test(body.token.trim())) throw new HttpError(400, "Enter the verification code from your email.");
    const profile = await verifyEmailOtp(email, body.token.trim());
    return NextResponse.json({ profile }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return errorResponse(error); }
}

import { authProvider } from "@/lib/auth-provider";
import { NextResponse } from "next/server";
import { createServiceClient, createServerPkceClient } from "@/lib/supabase-server";
import { requireUser } from "@/lib/auth";
import { allowPasswordRecovery } from "@/lib/recovery-session";
import { assertGoogleInstitution, provisionAndDestination } from "@/lib/student-onboarding";
import { databaseError } from "@/lib/validation";
import { HttpError } from "@/lib/http";

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  if (authProvider() !== "supabase") return NextResponse.redirect(`${origin}/login`);
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type");
  const code = searchParams.get("code");
  const errorParam = searchParams.get("error");

  if (errorParam) {
    return NextResponse.redirect(`${origin}/login?error=${encodeURIComponent(errorParam === "access_denied" ? "Authentication cancelled. Please try again." : "Verification failed. Request a new link.")}`);
  }

  if (!tokenHash && !code) {
    // HTTP cannot read fragments. Browser preserves the provider fragment across this redirect.
    return NextResponse.redirect(`${origin}/auth/email-session${searchParams.get("flow") === "recovery" ? "?flow=recovery" : ""}`);
  }

  try {
    const auth = await createServerPkceClient();
    let user = null;

    if (tokenHash && type && ["magiclink", "email", "signup", "invite", "recovery", "email_change"].includes(type)) {
      // Standard magic link with token_hash
      const { data, error } = await auth.auth.verifyOtp({
        token_hash: tokenHash,
        type: (type as "magiclink" | "email" | "signup" | "invite" | "recovery" | "email_change"),
      });
      if (error || !data.user || !data.session) {
        return NextResponse.redirect(`${origin}/login?error=Link+is+invalid+or+expired.+Please+request+a+new+one.`);
      }
      user = data.user;
    } else if (code) {
      // PKCE code exchange requires reading the code_verifier cookie
      const { data, error } = await auth.auth.exchangeCodeForSession(code);
      if (error || !data.user || !data.session) {
        return NextResponse.redirect(`${origin}/login?error=Link+is+invalid+or+expired.+Please+request+a+new+one.`);
      }
      user = data.user;
    } else {
      return NextResponse.redirect(`${origin}/login?error=Missing+sign-in+token.+Please+request+a+new+link.`);
    }

    if (!user.email || !user.email_confirmed_at) {
      await auth.auth.signOut();
      return NextResponse.redirect(`${origin}/login?error=Verify+your+email+before+signing+in.`);
    }

    if ((tokenHash && type === "recovery") || (code && searchParams.get("flow") === "recovery")) {
      const claims = await auth.auth.getClaims();
      if (claims.error || typeof claims.data?.claims?.session_id !== "string") throw new Error("Invalid recovery session");
      // The routing hint is not proof: PKCE must yield a recent provider OTP session.
      const methods = claims.data.claims.amr as { method: string; timestamp: number }[] | undefined;
      if (code && !methods?.some(m => m.method === "otp" && m.timestamp > Date.now() / 1000 - 900)) throw new Error("Recent email verification required");
      await allowPasswordRecovery(user.id, claims.data.claims.session_id);
      return NextResponse.redirect(`${origin}/auth/recovery`);
    }
    // Email-link proof comes from successful one-time provider exchange, never a query flag.
    const db = createServiceClient();
    const claims = await auth.auth.getClaims();
    if (claims.error) throw new HttpError(401, "Session verification failed. Please sign in again.");
    const methods = claims.data?.claims?.amr as {method:string}[] | undefined;
    if (code && methods?.some(item=>item.method === "oauth")) assertGoogleInstitution(user);
    else if (user.email.toLowerCase().endsWith("@nitp.ac.in") && ((tokenHash && ["magiclink","email","signup","email_change"].includes(type || "")) || (code && methods?.some(item=>item.method === "otp")))) {
      const proof=await db.rpc("record_student_email_verification",{p_user:user.id});databaseError(proof.error);
    }
    const destination=await provisionAndDestination(db,user);
    if(destination!=="/auth/setup-password")await requireUser();
    return NextResponse.redirect(`${origin}${destination}`);
  } catch (error) {
    const auth=await createServerPkceClient();await auth.auth.signOut({scope:"local"});
    const message=error instanceof HttpError?error.message:"Verification could not finish. Request a new link or try again.";
    return NextResponse.redirect(`${origin}/login?error=${encodeURIComponent(message)}`);
  }
}

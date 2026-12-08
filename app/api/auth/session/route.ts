import { handlers } from "@/auth";
import { NextResponse } from "next/server";
import { isBootstrapAdmin, requireUser } from "@/lib/auth";
import { createServerPkceClient, createServiceClient } from "@/lib/supabase-server";
import { assertSameOrigin, errorResponse, HttpError } from "@/lib/http";
import { authProvider } from "@/lib/auth-provider";
import { AccountSyncError } from "@/lib/account-sync-error";

// Keep Auth.js's canonical session endpoint intact. CampusFix profile data is served by /api/me.
export const GET = handlers.GET;

/** Complete a verified provider sign-in using the same provisioning rules as email links. */
export async function POST(request: Request) {
  const started = performance.now();
  const requestId = crypto.randomUUID();
  try {
    assertSameOrigin(request);
    if (authProvider() === "clerk") {
      const profile = await (await import("@/lib/clerk-auth")).syncClerkProfile();
      console.info(JSON.stringify({ operation: "account_sync", timestamp: new Date().toISOString(), requestId, stage: "complete", durationMs: Math.round(performance.now() - started) }));
      return NextResponse.json({ profile }, { headers: { "Cache-Control": "no-store", "X-Request-ID": requestId } });
    }
    const auth = await createServerPkceClient();
    const { data: { user }, error } = await auth.auth.getUser();
    if (error || !user) throw new HttpError(401, "Sign in to continue.");
    if (!user.email) throw new HttpError(400, "User email is missing.");
    const db = createServiceClient();
    if (!user.email_confirmed_at) {
      try {
        await db.auth.admin.updateUserById(user.id, { email_confirm: true });
      } catch {
        // A failed confirmation is handled by the profile-provisioning check below.
      }
    }
    if (user.email.toLowerCase().endsWith("@nitp.ac.in")) {
      try {
        await db.rpc("record_student_email_verification", { p_user: user.id });
      } catch {
        // Provisioning below returns a safe error when verification was not recorded.
      }
    }
    const { error: provisionError } = await db.rpc("provision_verified_profile", {
      p_user_id: user.id,
      p_bootstrap_admin: isBootstrapAdmin(user.email.toLowerCase()),
    });
    if (provisionError) throw new HttpError(provisionError.code === "42501" ? 403 : 503, "Account setup failed.");
    const { profile } = await requireUser();
    return NextResponse.json({ profile }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof AccountSyncError && error.code === "ADMISSION_REQUIRED") {
      return NextResponse.json({ onboarding: true }, { headers: { "Cache-Control": "no-store" } });
    }
    if (authProvider() === "clerk") {
      const known = error instanceof HttpError;
      const sync = error instanceof AccountSyncError;
      const status = known ? error.status : 500;
      const code = sync ? error.code : status === 401 ? "AUTH_REQUIRED" : status === 403 ? "ACCOUNT_ACCESS" : "ACCOUNT_INTERNAL";
      const retryable = sync ? error.retryable : status >= 500;
      console.error(JSON.stringify({ operation: "account_sync", timestamp: new Date().toISOString(), requestId, stage: sync ? error.stage : "authentication_or_request", category: code, databaseCode: sync ? error.databaseCode : undefined, status, durationMs: Math.round(performance.now() - started) }));
      return NextResponse.json({ error: known ? error.message : "Account setup could not be completed. Please retry.", code, retryable, requestId }, { status, headers: { "Cache-Control": "no-store", "X-Request-ID": requestId } });
    }
    return errorResponse(error);
  }
}

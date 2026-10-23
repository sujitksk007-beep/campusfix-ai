import { requireUser } from "@/lib/auth";
import { authProvider } from "@/lib/auth-provider";
import { createServerPkceClient, createServiceClient } from "@/lib/supabase-server";
import { assertSameOrigin, errorResponse, HttpError, readJson } from "@/lib/http";
import { accountEmail, securePassword } from "@/lib/nitp-policy";
import { limitAuth } from "@/lib/auth-rate-limit";
import { provisionAndDestination } from "@/lib/student-onboarding";
export async function POST(request: Request) {
  try {
    assertSameOrigin(request); authProvider();
    const body = await readJson(request, 2048);
    const email = accountEmail(body.email), password = securePassword(body.password);
    await limitAuth(createServiceClient(), email);
    const auth = await createServerPkceClient();
    const { data, error } = await auth.auth.signInWithPassword({ email, password });
    if (error || !data.user) throw new HttpError(401, "Invalid login details, or email verification is incomplete.");
    try {
      const destination=await provisionAndDestination(createServiceClient(),data.user);
      if(destination==="/auth/setup-password")return Response.json({redirect:destination},{headers:{"Cache-Control":"no-store"}});
      const { profile } = await requireUser();
      return Response.json({ role: profile.role }, { headers: { "Cache-Control": "no-store" } });
    } catch (failure) { await auth.auth.signOut({ scope: "local" }); throw failure; }
  } catch (error) { return errorResponse(error); }
}

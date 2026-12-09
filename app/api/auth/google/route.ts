import { createServerPkceClient } from "@/lib/supabase-server";
import { appOrigin } from "@/lib/app-origin";
import { assertSameOrigin, errorResponse, HttpError } from "@/lib/http";
export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const origin = appOrigin(request);
    const settings = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY! }, cache: "no-store", signal: AbortSignal.timeout(10000) });
    if (!settings.ok) throw new HttpError(503, "Sign-in service is temporarily unavailable. Please retry.");
    if (!(await settings.json()).external?.google) throw new HttpError(503, "Google sign-in is awaiting administrator configuration. Please try again after setup is complete.");
    const auth = await createServerPkceClient();
    const { data, error } = await auth.auth.signInWithOAuth({ provider: "google", options: { redirectTo: `${origin}/auth/callback`, scopes: "openid email profile", queryParams: { hd: "nitp.ac.in", prompt: "select_account" }, skipBrowserRedirect: true } });
    if (error || !data.url) throw new HttpError(503, "Google sign-in could not start. Please try again.");
    return Response.json({ url: data.url }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return errorResponse(error); }
}

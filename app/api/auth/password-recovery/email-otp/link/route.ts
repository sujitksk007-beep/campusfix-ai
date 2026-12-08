import { createClient } from "@supabase/supabase-js";
import { allowLocalEmailRecovery } from "@/lib/local-email-recovery";
import { assertSameOrigin, errorResponse, HttpError, readJson } from "@/lib/http";
import { lookupLogin } from "@/lib/database";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const body = await readJson(request, 4096);
    const token = typeof body.access_token === "string" ? body.access_token : "";
    if (token.length < 40 || token.length > 8192) throw new HttpError(400, "The recovery link is invalid or expired.");
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
    if (!url || !key) throw new HttpError(503, "Supabase email recovery is not configured.");
    const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data, error } = await supabase.auth.getUser(token);
    const email = data.user?.email?.trim().toLowerCase();
    if (error || !email || !data.user?.email_confirmed_at) throw new HttpError(403, "The recovery link is invalid or expired.");
    const account = await lookupLogin(email);
    if (!account || account.account_status !== "ACTIVE") throw new HttpError(404, "No active CampusFix account was found for that email.");
    await allowLocalEmailRecovery(email);
    return Response.json({ success: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return errorResponse(error); }
}

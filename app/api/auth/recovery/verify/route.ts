import { createServerPkceClient } from "@/lib/supabase-server";
import { assertSameOrigin, errorResponse, HttpError, readJson } from "@/lib/http";
import { allowPasswordRecovery } from "@/lib/recovery-session";
export async function POST(request: Request) {
  try {
    assertSameOrigin(request); const body = await readJson(request, 2048);
    if (typeof body.token_hash !== "string" || !/^[a-f0-9]{40,128}$/i.test(body.token_hash)) throw new HttpError(400, "Invalid recovery link.");
    const auth = await createServerPkceClient();
    const { data, error } = await auth.auth.verifyOtp({ token_hash: body.token_hash, type: "recovery" });
    const claims = await auth.auth.getClaims();
    if (error || !data.user || !data.session || claims.error || typeof claims.data?.claims?.session_id !== "string") throw new HttpError(403, "Recovery link is invalid or expired.");
    await allowPasswordRecovery(data.user.id, claims.data.claims.session_id);
    return Response.json({ success: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return errorResponse(error); }
}

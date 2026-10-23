import { createServerPkceClient, createServiceClient } from "@/lib/supabase-server";
import { assertSameOrigin, errorResponse, HttpError, readJson } from "@/lib/http";
import { accountEmail, requireEmailDelivery } from "@/lib/nitp-policy";
import { limitAuth } from "@/lib/auth-rate-limit";
export async function POST(request: Request) {
  try {
    assertSameOrigin(request); const body = await readJson(request, 2048), email = accountEmail(body.email);
    await limitAuth(createServiceClient(), email); requireEmailDelivery();
    const { error } = await (await createServerPkceClient()).auth.resetPasswordForEmail(email, { redirectTo: `${process.env.APP_URL || new URL(request.url).origin}/auth/callback` });
    if (error) throw new HttpError(error.status === 429 ? 429 : 503, "Recovery email could not be requested. Contact the administrator.");
    return Response.json({ message: "If this address has an account, check its inbox for a recovery link. Staff can also request a new private invitation from their administrator." }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return errorResponse(error); }
}

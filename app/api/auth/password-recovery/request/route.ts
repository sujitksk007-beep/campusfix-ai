import { createHmac } from "node:crypto";
import { assertSameOrigin, errorResponse, HttpError, readJson } from "@/lib/http";
import { normalizeUsername, query } from "@/lib/database";

const genericMessage = "If this username belongs to an active account, an Administrator will review the request. No email will be sent.";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const body = await readJson(request, 2048);
    const username = normalizeUsername(body.username);
    const secret = process.env.CAMPUSFIX_DB_CONTEXT_SECRET;
    if (!secret) throw new HttpError(503, "Password recovery is temporarily unavailable.");
    const rateKey = createHmac("sha256", secret).update(`password-reset-request:${username}`).digest("hex");
    await query("select app.request_password_reset($1,$2)", [username, rateKey]);
    return Response.json({ message: genericMessage }, { status: 202, headers: { "Cache-Control": "no-store" } });
  } catch (error) { return errorResponse(error); }
}

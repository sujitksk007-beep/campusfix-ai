import { createHash } from "node:crypto";
import { assertSameOrigin, errorResponse, HttpError, readJson } from "@/lib/http";
import { hashPassword, query, validatePassword } from "@/lib/database";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const body = await readJson(request, 4096);
    if (typeof body.token !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(body.token)) throw new HttpError(400, "This invitation link is invalid or expired. Ask the administrator for a new one.");
    const password = validatePassword(body.password);
    if (password !== body.confirmPassword) throw new HttpError(400, "Passwords do not match.");
    const tokenHash = createHash("sha256").update(body.token).digest("hex");
    const passwordHash = await hashPassword(password);
    const result = await query<{ username: string }>("select username from app.consume_staff_setup($1,$2)", [tokenHash, passwordHash]);
    if (!result.rowCount) throw new HttpError(400, "This invitation link is invalid, expired, or already used. Ask the administrator for a new one.");
    return Response.json({ success: true, username: result.rows[0].username }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return errorResponse(error); }
}

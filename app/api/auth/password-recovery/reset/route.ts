import { createHash } from "node:crypto";
import { assertSameOrigin, errorResponse, HttpError, readJson } from "@/lib/http";
import { hashPassword, normalizeUsername, query, validatePassword } from "@/lib/database";

const codePattern = /^[A-Za-z0-9_-]{43}$/;

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const body = await readJson(request, 4096);
    const username = normalizeUsername(body.username);
    const rate = await query<{ allowed: boolean }>("select app.allow_password_reset_attempt($1) allowed", [username]);
    if (rate.rows[0]?.allowed !== true) throw new HttpError(429, "Too many reset attempts. Wait 15 minutes before trying again.");
    const code = body.code;
    if (typeof code !== "string" || !codePattern.test(code)) throw new HttpError(400, "The reset code is invalid or expired.");
    const password = validatePassword(body.password);
    if (password !== body.confirmPassword) throw new HttpError(400, "Passwords do not match.");

    const passwordHash = await hashPassword(password);
    const tokenHash = createHash("sha256").update(code, "utf8").digest("hex");
    const result = await query<{ consumed: boolean }>("select app.consume_password_reset($1,$2,$3) consumed", [username, tokenHash, passwordHash]);
    if (result.rows[0]?.consumed !== true) throw new HttpError(400, "The reset code is invalid or expired, or it has already been used.");
    return Response.json({ message: "Password updated. Sign in with your new password." }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return errorResponse(error); }
}

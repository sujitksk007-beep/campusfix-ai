import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { HttpError } from "./http";
const NAME = "campusfix-password-recovery";
function sign(value: string) {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new HttpError(503, "Recovery is not configured.");
  return createHmac("sha256", key).update("nitp-recovery:" + value).digest("hex");
}
export async function allowPasswordRecovery(userId: string, sessionId: string) {
  const value = Buffer.from(JSON.stringify({ userId, sessionId, expires: Date.now() + 15 * 60_000 })).toString("base64url");
  (await cookies()).set(NAME, value + "." + sign(value), { httpOnly: true, sameSite: "strict", secure: process.env.NODE_ENV === "production" && process.env.APP_URL?.startsWith("https://") === true, path: "/", maxAge: 900 });
}
export async function assertPasswordRecovery(userId: string, sessionId: string) {
  const value = (await cookies()).get(NAME)?.value || "", [payload, signature] = value.split(".");
  if (!payload || !signature || !/^[a-f0-9]{64}$/.test(signature) || !timingSafeEqual(Buffer.from(signature), Buffer.from(sign(payload)))) throw new HttpError(403, "Open a valid recovery or invitation link first.");
  let parsed;
  try { parsed = JSON.parse(Buffer.from(payload, "base64url").toString()); } catch { throw new HttpError(403, "Invalid recovery session."); }
  if (parsed.userId !== userId || parsed.sessionId !== sessionId || parsed.expires <= Date.now()) throw new HttpError(403, "Recovery session expired. Request a new link.");
}
export async function getVerifiedRecoverySession(): Promise<{ userId: string; sessionId: string } | null> {
  const value = (await cookies()).get(NAME)?.value || "";
  const [payload, signature] = value.split(".");
  if (!payload || !signature || !/^[a-f0-9]{64}$/.test(signature)) return null;
  try {
    const expected = sign(payload);
    if (!timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) return null;
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString());
    if (typeof parsed.userId !== "string" || typeof parsed.sessionId !== "string" || !parsed.sessionId || parsed.sessionId.startsWith("direct-recovery-") || parsed.expires <= Date.now()) return null;
    return { userId: parsed.userId, sessionId: parsed.sessionId || "" };
  } catch {
    return null;
  }
}
export async function clearPasswordRecovery() { (await cookies()).delete(NAME); }

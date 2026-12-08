import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { HttpError } from "./http";

const COOKIE = "campusfix-email-password-recovery";
function signature(payload: string) {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new HttpError(503, "Password recovery is not configured.");
  return createHmac("sha256", key).update(`campusfix-local-email-recovery:${payload}`).digest("hex");
}

export async function allowLocalEmailRecovery(email: string) {
  const payload = Buffer.from(JSON.stringify({ email, expires: Date.now() + 10 * 60_000 })).toString("base64url");
  (await cookies()).set(COOKIE, `${payload}.${signature(payload)}`, {
    httpOnly: true, sameSite: "strict", secure: process.env.NODE_ENV === "production",
    path: "/", maxAge: 600,
  });
}

export async function getLocalEmailRecovery() {
  const value = (await cookies()).get(COOKIE)?.value || "";
  const [payload, supplied] = value.split(".");
  if (!payload || !supplied || !/^[a-f0-9]{64}$/.test(supplied)) return null;
  const expected = signature(payload);
  if (!timingSafeEqual(Buffer.from(supplied), Buffer.from(expected))) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString());
    if (typeof parsed.email !== "string" || parsed.expires <= Date.now()) return null;
    return parsed.email as string;
  } catch { return null; }
}

export async function clearLocalEmailRecovery() { (await cookies()).delete(COOKIE); }

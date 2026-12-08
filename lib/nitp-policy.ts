import type { SupabaseClient } from "@supabase/supabase-js";
import { HttpError } from "./http";
export const INSTITUTION_NAME = "National Institute of Technology Patna";
export function accountEmail(value: unknown): string {
  if (typeof value !== "string") throw new HttpError(400, "Enter a valid email address.");
  const email = value.trim().toLowerCase();
  if (email.length > 254 || !/^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/.test(email)) throw new HttpError(400, "Enter a valid email address.");
  return email;
}
export function studentEmail(value: unknown): string {
  const email = accountEmail(value);
  if (email.split("@")[1] !== "nitp.ac.in") throw new HttpError(403, "Students must use their official @nitp.ac.in email. Subdomains are not accepted.");
  return email;
}
export function securePassword(value: unknown): string {
  if (typeof value !== "string" || value.length < 6 || value.length > 128) throw new HttpError(400, "Use a password between 6 and 128 characters.");
  return value;
}
export async function assertStudentEligibility(db: SupabaseClient, email: string) {
  void db;
  studentEmail(email);
}
export function requireEmailDelivery() {
  if (process.env.AUTH_EMAIL_DELIVERY_READY !== "true") {
    throw new HttpError(503, "Email verification is not available yet. Contact the administrator.");
  }
}
export function authCallbackUrl(flow?: "recovery" | "reverify") {
  const value = process.env.APP_URL?.trim();
  if (!value) throw new HttpError(503, "Email sign-in is not configured yet.");
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new HttpError(503, "Email sign-in is not configured yet.");
  }
  if (url.username || url.password || url.pathname !== "/" || url.search || url.hash) {
    throw new HttpError(503, "Email sign-in is not configured yet.");
  }
  const localDevelopment = process.env.NODE_ENV !== "production" && url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.protocol !== "https:" && !localDevelopment) {
    throw new HttpError(503, "Email sign-in requires a public HTTPS application URL.");
  }
  url.pathname = "/auth/callback";
  if (flow) url.searchParams.set("flow", flow);
  return url.toString();
}

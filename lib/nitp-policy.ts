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
  if (typeof value !== "string" || value.length < 12 || value.length > 128) throw new HttpError(400, "Use a password between 12 and 128 characters.");
  return value;
}
export async function assertStudentEligibility(db: SupabaseClient, email: string) {
  void db;
  studentEmail(email);
}
export function requireEmailDelivery() {
  if (process.env.AUTH_EMAIL_DELIVERY_READY !== "true") throw new HttpError(503, "Email verification is awaiting college-approved email delivery setup. Contact the administrator; verification cannot be skipped.");
}

import { HttpError } from "./http";
import { isUuid } from "./workflow";

export function textField(value: unknown, name: string, min: number, max: number): string {
  if (typeof value !== "string" || value.trim().length < min || value.trim().length > max) {
    throw new HttpError(400, `${name} must be between ${min} and ${max} characters.`);
  }
  return value.trim();
}

export function uuidField(value: unknown, name = "ID"): string {
  if (!isUuid(value)) throw new HttpError(400, `${name} is invalid.`);
  return value;
}

export function booleanField(value: unknown, name: string): boolean {
  if (typeof value !== "boolean") throw new HttpError(400, `${name} must be true or false.`);
  return value;
}

export function phoneField(value: unknown): string | null {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value !== "string" || !/^\+[1-9]\d{7,14}$/.test(value.trim())) {
    throw new HttpError(400, "Enter a phone number with country code, for example +919876543210.");
  }
  return value.trim();
}

export function databaseError(error: { code?: string; message: string } | null, fallback = "The change could not be saved. Please try again.", operation = "unspecified"): void {
  if (!error) return;
  if (!error.code) {
    const msg = (error.message || "").toLowerCase();
    if (msg.includes("fetch failed") || msg.includes("timeout") || msg.includes("enotfound") || msg.includes("failed to fetch") || msg.includes("aborted")) {
      throw new HttpError(503, "Cannot reach the database service. Your Supabase project appears to be paused due to inactivity. Please visit https://supabase.com/dashboard/project/loyufosfiojqvqtdxudn and click 'Restore project'.");
    }
    throw new HttpError(503, "The database or storage service is unavailable. Check your connection and retry.");
  }
  if (error.code === "P0429") throw new HttpError(429, "You have submitted three reports recently. Please wait a few minutes before submitting another.");
  if (error.code === "23505") throw new HttpError(409, "This record already exists.");
  if (error.code === "23503") throw new HttpError(409, "A related record has changed. Refresh and try again.");
  if (error.code === "22023" || error.code === "23514") throw new HttpError(400, "One or more values are invalid or an upload has expired. Review the form and upload the photo again if needed.");
  if (["PGRST205", "42P01", "42703", "PGRST202", "PGRST204"].includes(error.code ?? "")) {
    // Operation labels are developer constants. Never log provider messages, query values or credentials.
    console.error(JSON.stringify({ event: "database_schema_unavailable", code: error.code, operation }));
    throw new HttpError(503, "Database setup is incomplete. Ask your administrator to run the CampusFix migrations.");
  }
  console.error("Database operation failed", error.code);
  throw new HttpError(500, fallback);
}

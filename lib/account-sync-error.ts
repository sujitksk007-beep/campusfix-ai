import { HttpError } from "./http";

export class AccountSyncError extends HttpError {
  constructor(public code: string, message: string, public retryable: boolean, public stage: string, public databaseCode?: string, status = 503) {
    super(status, message);
  }
}

export function databaseSyncError(error: { code?: string }, stage: string) {
  const code = error.code || "";
  if (code === "P0403") return new AccountSyncError("ADMISSION_REQUIRED", "College approval is required before you can open the workspace.", false, stage, code, 403);
  if (code === "23505") return new AccountSyncError("ACCOUNT_CONFLICT", "This account needs an administrator to review its existing identity link.", false, stage, code, 409);
  if (["42501", "PGRST301", "PGRST302", "PGRST303", "42P01", "42703", "42883", "PGRST202", "PGRST204", "PGRST205", "23502", "23503", "22023"].includes(code)) {
    return new AccountSyncError("ACCOUNT_CONFIGURATION", "Account setup requires an administrator to check database configuration or account access. Share the reference below.", false, stage, code);
  }
  return new AccountSyncError("ACCOUNT_DATABASE_UNAVAILABLE", "The account database is temporarily unavailable. Your sign-in is preserved; please retry.", true, stage, code || undefined);
}

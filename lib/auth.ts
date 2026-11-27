import { cache } from "react";
import { authProvider } from "./auth-provider";
import { createServiceClient, createServerPkceClient, createUserClient } from "./supabase-server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { HttpError } from "./http";
import type { Profile, Role } from "./types";
import { assertStudentEligibility } from "./nitp-policy";

const PROFILE_FIELDS = "id,email,full_name,role,department,phone,active,call_enabled,session_invalid_before,staff_hostels(hostel_id)";

export function normalizeEmail(value: unknown): string {
  if (typeof value !== "string") throw new HttpError(400, "Enter a valid email address.");
  const email = value.trim().toLowerCase();
  if (email.length > 254 || !/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/.test(email)) {
    throw new HttpError(400, "Enter a valid email address.");
  }
  return email;
}



export function isBootstrapAdmin(email: string): boolean {
  // Kept for the legacy provider adapter. Initial admins use the operator-only CLI.
  void email;
  return false;
}

async function profileByIdentity(db: SupabaseClient, email?: string, phone?: string): Promise<Profile | null> {
  let query = db.from("profiles").select(PROFILE_FIELDS);
  if (email) query = query.eq("email", email);
  else if (phone) query = query.eq("whatsapp_number", phone);
  else return null;
  const { data, error } = await query.maybeSingle();
  if (error) throw new HttpError(503, "The account database is not ready.");
  if (!data) return null;
  const profile = data as Profile;
  return profile;
}

export async function assertLoginAllowed(email: string, phone?: string, db = createServiceClient(), existingProfile?: Profile | null) {
  const existing = existingProfile !== undefined ? existingProfile : await profileByIdentity(db, email, phone);
  if (existing && !existing.active) throw new HttpError(403, "This account is inactive. Contact the administrator.");
  if (email) return;
  if (existing && (existing.role === "admin" || existing.role === "staff")) return;
  throw new HttpError(403, "This identity requires an administrator or staff invitation.");
}

async function legacyContext() {
  const auth = await createServerPkceClient();
  const { data: { user }, error: userError } = await auth.auth.getUser();
  
  if (userError || !user) {
    throw new HttpError(401, "Sign in to continue.");
  }

  if (!user.email || !user.email_confirmed_at) {
    throw new HttpError(403, "Email is not confirmed.");
  }

  const db = createServiceClient();
  const profile = await profileByIdentity(db, user.email, user.phone);
  if (!profile) throw new HttpError(403, "Account profile not found.");
  if (profile.id !== user.id) throw new HttpError(403, "Account identity mismatch.");
  if (!profile.active) throw new HttpError(403, "Your account is inactive. Contact administrator.");
  if (profile.role === "student") {
    await assertStudentEligibility(db, user.email.toLowerCase());
    const verified = await db.rpc("student_identity_verified", { p_user: user.id, p_complete: true });
    if (verified.error) throw new HttpError(503, "Institutional identity verification is unavailable.");
    if (!verified.data) throw new HttpError(403, "Verify your college identity and finish account setup before continuing.");
  }
  const cutoff=(profile as Profile & {session_invalid_before?:number}).session_invalid_before;
  if(cutoff || profile.email?.endsWith("@login.campusfix.invalid")){
    const {data:claims,error}=await auth.auth.getClaims();
    const iat = Number(claims?.claims?.iat ?? (claims as Record<string, unknown>)?.iat ?? 0);
    if(error||iat<(cutoff||0))throw new HttpError(401,"This session was revoked. Sign in again.");
    const sessionId = (claims?.claims?.session_id ?? (claims as Record<string, unknown>)?.session_id ?? null) as string | null;
    const valid=await db.rpc("college_session_valid",{p_user:profile.id,p_session:sessionId});
    if(valid.error)throw new HttpError(503,"Session validation is unavailable. Try again.");
    if(!valid.data)throw new HttpError(401,"This session was revoked. Sign in again.");
  }

  await assertLoginAllowed(user.email || "", user.phone || "", db, profile);

  return { profile, db, user };
}

const authenticatedContext = cache(async () => {
  const context = authProvider() === "clerk" ? await (await import("./clerk-auth")).clerkContext() : await legacyContext();
  return { ...context, readDb: await createUserClient() };
});

/** Route handlers & Server Components: verifies user & returns Supabase DB profile */
export async function requireUser(roles?: Role[]) {
  const context = await authenticatedContext();
  if (roles && !roles.includes(context.profile.role)) {
    throw new HttpError(403, "You do not have permission to perform this action.");
  }
  return context;
}

/** Server component convenience */
export async function getProfile(): Promise<Profile | null> {
  try {
    return (await authenticatedContext()).profile;
  } catch (error) {
    if (error instanceof HttpError && [401, 403].includes(error.status)) return null;
    return null;
  }
}

export async function logout() {
  const auth = await createServerPkceClient();
  await auth.auth.signOut();
}

export async function verifyEmailOtp(email: string, token: string): Promise<Profile> {
  await assertLoginAllowed(email);

  const auth = await createServerPkceClient();
  const { data, error } = await auth.auth.verifyOtp({ email, token, type: 'email' });
  
  if (error || !data.user || !data.session) {
    throw new HttpError(403, "Invalid or expired verification code.");
  }
  
  if (data.user.email !== email) {
    throw new HttpError(403, "Email ownership mismatch.");
  }
  
  if (!data.user.email_confirmed_at) {
    throw new HttpError(403, "Email is not confirmed.");
  }

  const db = createServiceClient();
  const { error: provisionError } = await db.rpc("provision_verified_profile", {
    p_user_id: data.user.id,
    p_bootstrap_admin: isBootstrapAdmin(email),
  });

  if (provisionError) {
    if (provisionError.code === "42501") throw new HttpError(403, "Your account does not have access.");
    throw new HttpError(503, "Account setup failed.");
  }

  const profile = await profileByIdentity(db, email);
  if (!profile) throw new HttpError(404, "User profile not found.");

  // The SSR client owns session cookies and refresh; do not duplicate bearer tokens.
  return profile;
}

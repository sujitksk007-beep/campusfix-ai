import "server-only";
import { auth, currentUser } from "@clerk/nextjs/server";
import { createServiceClient } from "./supabase-server";
import { HttpError } from "./http";
import type { Profile } from "./types";
import { AccountSyncError, databaseSyncError } from "./account-sync-error";

export async function clerkContext() {
  const session = await auth();
  if (!session.userId) throw new HttpError(401, "Sign in to continue.");
  const issuer = session.sessionClaims?.iss;
  if (!issuer) throw new HttpError(401, "The sign-in session is invalid.");
  const db = createServiceClient();
  const { data, error } = await db.from("profiles").select("id,email,full_name,role,department,phone,active,call_enabled,session_invalid_before,staff_hostels(hostel_id)")
    .eq("clerk_user_id", session.userId).eq("clerk_issuer", issuer).maybeSingle();
  if (error) throw new HttpError(503, "The account database is unavailable or needs the latest migrations.");
  if (!data) throw new HttpError(403, "Complete account setup by signing in again.");
  if (!data.active) throw new HttpError(403, "Your account is inactive. Contact the administrator.");
  if ((session.sessionClaims?.iat ?? 0) < (data.session_invalid_before ?? 0)) throw new HttpError(401, "This session was revoked. Sign out and sign in again.");
  return { profile: data as Profile, db, user: { id: session.userId } };
}

/** Called after sign-in, not on every API read. Provider metadata cannot grant roles. */
export async function syncClerkProfile() {
  const session = await auth();
  if (!session.userId || !session.sessionClaims?.iss) throw new HttpError(401, "Sign in to continue.");
  let db;
  try { db = createServiceClient(); }
  catch { throw new AccountSyncError("ACCOUNT_CONFIGURATION", "Account setup is not configured. Share the reference below with the administrator.", false, "configuration"); }
  const findProfile = async () => {
    const { data, error } = await db.from("profiles").select("id,email,full_name,role,department,phone,active,call_enabled,session_invalid_before,staff_hostels(hostel_id)")
      .eq("clerk_user_id", session.userId!).eq("clerk_issuer", session.sessionClaims!.iss).maybeSingle();
    if (error) throw databaseSyncError(error, "profile_lookup");
    if (data && !data.active) throw new HttpError(403, "Your account is inactive. Contact the administrator.");
    if (data && (session.sessionClaims?.iat ?? 0) < (data.session_invalid_before ?? 0)) throw new HttpError(401, "This session was revoked. Sign out and sign in again.");
    return data as Profile | null;
  };
  const existing = await findProfile();
  if (existing) return existing;
  let user;
  try { user = await currentUser(); }
  catch { throw new AccountSyncError("IDENTITY_UNAVAILABLE", "The identity provider is unavailable. Please retry account setup.", true, "identity_lookup"); }
  const email = user?.emailAddresses.find(item => item.id === user.primaryEmailAddressId);
  if (!user || user.id !== session.userId || email?.verification?.status !== "verified") throw new HttpError(403, "Verify your primary email before continuing.");
  const address = email.emailAddress.toLowerCase();
  const { error } = await db.rpc("provision_clerk_profile", {
    p_subject: user.id, p_issuer: session.sessionClaims.iss, p_email: address,
    p_name: [user.firstName, user.lastName].filter(Boolean).join(" ").slice(0, 120) || address.split("@")[0],
    p_bootstrap_admin: false,
  });
  if (error) throw databaseSyncError(error, "profile_provision");
  const profile = await findProfile();
  if (!profile) throw new AccountSyncError("PROFILE_NOT_READY", "Your account could not be loaded after setup. Please retry.", true, "profile_readback");
  return profile;
}

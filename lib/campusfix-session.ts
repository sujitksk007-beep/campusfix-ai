import "server-only";
import { auth } from "@/auth";
import { lookupLogin, withIdentity } from "@/lib/database";
import { HttpError } from "@/lib/http";
import type { Profile, Role } from "@/lib/types";

export async function currentCampusContext(allowedRoles?: Role[]) {
  const session = await auth();
  const user = session?.user;
  if (!user?.id || !user.username || !user.role) throw new HttpError(401, "Sign in to continue.");
  const identity = await lookupLogin(user.username);
  if (!identity || identity.id !== user.id || identity.account_status !== "ACTIVE" || identity.session_version !== user.sessionVersion || identity.role !== user.role) {
    throw new HttpError(401, "This session has expired. Sign in again.");
  }
  if (allowedRoles && !allowedRoles.includes(identity.role)) throw new HttpError(403, "You do not have permission to perform this action.");
  const row = await withIdentity(identity, async client => (await client.query<Profile & { hostel_ids: string[] }>(
    "select p.id,p.username,null::text email,p.full_name,p.role,p.department,p.phone,(p.account_status='ACTIVE') active,p.call_enabled,coalesce(array_agg(sh.hostel_id) filter(where sh.hostel_id is not null),'{}') hostel_ids from app.profiles p left join app.staff_hostels sh on sh.profile_id=p.id where p.id=$1 group by p.id",
    [identity.id],
  )).rows[0]);
  if (!row) throw new HttpError(401, "This session has expired. Sign in again.");
  const profile: Profile = { ...row, staff_hostels: row.hostel_ids.map(hostel_id => ({ hostel_id })) };
  return { identity, profile };
}

export async function currentCampusProfile(allowedRoles?: Role[]): Promise<Profile> {
  return (await currentCampusContext(allowedRoles)).profile;
}

export async function getCurrentUser(): Promise<Profile> {
  return currentCampusProfile();
}

export async function requireAuthenticatedUser() {
  return currentCampusContext();
}

export async function requireStudent() {
  return currentCampusContext(["student"]);
}

export async function requireStaff() {
  return currentCampusContext(["staff"]);
}

export async function requireAdmin() {
  return currentCampusContext(["admin"]);
}

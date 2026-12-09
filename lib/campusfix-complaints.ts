import type { DbIdentity } from "./database";
import { withIdentity } from "./database";
import { HttpError } from "./http";
import { parseComplaintQuery, STATUS_GROUPS, type ComplaintPage } from "./complaint-list";
import { ALL_DEPARTMENTS } from "./priority";
import { textField, uuidField } from "./validation";
import type { Profile } from "./types";

export async function listCampusComplaints(identity: DbIdentity, profile: Profile, url: string): Promise<ComplaintPage> {
  const { limit, filter, cursor, scope } = parseComplaintQuery(url);
  const params = new URL(url).searchParams;
  const snapshot = cursor?.snapshot ?? new Date().toISOString();
  const values: unknown[] = [snapshot];
  const clauses = ["created_at <= $1::timestamptz"];
  const add = (clause: (index: number) => string, value: unknown) => {
    values.push(value);
    clauses.push(clause(values.length));
  };

  if (filter !== "all") add(index => `status = ANY($${index}::text[])`, STATUS_GROUPS[filter as keyof typeof STATUS_GROUPS]);
  if (profile.role === "student") add(index => `reporter_id = $${index}::uuid`, identity.id);
  if (profile.role === "staff") {
    if (!profile.department) return { complaints: [], next_cursor: null, snapshot };
    if (profile.department !== ALL_DEPARTMENTS) {
      add(index => `department = $${index}`, profile.department);
    }
    const hostels = (profile.staff_hostels ?? []).map(item => uuidField(item.hostel_id, "Hostel"));
    if (hostels.length) add(index => `(hostel_id IS NULL OR hostel_id = ANY($${index}::uuid[]))`, hostels);
    else clauses.push("hostel_id IS NULL");
  }
  if (cursor) {
    values.push(cursor.at, cursor.id);
    const atIndex = values.length - 1;
    clauses.push(`(created_at < $${atIndex}::timestamptz OR (created_at = $${atIndex}::timestamptz AND id < $${atIndex + 1}::uuid))`);
  }

  for (const [key, column] of [["hostel", "hostel_id"], ["floor", "floor_id"], ["room", "room_id"], ["staff", "assigned_staff_id"]] as const) {
    const value = params.get(key);
    if (value) add(index => `${column} = $${index}::uuid`, uuidField(value, key));
  }
  for (const key of ["category", "priority"] as const) {
    const value = params.get(key);
    if (value) add(index => `${key} = $${index}`, textField(value, key, 1, 80));
  }
  for (const key of ["from", "to"] as const) {
    const value = params.get(key);
    if (value) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(value)) || new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) !== value) throw new HttpError(400, "Invalid date filter.");
      const start = Date.parse(`${value}T00:00:00+05:30`);
      const boundary = key === "from" ? new Date(start).toISOString() : new Date(start + 86_400_000).toISOString();
      add(index => `created_at ${key === "from" ? ">=" : "<"} $${index}::timestamptz`, boundary);
    }
  }

  values.push(limit + 1);
  const rows = await withIdentity(identity, async client => (await client.query(
    `SELECT id,public_id,request_id,reporter_id,title,description,hostel_id,floor_id,room_id,room_number,location,category,department,priority,priority_reason,status,assigned_staff_id,summary,image_path,resolution_image_path,resolution_note,last_actor_id,created_at,updated_at,resolved_at,eta,stacked_count FROM app.complaints WHERE ${clauses.join(" AND ")} ORDER BY created_at DESC,id DESC LIMIT $${values.length}`,
    values,
  )).rows);
  const complaints = rows.slice(0, limit);
  const last = complaints.at(-1);
  const next = rows.length > limit && last ? {
    rank: (cursor?.rank ?? 0) + complaints.length,
    at: last.created_at instanceof Date ? last.created_at.toISOString() : last.created_at,
    id: last.id,
    snapshot,
    filter,
    scope,
    version: 2,
  } : null;
  return {
    complaints: complaints.map(row => ({ ...row, created_at: row.created_at instanceof Date ? row.created_at.toISOString() : row.created_at, updated_at: row.updated_at instanceof Date ? row.updated_at.toISOString() : row.updated_at, resolved_at: row.resolved_at instanceof Date ? row.resolved_at.toISOString() : row.resolved_at })),
    snapshot,
    next_cursor: next ? Buffer.from(JSON.stringify(next)).toString("base64url") : null,
  };
}

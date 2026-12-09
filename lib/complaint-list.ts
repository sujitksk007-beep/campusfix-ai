import type { SupabaseClient } from "@supabase/supabase-js";
import { ALL_DEPARTMENTS } from "./priority";
import type { Complaint, Profile } from "./types";
import { HttpError } from "./http";
import { databaseError, uuidField } from "./validation";

export const LIST_FIELDS = "id,public_id,request_id,reporter_id,title,description,hostel_id,floor_id,room_id,room_number,location_review_required,location,category,department,priority,priority_reason,status,assigned_staff_id,eta,stacked_count,summary,resolution_note,last_actor_id,image_path,created_at,updated_at,resolved_at,queue_rank";
export const STATUS_GROUPS = {
  pending: ["pending_approval"],
  active: ["pending_approval", "approved", "work_started", "in_progress"],
  work: ["approved", "work_started", "in_progress"],
  closed: ["resolved", "verified", "rejected", "duplicate"],
} as const;
type Cursor = { rank: number; at: string; id: string; snapshot: string; filter: string; scope:string;version:number };
export type ComplaintPage = { complaints: Complaint[]; next_cursor: string | null; snapshot: string };

export function parseComplaintQuery(url: string) {
  const params = new URL(url).searchParams;
  const rawLimit = params.get("limit") ?? "20";
  if (!/^\d{1,2}$/.test(rawLimit) || +rawLimit < 1 || +rawLimit > 50) throw new HttpError(400, "Page size must be between 1 and 50.");
  const filter = params.get("status") || "all";
  if (filter !== "all" && !Object.hasOwn(STATUS_GROUPS, filter)) throw new HttpError(400, "Invalid complaint filter.");
  let cursor: Cursor | null = null;
  const scope=JSON.stringify(["hostel","floor","room","staff","category","priority","from","to"].map(k=>params.get(k)||""));
  const encoded = params.get("cursor");
  if (encoded) {
    try {
      if (encoded.length > 1024 || !/^[\w-]+$/.test(encoded)) throw new Error();
      const value = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
      if (!value || value.version!==2 || value.scope!==scope || !Number.isInteger(value.rank) || value.rank < 0 || value.rank > 7 || value.filter !== filter) throw new Error();
      uuidField(value.id);
      for (const key of ["at", "snapshot"]) {
        if (typeof value[key] !== "string" || !/^\d{4}-\d{2}-\d{2}T[\d:.]+(?:Z|\+00:00)$/.test(value[key]) || !Number.isFinite(Date.parse(value[key]))) throw new Error();
      }
      if (Date.parse(value.at) > Date.parse(value.snapshot) || Date.parse(value.snapshot) > Date.now() + 60_000) throw new Error();
      cursor = value;
    } catch { throw new HttpError(400, "This page link is invalid. Refresh the complaint list."); }
  }
  return { limit: +rawLimit, filter, cursor,scope };
}

/** Apply scope inside SQL before LIMIT; the service client never trusts scope from the URL. */
export async function listComplaints(db: SupabaseClient, profile: Profile, url: string): Promise<ComplaintPage> {
  const { limit, filter, cursor,scope } = parseComplaintQuery(url);
  const snapshot = cursor?.snapshot ?? new Date().toISOString();
  let query = db.from("complaints").select(LIST_FIELDS).lte("created_at", snapshot);
  if (profile.role === "student") query = query.eq("reporter_id", profile.id);
  if (profile.role === "staff") {
    if (!profile.department) return { complaints: [], next_cursor: null, snapshot };
    if (profile.department !== ALL_DEPARTMENTS) query = query.eq("department", profile.department);
    const hostels = (profile.staff_hostels ?? []).map(h => uuidField(h.hostel_id));
    query = hostels.length ? query.or(`hostel_id.is.null,hostel_id.in.(${hostels.join(",")})`) : query.is("hostel_id", null);
  }
  if (filter !== "all") query = query.in("status", [...STATUS_GROUPS[filter as keyof typeof STATUS_GROUPS]]);
  if (cursor) {
    query = query.or(`created_at.lt.${cursor.at},and(created_at.eq.${cursor.at},id.lt.${cursor.id})`);
  }
  const params=new URL(url).searchParams;
  for(const [key,column] of [["hostel","hostel_id"],["floor","floor_id"],["room","room_id"],["staff","assigned_staff_id"]])if(params.get(key))query=query.eq(column,uuidField(params.get(key)));
  for(const key of ["category","priority"])if(params.get(key))query=query.eq(key,params.get(key)!);
  for(const key of ["from","to"]){const value=params.get(key);if(value){if(!/^\d{4}-\d{2}-\d{2}$/.test(value)||!Number.isFinite(Date.parse(value)))throw new HttpError(400,"Invalid date filter.");query=key==="from"?query.gte("created_at",value+"T00:00:00+05:30"):query.lt("created_at",new Date(Date.parse(value+"T00:00:00+05:30")+86400000).toISOString());}}
  const { data, error } = await query.order("created_at",{ascending:false}).order("id",{ascending:false}).limit(limit + 1);
  databaseError(error);
  const rows = (data ?? []) as (Complaint & { queue_rank: number })[];
  const complaints = rows.slice(0, limit);
  const last = complaints.at(-1);
  const next = rows.length > limit && last ? { rank: last.queue_rank, at: last.created_at, id: last.id, snapshot, filter,scope,version:2 } : null;
  return { complaints, snapshot, next_cursor: next ? Buffer.from(JSON.stringify(next)).toString("base64url") : null };
}

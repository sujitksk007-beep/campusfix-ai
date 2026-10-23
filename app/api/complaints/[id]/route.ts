import { after, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { assertSameOrigin, errorResponse, HttpError, readJson } from "@/lib/http";
import { allowedTransitions, canReadComplaint } from "@/lib/workflow";
import { databaseError, textField, uuidField } from "@/lib/validation";
import { processCallQueue } from "@/lib/calls";
import { DEPARTMENTS } from "@/lib/priority";
import { cleanupVerifiedEvidence } from "@/lib/attachments";
import type { Complaint, ComplaintStatus, Priority } from "@/lib/types";

type Context = { params: Promise<{ id: string }> };

export async function GET(_req: Request, context: Context) {
  try {
    const { profile, readDb: db } = await requireUser();
    const id = uuidField((await context.params).id);
    const { data, error } = await db.from("complaints").select("*").eq("id", id).maybeSingle();
    databaseError(error);
    const complaint = data as Complaint | null;
    if (!complaint || !canReadComplaint(profile, complaint)) throw new HttpError(404, "Complaint not found.");
    const updatesPromise = db.from("complaint_updates").select("*").eq("complaint_id", id).order("created_at");
    const callsPromise = profile.role !== "student"
      ? (profile.role === "staff"
          ? db.from("call_jobs").select("id,recipient_id,status,attempts,last_error,created_at,updated_at").eq("complaint_id", id).eq("recipient_id", profile.id).order("created_at")
          : db.from("call_jobs").select("id,recipient_id,status,attempts,last_error,created_at,updated_at").eq("complaint_id", id).order("created_at"))
      : Promise.resolve({ data: [], error: null });
    const imagePromise = complaint.image_path
      ? db.storage.from("complaint-evidence").createSignedUrl(complaint.image_path, 300)
      : Promise.resolve({ data: null, error: null });

    const [updatesResult, callsResult, signedResult] = await Promise.all([updatesPromise, callsPromise, imagePromise]);
    databaseError(updatesResult.error);
    databaseError(callsResult.error);
    databaseError(signedResult.error);

    const updates = updatesResult.data ?? [];
    const callJobs = callsResult.data ?? [];
    const imageUrl = signedResult.data?.signedUrl ?? null;

    return NextResponse.json({ complaint, updates, call_jobs: callJobs, image_url: imageUrl }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return errorResponse(error); }
}

export async function PATCH(req: Request, context: Context) {
  try {
    assertSameOrigin(req);
    const { profile, db } = await requireUser();
    const id = uuidField((await context.params).id);
    const body = await readJson(req);
    const { data, error } = await db.from("complaints").select("*").eq("id", id).maybeSingle();
    databaseError(error);
    const complaint = data as Complaint | null;
    if (!complaint || !canReadComplaint(profile, complaint)) throw new HttpError(404, "Complaint not found.");
    const patch: Record<string, unknown> = { last_actor_id: profile.id, updated_at: new Date().toISOString() };
    if (body.status !== undefined) {
      if (!allowedTransitions(profile, complaint).includes(body.status as ComplaintStatus)) throw new HttpError(409, "This status change is not allowed. Refresh the complaint and try again.");
      patch.status = body.status;
      if (body.status === "resolved") {
        patch.resolution_note = textField(body.resolution_note ?? body.note, "Resolution note", 10, 2000);
        patch.resolved_at = new Date().toISOString();
      } else if (body.status === "pending_approval") {
        patch.resolution_note = textField(body.note, "Reopen reason", 10, 2000);
        patch.resolved_at = null;
      } else if (body.status === "rejected" || body.status === "duplicate") {
        patch.resolution_note = textField(body.note, "Reason", 5, 2000);
        patch.resolved_at = new Date().toISOString();
      } else if (body.status === "in_progress") {
        if (body.eta) {
          if (typeof body.eta !== "string" || !Number.isFinite(Date.parse(body.eta))) throw new HttpError(400, "Enter a valid ETA.");
          patch.eta = new Date(body.eta).toISOString();
        }
        if (body.note) patch.resolution_note = textField(body.note, "Progress note", 5, 2000);
      }
    }
    if (body.priority !== undefined || body.assigned_staff_id !== undefined || body.department !== undefined) {
      if (profile.role !== "admin") throw new HttpError(403, "Only an administrator can change priority, routing or assignment.");
      if (body.department !== undefined) {
        if (!(DEPARTMENTS as readonly unknown[]).includes(body.department)) throw new HttpError(400, "Select a valid department.");
        patch.department = body.department;
        patch.priority_reason = `Administrator routing review: ${textField(body.note, "Routing reason", 10, 1000)}`;
        if (body.department !== complaint.department) patch.assigned_staff_id = null;
      }
      if (body.priority !== undefined) {
        if (!["low", "medium", "high", "critical"].includes(body.priority as Priority)) throw new HttpError(400, "Invalid priority.");
        patch.priority = body.priority;
        patch.priority_reason = `Administrator review: ${textField(body.note, "Priority reason", 10, 1000)}`;
      }
      if (body.assigned_staff_id !== undefined) {
        if (body.assigned_staff_id === null || body.assigned_staff_id === "") patch.assigned_staff_id = null;
        else {
          const staffId = uuidField(body.assigned_staff_id, "Staff ID");
          const { data: staff, error: staffError } = await db.from("profiles").select("id,role,department,active,staff_hostels(hostel_id)").eq("id", staffId).maybeSingle();
          databaseError(staffError);
          if (!staff?.active || staff.role !== "staff") throw new HttpError(400, "Select active staff.");
          
          if (staff.department !== (patch.department ?? complaint.department)) {
            throw new HttpError(400, "Choose staff from the responsible department, or reroute the complaint with a reason.");
          }
          if (complaint.hostel_id && !staff.staff_hostels?.some((mapping: { hostel_id: string }) => mapping.hostel_id === complaint.hostel_id)) {
            throw new HttpError(400, "Choose staff assigned to this hostel.");
          }
          patch.assigned_staff_id = staffId;
        }
      }
    }
    if (patch.status === "approved" && !(patch.assigned_staff_id ?? complaint.assigned_staff_id)) {
      throw new HttpError(400, "Assign active staff before approving the complaint.");
    }
    if (Object.keys(patch).length === 2) throw new HttpError(400, "Choose a status, priority or assignment to update.");
    const { data: updated, error: updateError } = await db.from("complaints").update(patch).eq("id", id).eq("updated_at", complaint.updated_at).select("*").maybeSingle();
    databaseError(updateError);
    if (!updated) throw new HttpError(409, "Someone updated this complaint. Refresh before saving again.");
    after(async () => { 
      try { 
        await processCallQueue(db, 10);
        await cleanupVerifiedEvidence(db);
        
        const { processMessageQueue } = await import("@/lib/whatsapp");
        await processMessageQueue(db);
      } catch (err) { 
        console.error("Async job deferred:", err); 
      } 
    });
    return NextResponse.json({ complaint: updated });
  } catch (error) { return errorResponse(error); }
}

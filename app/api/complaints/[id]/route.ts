import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { currentCampusContext } from "@/lib/campusfix-session";
import { withIdentity } from "@/lib/database";
import { assertSameOrigin, errorResponse, HttpError, readJson } from "@/lib/http";
import { allowedTransitions, canReadComplaint } from "@/lib/workflow";
import { textField, uuidField } from "@/lib/validation";
import { ALL_DEPARTMENTS, DEPARTMENTS } from "@/lib/priority";
import type { Complaint, ComplaintStatus, Priority } from "@/lib/types";

type Context = { params: Promise<{ id: string }> };

function buildUpdateNote(
  previous: Complaint,
  updated: Complaint,
  rawNote: unknown,
): string {
  if (typeof rawNote === "string" && rawNote.trim()) {
    return rawNote.trim().slice(0, 2000);
  }
  if (updated.resolution_note && updated.status !== previous.status) {
    return updated.resolution_note;
  }
  if (updated.status !== previous.status) {
    switch (updated.status) {
      case "approved":
        return "Approved and assigned to staff.";
      case "work_started":
        return "Staff started working on this issue.";
      case "in_progress":
        return updated.eta ? `Work in progress. ETA: ${updated.eta}` : "Work in progress.";
      case "resolved":
        return updated.resolution_note || "Issue marked as resolved.";
      case "verified":
        return "Resolution verified by reporter.";
      case "pending_approval":
        return "Complaint reopened for review.";
      default:
        return `Status changed to ${updated.status}.`;
    }
  }
  if (updated.department !== previous.department) {
    return `Rerouted to ${updated.department}.`;
  }
  if (updated.priority !== previous.priority) {
    return `Priority updated to ${updated.priority}.`;
  }
  if (updated.assigned_staff_id !== previous.assigned_staff_id) {
    return updated.assigned_staff_id ? "Assigned staff updated." : "Staff assignment cleared.";
  }
  return "Complaint details updated.";
}

export async function GET(_req: Request, context: Context) {
  try {
    const { identity, profile } = await currentCampusContext();
    const id = uuidField((await context.params).id);
    const result = await withIdentity(identity, async client => {
      const complaint = await client.query<Complaint>("SELECT * FROM app.complaints WHERE id=$1", [id]);
      if (!complaint.rowCount) return null;
      const updates = await client.query(
        "SELECT id,complaint_id,actor_id,status,note,created_at FROM app.complaint_updates WHERE complaint_id=$1 ORDER BY created_at,id",
        [id],
      );
      const calls =
        profile.role === "student"
          ? { rows: [] }
          : await client.query(
              `SELECT id,recipient_id,status,attempts,last_error,created_at,updated_at FROM app.call_jobs WHERE complaint_id=$1${
                profile.role === "staff" ? " AND recipient_id=$2" : ""
              } ORDER BY created_at`,
              profile.role === "staff" ? [id, profile.id] : [id],
            );
      return { complaint: complaint.rows[0], updates: updates.rows, calls: calls.rows };
    });
    const complaint = result?.complaint ?? null;
    if (!complaint || !canReadComplaint(profile, complaint)) throw new HttpError(404, "Complaint not found.");
    return NextResponse.json(
      {
        complaint,
        updates: result?.updates ?? [],
        call_jobs: result?.calls ?? [],
        image_url: complaint.image_path ? `/api/complaints/${id}/photo/file` : null,
        resolution_image_url: complaint.resolution_image_path ? `/api/complaints/${id}/photo/file?kind=resolution` : null,
      },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PATCH(req: Request, context: Context) {
  try {
    assertSameOrigin(req);
    const { identity, profile } = await currentCampusContext();
    const id = uuidField((await context.params).id);
    const body = await readJson(req);

    const updated = await withIdentity(identity, async client => {
      const existingResult = await client.query<Complaint & { updated_at_exact?: string }>(
        "SELECT *, updated_at::text AS updated_at_exact FROM app.complaints WHERE id=$1",
        [id],
      );
      const complaint = existingResult.rows[0] ?? null;
      if (!complaint || !canReadComplaint(profile, complaint)) {
        throw new HttpError(404, "Complaint not found.");
      }

      const patch: Record<string, unknown> = { last_actor_id: profile.id };

      if (body.status !== undefined) {
        if (!allowedTransitions(profile, complaint).includes(body.status as ComplaintStatus)) {
          throw new HttpError(409, "This status change is not allowed. Refresh the complaint and try again.");
        }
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
            if (typeof body.eta !== "string" || !Number.isFinite(Date.parse(body.eta))) {
              throw new HttpError(400, "Enter a valid ETA.");
            }
            patch.eta = new Date(body.eta).toISOString();
          }
          if (body.note) patch.resolution_note = textField(body.note, "Progress note", 5, 2000);
        }
      }

      let resolutionImagePath: string | null = null;
      if (body.resolution_image_path !== undefined && body.resolution_image_path !== null && body.resolution_image_path !== "") {
        if (profile.role !== "staff" && profile.role !== "admin") {
          throw new HttpError(403, "Only staff or administrators can attach resolution photos.");
        }
        resolutionImagePath = textField(body.resolution_image_path, "Resolution photo path", 1, 240);
        const photo = await client.query(
          "SELECT id FROM app.complaint_attachments WHERE owner_id=$1 AND storage_path=$2 AND state='uploaded' AND complaint_id IS NULL",
          [profile.id, resolutionImagePath],
        );
        if (!photo.rowCount) {
          throw new HttpError(400, "Upload the resolution photo again before submitting.");
        }
        patch.resolution_image_path = resolutionImagePath;
      }

      if (body.priority !== undefined || body.assigned_staff_id !== undefined || body.department !== undefined) {
        if (profile.role !== "admin") {
          throw new HttpError(403, "Only an administrator can change priority, routing or assignment.");
        }
        if (body.department !== undefined) {
          if (!(DEPARTMENTS as readonly unknown[]).includes(body.department)) {
            throw new HttpError(400, "Select a valid department.");
          }
          patch.department = body.department;
          patch.priority_reason = `Administrator routing review: ${textField(body.note, "Routing reason", 10, 1000)}`;
          if (body.department !== complaint.department) patch.assigned_staff_id = null;
        }
        if (body.priority !== undefined) {
          if (!["low", "medium", "high", "critical"].includes(body.priority as Priority)) {
            throw new HttpError(400, "Invalid priority.");
          }
          patch.priority = body.priority;
          patch.priority_reason = `Administrator review: ${textField(body.note, "Priority reason", 10, 1000)}`;
        }
        if (body.assigned_staff_id !== undefined) {
          if (body.assigned_staff_id === null || body.assigned_staff_id === "") {
            patch.assigned_staff_id = null;
          } else {
            const staffId = uuidField(body.assigned_staff_id, "Staff ID");
            const staffRow = (
              await client.query<{
                id: string;
                role: string;
                department: string | null;
                active: boolean;
                hostel_ids?: string[] | null;
                staff_hostels?: { hostel_id: string }[];
              }>(
                `SELECT p.id, p.role, p.department, (p.account_status='ACTIVE') AS active,
                   coalesce(array_agg(sh.hostel_id) FILTER (WHERE sh.hostel_id IS NOT NULL), '{}') AS hostel_ids
                 FROM app.profiles p
                 LEFT JOIN app.staff_hostels sh ON sh.profile_id = p.id
                 WHERE p.id=$1
                 GROUP BY p.id`,
                [staffId],
              )
            ).rows[0];
            const hostelIds = staffRow?.hostel_ids ?? staffRow?.staff_hostels?.map(item => item.hostel_id) ?? [];
            if (!staffRow?.active || staffRow.role !== "staff") {
              throw new HttpError(400, "Select active staff.");
            }
            if (staffRow.department !== ALL_DEPARTMENTS && staffRow.department !== (patch.department ?? complaint.department)) {
              throw new HttpError(
                400,
                "Choose staff from the responsible department, or reroute the complaint with a reason.",
              );
            }
            if (complaint.hostel_id && !hostelIds.includes(complaint.hostel_id)) {
              throw new HttpError(400, "Choose staff assigned to this hostel.");
            }
            patch.assigned_staff_id = staffId;
          }
        }
      }

      if (patch.status === "approved" && !(patch.assigned_staff_id ?? complaint.assigned_staff_id)) {
        throw new HttpError(400, "Assign active staff before approving the complaint.");
      }
      if (Object.keys(patch).length === 1) {
        throw new HttpError(400, "Choose a status, priority or assignment to update.");
      }

      const entries = Object.entries(patch);
      const rawUpdatedAt: unknown = complaint.updated_at;
      const versionToken =
        complaint.updated_at_exact ??
        (rawUpdatedAt instanceof Date ? rawUpdatedAt.toISOString() : String(rawUpdatedAt));
      const values: unknown[] = [id, versionToken];
      const setClauses = entries.map(([column, value]) => {
        values.push(value);
        return `${column} = $${values.length}`;
      });
      setClauses.push("updated_at = now()");

      const updateResult = await client.query<Complaint>(
        `UPDATE app.complaints SET ${setClauses.join(", ")} WHERE id = $1 AND updated_at = $2::timestamptz RETURNING *`,
        values,
      );
      const saved = updateResult.rows[0] ?? null;
      if (!saved) {
        throw new HttpError(409, "Someone updated this complaint. Refresh before saving again.");
      }

      if (resolutionImagePath) {
        await client.query(
          "UPDATE app.complaint_attachments SET complaint_id=$3 WHERE owner_id=$1 AND storage_path=$2 AND complaint_id IS NULL",
          [profile.id, resolutionImagePath, saved.id],
        );
      }

      const timelineNote = buildUpdateNote(complaint, saved, body.note ?? body.resolution_note);
      await client.query(
        "INSERT INTO app.complaint_updates(id,complaint_id,actor_id,status,note,created_at) VALUES($1,$2,$3,$4,$5,now())",
        [randomUUID(), saved.id, profile.id, saved.status, timelineNote],
      );

      if ("assigned_staff_id" in patch && saved.assigned_staff_id !== complaint.assigned_staff_id) {
        await client.query(
          "UPDATE app.complaint_assignments SET ended_at=now() WHERE complaint_id=$1 AND ended_at IS NULL",
          [saved.id],
        );
        if (saved.assigned_staff_id) {
          await client.query(
            "INSERT INTO app.complaint_assignments(id,complaint_id,staff_id,assigned_by,assigned_at) VALUES($1,$2,$3,$4,now())",
            [randomUUID(), saved.id, saved.assigned_staff_id, profile.id],
          );
        }
      }

      if (saved.status !== complaint.status) {
        await client.query(
          "INSERT INTO app.notifications(id,user_id,complaint_id,title,body,is_read,created_at) VALUES($1,$2,$3,$4,$5,false,now())",
          [
            randomUUID(),
            saved.reporter_id,
            saved.id,
            `Complaint ${saved.public_id}: ${saved.status.replaceAll("_", " ")}`,
            timelineNote,
          ],
        );
        if (saved.status === "approved" && saved.assigned_staff_id && profile.role === "admin") {
          await client.query(
            "INSERT INTO app.notifications(id,user_id,complaint_id,title,body,is_read,created_at) VALUES($1,$2,$3,$4,$5,false,now())",
            [
              randomUUID(),
              saved.assigned_staff_id,
              saved.id,
              `New assignment: ${saved.title}`,
              `${saved.location} · Priority: ${saved.priority}`,
            ],
          );
        }
      }

      return saved;
    });

    return NextResponse.json({ complaint: updated }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return errorResponse(error);
  }
}

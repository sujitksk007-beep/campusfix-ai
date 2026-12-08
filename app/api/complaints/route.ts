import { NextResponse } from "next/server";
import { currentCampusContext } from "@/lib/campusfix-session";
import { withIdentity } from "@/lib/database";
import { assertSameOrigin, errorResponse, HttpError, readJson } from "@/lib/http";
import { classifyComplaint } from "@/lib/priority";
import { listCampusComplaints } from "@/lib/campusfix-complaints";
import { textField, uuidField } from "@/lib/validation";
import { randomUUID } from "node:crypto";


export async function GET(request: Request) {
  try {
    const { requireAuthenticatedUser } = await import("@/lib/campusfix-session");
    const { identity, profile } = await requireAuthenticatedUser();
    const page = await listCampusComplaints(identity, profile, request.url);
    return NextResponse.json(page, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return errorResponse(error); }
}

export async function POST(req: Request) {
  try {
    assertSameOrigin(req);
    const { identity, profile } = await currentCampusContext(["student"]);
    const body = await readJson(req);
    const requestId = body.request_id ? uuidField(body.request_id, "Request ID") : randomUUID();
    const previous = await withIdentity(identity, client => client.query("SELECT * FROM app.complaints WHERE reporter_id=$1 AND request_id=$2", [profile.id, requestId]));
    if (previous.rowCount) return NextResponse.json({ complaint: previous.rows[0] }, { headers: { "Cache-Control": "no-store" } });
    const title = textField(body.title, "Title", 4, 160);
    const description = textField(body.description, "Description", 10, 4000);
    const hostelValue = body.hostel_id ?? body.building;
    if (hostelValue === undefined || hostelValue === null || hostelValue === "") throw new HttpError(400, "Hostel selection is required. Please select a valid hostel.");
    const hostelId = uuidField(hostelValue, "Hostel");
    const floorId = uuidField(body.floor_id, "Floor");
    const suppliedRoomId = body.room_id === undefined || body.room_id === null || body.room_id === "" ? null : uuidField(body.room_id, "Room");
    const rawRoomNumber = typeof body.room_number === "string" ? body.room_number.trim() : body.room_number;
    const roomNumber = rawRoomNumber === undefined || rawRoomNumber === null || rawRoomNumber === "" ? null : textField(rawRoomNumber, "Room number", 1, 80);
    const imagePath = body.image_path ? textField(body.image_path, "Photo path", 1, 240) : null;
    const analysis = classifyComplaint({ title, description });
    const classification = { ...analysis };
    const categoryDepartments: Record<string, typeof classification.department> = {
      "Electrical Maintenance":"Electrical Maintenance","Plumbing / Water Issues":"Civil Maintenance",
      "Wi-Fi / Connectivity":"IT Services","Housekeeping":"Housekeeping","Security":"Campus Security",
      "Civil / Structural":"Civil Maintenance","Campus Administration":"General Administration","Other":"General Administration",
    };
    if(body.category!==undefined){
      const selected=textField(body.category,"Category",1,80);
      if(!Object.hasOwn(categoryDepartments,selected))throw new HttpError(400,"Choose a supported problem category.");
      // A useful fallback for vague descriptions; explicit danger/asset detection keeps its routing.
      if(classification.category==="General request"&&selected!=="Other"){
        classification.category=selected;classification.department=categoryDepartments[selected];
      }
    }

    const complaint = await withIdentity(identity, async client => {
      const existing = await client.query("SELECT * FROM app.complaints WHERE reporter_id=$1 AND request_id=$2", [profile.id, requestId]);
      if (existing.rowCount) return { complaint: existing.rows[0], created: false };
      const hostel = await client.query("SELECT id,name FROM app.hostels WHERE id=$1 AND active", [hostelId]);
      if (!hostel.rowCount) throw new HttpError(400, "Choose an active hostel.");
      const floor = await client.query("SELECT id,label FROM app.hostel_floors WHERE id=$1 AND hostel_id=$2", [floorId, hostelId]);
      if (!floor.rowCount) throw new HttpError(400, "Choose a valid floor in the selected hostel.");
      let room: { id: string; room: string; block: string; floor: string } | null = null;
      if (suppliedRoomId) {
        const selected = await client.query("SELECT id,room,block,floor FROM app.hostel_rooms WHERE id=$1 AND hostel_id=$2 AND floor_id=$3 AND active", [suppliedRoomId, hostelId, floorId]);
        if (!selected.rowCount) throw new HttpError(400, "Choose a valid room on the selected floor.");
        room = selected.rows[0];
      } else if (roomNumber) {
        const match = await client.query("SELECT id,room,block,floor FROM app.hostel_rooms WHERE hostel_id=$1 AND floor_id=$2 AND lower(room)=lower($3) AND active LIMIT 1", [hostelId, floorId, roomNumber]);
        if (match.rowCount) room = match.rows[0];
      }
      const count = await client.query("SELECT count(*)::int AS count FROM app.complaints WHERE reporter_id=$1 AND created_at>=now()-interval '10 minutes'", [profile.id]);
      if (Number(count.rows[0]?.count ?? 0) >= 3) throw new HttpError(429, "You can submit up to three reports every ten minutes. Please wait before submitting another.");
      if (imagePath) {
        const photo = await client.query("SELECT id FROM app.complaint_attachments WHERE owner_id=$1 AND storage_path=$2 AND state='uploaded' AND complaint_id IS NULL", [profile.id, imagePath]);
        if (!photo.rowCount) throw new HttpError(400, "Upload the photo again before submitting.");
      }
      const location = textField([hostel.rows[0].name, floor.rows[0].label, room ? `${room.block} · ${room.floor} · Room ${room.room}` : roomNumber ? `Room ${roomNumber}` : null].filter(Boolean).join(" · ").slice(0, 240), "Hostel and location together", 2, 240);
      const publicId = `CF-${new Date().getFullYear()}-${randomUUID().slice(0, 8).toUpperCase()}`;
      const inserted = await client.query(`INSERT INTO app.complaints(
        id,public_id,request_id,reporter_id,title,description,hostel_id,floor_id,room_id,room_number,location,
        category,department,priority,priority_reason,status,summary,image_path,last_actor_id,created_at,updated_at,location_review_required
      ) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,'pending_approval',$16,$17,$4,now(),now(),false)
      ON CONFLICT(reporter_id,request_id) DO NOTHING RETURNING *`, [randomUUID(), publicId, requestId, profile.id, title, description, hostelId, floorId, room?.id ?? null, room?.room ?? roomNumber, location, classification.category, classification.department, classification.priority, classification.priority_reason, classification.summary, imagePath]);
      let saved = inserted.rows[0];
      if (!saved) saved = (await client.query("SELECT * FROM app.complaints WHERE reporter_id=$1 AND request_id=$2", [profile.id, requestId])).rows[0];
      if (!saved) throw new HttpError(503, "The report could not be saved. Retry with the same form open.");
      if (imagePath) await client.query("UPDATE app.complaint_attachments SET complaint_id=$3 WHERE owner_id=$1 AND storage_path=$2 AND complaint_id IS NULL", [profile.id, imagePath, saved.id]);
      return { complaint: saved, created: Boolean(inserted.rowCount) };
    });
    return NextResponse.json({ complaint: complaint.complaint }, { status: complaint.created ? 201 : 200, headers: { "Cache-Control": "no-store" } });
  } catch (error) { return errorResponse(error); }
}

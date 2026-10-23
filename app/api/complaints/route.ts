import { after, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { assertSameOrigin, errorResponse, HttpError, readJson } from "@/lib/http";
import { classifyComplaint } from "@/lib/priority";
import { listComplaints } from "@/lib/complaint-list";
import { processCallQueue } from "@/lib/calls";
import { databaseError, textField, uuidField } from "@/lib/validation";
import { issueKey } from "@/lib/issue-key";
import { cleanupVerifiedEvidence } from "@/lib/attachments";


export async function GET(request: Request = new Request("http://localhost/api/complaints")) {
  try {
    const { profile, readDb } = await requireUser();
    const page = await listComplaints(readDb, profile, request.url);
    return NextResponse.json(page, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return errorResponse(error); }
}

export async function POST(req: Request) {
  try {
    assertSameOrigin(req);
    const { profile, db } = await requireUser(["student"]);
    const body = await readJson(req);
    const requestId = body.request_id ? uuidField(body.request_id, "Request ID") : crypto.randomUUID();
    const { data: existing, error: existingError } = await db.from("complaints").select("*").eq("reporter_id", profile.id).eq("request_id", requestId).maybeSingle();
    databaseError(existingError);
    if (existing) return NextResponse.json({ complaint: existing });
    const title = textField(body.title, "Title", 4, 160);
    const description = textField(body.description, "Description", 10, 4000);
    
    // Resolve only an explicitly selected, active hostel.
    let hostelId = body.hostel_id;
    let hostel: { id: string; name: string; active: boolean } | null = null;

    if (hostelId && typeof hostelId === "string" && hostelId.length > 20) {
      const { data } = await db.from("hostels").select("id,name,active").eq("id", hostelId).maybeSingle();
      hostel = data;
    }

    if (!hostel && (body.building || body.hostel_id || body.hostel_name)) {
      const searchName = String(body.building || body.hostel_name || body.hostel_id).trim();
      const { data } = await db.from("hostels").select("id,name,active").ilike("name", searchName).maybeSingle();
      hostel = data;
    }

    if (!hostel || !hostel.active) {
      throw new HttpError(400, "Hostel selection is required. Please select a valid hostel.");
    }

    hostelId = hostel.id;
    const floorId=uuidField(body.floor_id,"Floor"),roomId=uuidField(body.room_id,"Room");
    const roomResult=await db.from("hostel_rooms").select("id,room,block,floor,floor_id,active").eq("id",roomId).eq("hostel_id",hostelId).eq("floor_id",floorId).eq("active",true).maybeSingle();
    databaseError(roomResult.error);
    if(!roomResult.data)throw new HttpError(400,"Choose a configured room in the selected hostel and floor.");
    const room=roomResult.data;
    const locationDetail = `${room.block} · ${room.floor} · Room ${room.room}`;
    const location = textField(`${hostel.name} · ${locationDetail}`.slice(0, 240), "Hostel and location together", 2, 240);

    const { count, error: rateError } = await db.from("complaints").select("id", { head: true, count: "exact" }).eq("reporter_id", profile.id).gte("created_at", new Date(Date.now() - 600_000).toISOString());
    databaseError(rateError);
    if ((count ?? 0) >= 3) throw new HttpError(429, "You can submit up to three reports every ten minutes. Please wait before submitting another.");
    let imagePath: string | null = null;
    if (body.image_path) {
      imagePath = textField(body.image_path, "Photo path", 1, 240);
      if (!new RegExp(`^${profile.id}/[a-f0-9-]+\\.(jpg|png|webp)$`).test(imagePath)) throw new HttpError(400, "The photo does not belong to your account.");
      const { data: files, error: fileError } = await db.storage.from("complaint-evidence").list(profile.id, { search: imagePath.split("/")[1], limit: 1 });
      databaseError(fileError);
      if (!files?.some(file => `${profile.id}/${file.name}` === imagePath)) throw new HttpError(400, "Upload the photo again before submitting.");
    }
    const analysis = classifyComplaint({ title, description });
    const { source: _source, ...classification } = analysis;
    void _source;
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

    // Every reporter owns a separate record. Admins can mark duplicates after review.
    const { data: complaint, error } = await db.from("complaints").insert({
      ...classification, reporter_id: profile.id, last_actor_id: profile.id,
      request_id: requestId, title, description, hostel_id: hostelId,
      floor_id:floorId,room_id:roomId,
      location, image_path: imagePath,
      issue_key: issueKey(title, description, roomId, floorId, room.block),
      status: "pending_approval", public_id: `CF-${new Date().getFullYear()}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
    }).select("*").single();

    if (error?.code === "23505") {
      const { data: retried } = await db.from("complaints").select("*").eq("reporter_id", profile.id).eq("request_id", requestId).maybeSingle();
      if (retried) return NextResponse.json({ complaint: retried });
    }
    databaseError(error);

    // Database triggers atomically create scoped notifications and delivery jobs.

    after(async () => {
      try {
        await processCallQueue(db, 10);
        await cleanupVerifiedEvidence(db);
        const { processMessageQueue } = await import("@/lib/whatsapp");
        await processMessageQueue(db);
      } catch (err) {
        console.error("Queue dispatch deferred:", err);
      }
    });
    return NextResponse.json({ complaint }, { status: 201 });
  } catch (error) { return errorResponse(error); }
}

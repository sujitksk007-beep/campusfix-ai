import { randomUUID } from "node:crypto";
import { currentCampusContext } from "@/lib/campusfix-session";
import { withIdentity } from "@/lib/database";
import { assertSameOrigin, errorResponse, HttpError, readJson } from "@/lib/http";
import { booleanField, textField, uuidField } from "@/lib/validation";

export async function GET(request: Request) {
  try {
    const { identity, profile } = await currentCampusContext();
    const params = new URL(request.url).searchParams;
    const hostel = uuidField(params.get("hostel"), "Hostel");
    const page = Number(params.get("page") || 0);
    if (!Number.isSafeInteger(page) || page < 0 || page > 10000) throw new HttpError(400, "Invalid page.");
    const floor = params.get("floor") ? uuidField(params.get("floor"), "Floor") : null;
    const result = await withIdentity(identity, async client => {
      const values: unknown[] = [hostel];
      let where = "hostel_id=$1";
      if (profile.role !== "admin") where += " AND active=true";
      if (floor) { values.push(floor); where += ` AND floor_id=$${values.length}`; }
      const count = await client.query<{ total: string }>(`SELECT count(*)::text total FROM app.hostel_rooms WHERE ${where}`, values);
      const rows = await client.query(
        `SELECT id,hostel_id,floor_id,block,floor,room,active,location_review_required FROM app.hostel_rooms WHERE ${where} ORDER BY block,floor,room LIMIT 100 OFFSET $${values.length + 1}`,
        [...values, page * 100],
      );
      return { rooms: rows.rows, total: Number(count.rows[0]?.total ?? 0) };
    });
    return Response.json(result, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return errorResponse(error); }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const { identity, profile } = await currentCampusContext(["admin"]);
    const body = await readJson(request, 64 * 1024);

    if (body.action === "reassign") {
      const student = uuidField(body.student, "Student");
      const hostel = uuidField(body.hostel, "Hostel");
      await withIdentity(identity, async client => {
        const destination = await client.query("SELECT id FROM app.hostels WHERE id=$1 AND active FOR SHARE", [hostel]);
        if (!destination.rowCount) throw new HttpError(404, "Active hostel not found.");
        const updated = await client.query(
          "UPDATE app.profiles SET hostel_id=$2,updated_at=now() WHERE id=$1 AND role='student' AND account_status='ACTIVE' RETURNING id",
          [student, hostel],
        );
        if (!updated.rowCount) throw new HttpError(404, "Active Student not found.");
        await client.query(
          "INSERT INTO app.account_audit(actor_id,action,target,details) VALUES($1,'reassign_hostel',$2,$3::jsonb)",
          [profile.id, student, JSON.stringify({ hostel })],
        );
      });
      return Response.json({ success: true }, { headers: { "Cache-Control": "no-store" } });
    }

    const hostel = uuidField(body.hostel, "Hostel");
    const floorId = uuidField(body.floor_id, "Floor");
    const block = textField(body.block, "Block", 1, 40);

    if (body.action === "import") {
      if (!Array.isArray(body.rooms) || body.rooms.length < 1 || body.rooms.length > 500) throw new HttpError(400, "Import 1–500 rooms at a time.");
      const rooms = [...new Set(body.rooms.map((room: unknown) => textField(room, "Room", 1, 40)))];
      const result = await withIdentity(identity, async client => {
        const floor = await client.query("SELECT f.label FROM app.hostel_floors f JOIN app.hostels h ON h.id=f.hostel_id WHERE f.id=$1 AND f.hostel_id=$2 AND h.active", [floorId, hostel]);
        if (!floor.rowCount) throw new HttpError(404, "Active hostel floor not found.");
        const inserted = await client.query(`
          INSERT INTO app.hostel_rooms(id,hostel_id,floor_id,block,floor,room,active,location_review_required)
          SELECT gen_random_uuid(),$1,$2,$3,$4,input.room_number,true,false FROM unnest($5::text[]) AS input(room_number)
          ON CONFLICT(hostel_id,block,floor,room) DO NOTHING RETURNING id
        `, [hostel, floorId, block, floor.rows[0].label, rooms]);
        return inserted.rowCount ?? 0;
      });
      return Response.json({ success: true, created: result }, { headers: { "Cache-Control": "no-store" } });
    }

    const roomNumber = textField(body.room, "Room", 1, 40);
    const active = body.active === undefined ? true : booleanField(body.active, "Active");
    const suppliedId = body.id === undefined ? null : uuidField(body.id, "Room");
    const room = await withIdentity(identity, async client => {
      const floor = await client.query("SELECT f.label FROM app.hostel_floors f JOIN app.hostels h ON h.id=f.hostel_id WHERE f.id=$1 AND f.hostel_id=$2 AND h.active", [floorId, hostel]);
      if (!floor.rowCount) throw new HttpError(404, "Active hostel floor not found.");
      const saved = suppliedId
        ? await client.query(`UPDATE app.hostel_rooms SET floor_id=$3,block=$4,floor=$5,room=$6,active=$7,location_review_required=false WHERE id=$1 AND hostel_id=$2 RETURNING id,hostel_id,floor_id,block,floor,room,active,location_review_required`, [suppliedId, hostel, floorId, block, floor.rows[0].label, roomNumber, active])
        : await client.query(`INSERT INTO app.hostel_rooms(id,hostel_id,floor_id,block,floor,room,active,location_review_required) VALUES($1,$2,$3,$4,$5,$6,$7,false) RETURNING id,hostel_id,floor_id,block,floor,room,active,location_review_required`, [randomUUID(), hostel, floorId, block, floor.rows[0].label, roomNumber, active]);
      if (!saved.rowCount) throw new HttpError(404, "Room not found in this hostel.");
      await client.query(
        "INSERT INTO app.account_audit(actor_id,action,target,details) VALUES($1,$2,$3,$4::jsonb)",
        [profile.id, suppliedId ? "update_hostel_room" : "create_hostel_room", saved.rows[0].id, JSON.stringify({ hostel, floor_id: floorId, block, room: roomNumber, active })],
      );
      return saved.rows[0];
    });
    return Response.json({ room }, { status: suppliedId ? 200 : 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "23505") return errorResponse(new HttpError(409, "This room already exists in the selected block and floor."));
    return errorResponse(error);
  }
}

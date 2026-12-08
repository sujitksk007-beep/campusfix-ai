import { randomUUID } from "node:crypto";
import { currentCampusContext } from "@/lib/campusfix-session";
import { withIdentity } from "@/lib/database";
import { assertSameOrigin, errorResponse, HttpError, readJson } from "@/lib/http";
import { textField } from "@/lib/validation";

const categories = new Set(["Boys Hostel", "Girls Hostel", "Academic Block", "Staff Quarters"]);

function mapHostelError(error: unknown): never {
  if (error && typeof error === "object" && "code" in error) {
    const code = String(error.code);
    if (code === "23505") throw new HttpError(409, "A hostel with this name already exists.");
    if (code === "P0409") throw new HttpError(409, "Resolve active reports and reassign residents before archiving this hostel.");
  }
  throw error;
}

export async function GET() {
  try {
    const { identity } = await currentCampusContext(["admin"]);
    const hostels = await withIdentity(identity, async client => (await client.query(`
      SELECT h.id,h.name,h.description,h.active,h.floor_numbering,h.created_at,
        (SELECT count(*)::int FROM app.hostel_floors f WHERE f.hostel_id=h.id) AS floor_count,
        (SELECT count(*)::int FROM app.hostel_rooms r WHERE r.hostel_id=h.id) AS room_count,
        COALESCE((SELECT json_agg(json_build_object('id',f.id,'ordinal',f.ordinal,'label',f.label) ORDER BY f.ordinal)
          FROM app.hostel_floors f WHERE f.hostel_id=h.id),'[]'::json) AS floors
      FROM app.hostels h ORDER BY h.name
    `)).rows);
    return Response.json({ hostels }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return errorResponse(error); }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const { identity } = await currentCampusContext(["admin"]);
    const body = await readJson(request, 4096);
    const name = textField(body.name, "Hostel name", 2, 120);
    const category = textField(body.description, "Category", 2, 80);
    if (!categories.has(category)) throw new HttpError(400, "Choose a valid hostel or building category.");
    const numbering = body.floor_numbering;
    if (numbering !== "ground" && numbering !== "one") throw new HttpError(400, "Choose Ground Floor + Floors 1–7 or Floors 1–8.");

    const hostel = await withIdentity(identity, async client => {
      const created = (await client.query(
        "INSERT INTO app.hostels(id,name,description,active,floor_numbering) VALUES($1,$2,$3,true,$4) RETURNING id,name,description,active,floor_numbering,created_at",
        [randomUUID(), name, category, numbering],
      )).rows[0];
      const labels = numbering === "ground"
        ? ["Ground Floor", ...Array.from({ length: 7 }, (_, i) => `Floor ${i + 1}`)]
        : Array.from({ length: 8 }, (_, i) => `Floor ${i + 1}`);
      for (const [ordinal, label] of labels.entries()) {
        await client.query("INSERT INTO app.hostel_floors(id,hostel_id,ordinal,label) VALUES($1,$2,$3,$4)", [randomUUID(), created.id, ordinal, label]);
      }
      return { ...created, floor_count: labels.length, room_count: 0, floors: labels.map((label, ordinal) => ({ ordinal, label })) };
    });
    return Response.json({ hostel }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    try { mapHostelError(error); } catch (mapped) { return errorResponse(mapped); }
  }
}

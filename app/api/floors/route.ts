import { currentCampusContext } from "@/lib/campusfix-session";
import { withIdentity } from "@/lib/database";
import { assertSameOrigin, errorResponse, HttpError, readJson } from "@/lib/http";
import { textField, uuidField } from "@/lib/validation";

export async function GET(request: Request) {
  try {
    const { identity } = await currentCampusContext();
    const hostel = uuidField(new URL(request.url).searchParams.get("hostel"), "Hostel");
    const floors = await withIdentity(identity, async client => (await client.query(
      "SELECT f.id,f.hostel_id,f.ordinal,f.label FROM app.hostel_floors f JOIN app.hostels h ON h.id=f.hostel_id WHERE f.hostel_id=$1 ORDER BY f.ordinal",
      [hostel],
    )).rows);
    return Response.json({ floors }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return errorResponse(error); }
}

export async function PATCH(request: Request) {
  try {
    assertSameOrigin(request);
    const { identity } = await currentCampusContext(["admin"]);
    const body = await readJson(request, 2048);
    const id = uuidField(body.id, "Floor");
    const hostel = uuidField(body.hostel, "Hostel");
    const label = textField(body.label, "Floor label", 1, 40);
    const floor = await withIdentity(identity, async client => (await client.query(
      "UPDATE app.hostel_floors SET label=$3 WHERE id=$1 AND hostel_id=$2 RETURNING id,hostel_id,ordinal,label",
      [id, hostel, label],
    )).rows[0]);
    if (!floor) throw new HttpError(404, "Floor not found for this hostel.");
    return Response.json({ floor }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return errorResponse(error); }
}

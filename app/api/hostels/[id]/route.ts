import { currentCampusContext } from "@/lib/campusfix-session";
import { withIdentity } from "@/lib/database";
import { assertSameOrigin, errorResponse, HttpError, readJson } from "@/lib/http";
import { booleanField, textField, uuidField } from "@/lib/validation";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(request);
    const { identity } = await currentCampusContext(["admin"]);
    const id = uuidField((await context.params).id);
    const body = await readJson(request, 4096);
    const patch: { name?: string; description?: string; active?: boolean } = {};
    if (body.name !== undefined) patch.name = textField(body.name, "Name", 2, 120);
    if (body.description !== undefined) patch.description = textField(body.description, "Category", 2, 80);
    if (body.active !== undefined) patch.active = booleanField(body.active, "Active");
    if (!Object.keys(patch).length) throw new HttpError(400, "Choose a field to update.");
    if (patch.description !== undefined && !["Boys Hostel", "Girls Hostel", "Academic Block", "Staff Quarters"].includes(patch.description)) {
      throw new HttpError(400, "Choose a valid hostel or building category.");
    }

    const hostel = await withIdentity(identity, async client => {
      const current = (await client.query("SELECT id,active FROM app.hostels WHERE id=$1 FOR UPDATE", [id])).rows[0];
      if (!current) throw new HttpError(404, "Hostel not found.");
      if (current.active && patch.active === false) {
        const blockers = await client.query(`
          SELECT EXISTS(SELECT 1 FROM app.complaints WHERE hostel_id=$1 AND status IN ('pending_approval','approved','work_started','in_progress','resolved')) AS active_reports,
            EXISTS(SELECT 1 FROM app.profiles WHERE hostel_id=$1 AND account_status='ACTIVE') AS active_residents
        `, [id]);
        if (blockers.rows[0].active_reports || blockers.rows[0].active_residents) {
          throw new HttpError(409, "Resolve active reports and reassign residents before archiving this hostel.");
        }
      }
      const updated = (await client.query(`
        UPDATE app.hostels SET
          name=COALESCE($2,name), description=COALESCE($3,description), active=COALESCE($4,active)
        WHERE id=$1
        RETURNING id,name,description,active,floor_numbering,created_at
      `, [id, patch.name ?? null, patch.description ?? null, patch.active ?? null])).rows[0];
      return updated;
    });
    return Response.json({ hostel }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "23505") return errorResponse(new HttpError(409, "A hostel with this name already exists."));
    if (error && typeof error === "object" && "code" in error && error.code === "P0409") return errorResponse(new HttpError(409, "Resolve active reports and reassign residents before archiving this hostel."));
    return errorResponse(error);
  }
}

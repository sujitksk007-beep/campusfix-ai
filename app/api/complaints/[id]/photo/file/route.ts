import { currentCampusContext } from "@/lib/campusfix-session";
import { withIdentity } from "@/lib/database";
import { readCampusEvidence } from "@/lib/campusfix-storage";
import { errorResponse, HttpError } from "@/lib/http";
import { uuidField } from "@/lib/validation";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { identity } = await currentCampusContext();
    const id = uuidField((await context.params).id);
    const record = await withIdentity(identity, client => client.query<{ reporter_id: string; image_path: string | null }>("SELECT reporter_id,image_path FROM app.complaints WHERE id=$1", [id]));
    if (!record.rowCount || (identity.role === "student" && record.rows[0].reporter_id !== identity.id)) throw new HttpError(404, "Complaint not found.");
    const path = record.rows[0].image_path;
    if (!path) throw new HttpError(404, "Photo is no longer available.");
    const bytes = await readCampusEvidence(record.rows[0].reporter_id, path);
    if (!bytes) throw new HttpError(404, "Photo is no longer available.");
    return new Response(new Uint8Array(bytes), { headers: { "Content-Type": "image/webp", "Content-Length": String(bytes.byteLength), "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "Content-Disposition": "inline" } });
  } catch (error) { return errorResponse(error); }
}

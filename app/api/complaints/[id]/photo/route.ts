import { currentCampusContext } from "@/lib/campusfix-session";
import { withIdentity } from "@/lib/database";
import { errorResponse, HttpError } from "@/lib/http";
import { uuidField } from "@/lib/validation";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { identity } = await currentCampusContext();
    const id = uuidField((await context.params).id);
    const isResolution = new URL(request.url).searchParams.get("kind") === "resolution";
    const record = await withIdentity(identity, client =>
      client.query<{ image_path: string | null; resolution_image_path: string | null }>(
        "SELECT image_path, resolution_image_path FROM app.complaints WHERE id=$1",
        [id],
      ),
    );
    if (!record.rowCount) throw new HttpError(404, "Complaint not found.");
    const imagePath = isResolution ? record.rows[0].resolution_image_path : record.rows[0].image_path;
    const suffix = isResolution ? "?kind=resolution" : "";
    return Response.json(
      { image_url: imagePath ? `/api/complaints/${id}/photo/file${suffix}` : null },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return errorResponse(error);
  }
}

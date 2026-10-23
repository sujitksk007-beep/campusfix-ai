import { requireUser } from "@/lib/auth";
import { assertSameOrigin, errorResponse, readJson } from "@/lib/http";
import { uuidField, databaseError } from "@/lib/validation";
export async function POST(request: Request) {
  try {
    assertSameOrigin(request); const { db, profile } = await requireUser(["admin"]), body = await readJson(request);
    const { error } = await db.rpc("link_verified_nitp_student", { p_actor: profile.id, p_user: uuidField(body.user_id) });
    databaseError(error);
    return Response.json({ message: "Verified student identity linked. Existing ID and complaints are preserved. Sign in again." });
  } catch (error) { return errorResponse(error); }
}

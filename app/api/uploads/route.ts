import { currentCampusContext } from "@/lib/campusfix-session";
import { withIdentity } from "@/lib/database";
import { saveCampusEvidence, deleteCampusEvidence } from "@/lib/campusfix-storage";
import { storeEvidenceUpload } from "@/lib/evidence-upload";
import { assertSameOrigin, errorResponse, HttpError } from "@/lib/http";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const { identity } = await currentCampusContext(["student"]);
    const savedPath = await storeEvidenceUpload(request, identity, {
      HttpError,
      withIdentity,
      saveCampusEvidence,
      deleteCampusEvidence,
    });
    return Response.json({ path: savedPath }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return errorResponse(error);
  }
}

import { requireUser } from "@/lib/auth";
import { assertSameOrigin, errorResponse } from "@/lib/http";
import { databaseError } from "@/lib/validation";
import { cleanupAbandonedAttachments, cleanupVerifiedEvidence } from "@/lib/attachments";
export async function GET() {
  try { const { db } = await requireUser(["admin"]); const { data, error } = await db.rpc("storage_summary"); databaseError(error); return Response.json(data, { headers: { "Cache-Control": "no-store" } }); }
  catch (error) { return errorResponse(error); }
}
export async function POST(request: Request) {
  try { assertSameOrigin(request); const { db } = await requireUser(["admin"]); return Response.json({ abandoned: await cleanupAbandonedAttachments(db), verified: await cleanupVerifiedEvidence(db) }); }
  catch (error) { return errorResponse(error); }
}

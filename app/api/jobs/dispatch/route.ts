import { constantTimeEqual, processCallQueue } from "@/lib/calls";
import { processMessageQueue } from "@/lib/whatsapp";
import { errorResponse, HttpError } from "@/lib/http";
import { createServiceClient } from "@/lib/supabase-server";
import { cleanupAbandonedAttachments, cleanupVerifiedEvidence } from "@/lib/attachments";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(request: Request) {
  try {
    const secret = process.env.CRON_SECRET;
    if (!secret || secret.length < 32) throw new HttpError(503, "Configure a CRON_SECRET of at least 32 characters.");
    if (!constantTimeEqual(request.headers.get("authorization") ?? "", `Bearer ${secret}`)) throw new HttpError(401, "Unauthorized scheduler request.");
    
    const db = createServiceClient();
    const [callResults, msgResults, uploads, evidence] = await Promise.all([
      processCallQueue(db),
      processMessageQueue(db),
      cleanupAbandonedAttachments(db), cleanupVerifiedEvidence(db)
    ]);
    
    return Response.json({ calls: callResults, messages: msgResults, uploads, evidence }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return errorResponse(error);
  }
}

import { requireUser } from "@/lib/auth";
import { processCallQueue } from "@/lib/calls";
import { assertSameOrigin, errorResponse } from "@/lib/http";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const { db } = await requireUser(["admin"]);
    return Response.json(await processCallQueue(db), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return errorResponse(error);
  }
}

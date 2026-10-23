import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { errorResponse } from "@/lib/http";
import { databaseError } from "@/lib/validation";
export async function GET() {
  try {
    const { readDb } = await requireUser();
    const { data, error } = await readDb.rpc("campusfix_complaint_stats");
    databaseError(error);
    return NextResponse.json({ stats: data }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return errorResponse(error); }
}

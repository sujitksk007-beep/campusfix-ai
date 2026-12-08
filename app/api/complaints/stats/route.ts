import { currentCampusContext } from "@/lib/campusfix-session";
import { withIdentity } from "@/lib/database";
import { errorResponse } from "@/lib/http";
import { NextResponse } from "next/server";

export async function GET() {
  try {
    const { identity } = await currentCampusContext();
    const stats = await withIdentity(identity, async client => (await client.query<{ total: string; pending: string; active: string; resolved: string }>(
      "SELECT count(*) AS total,count(*) FILTER (WHERE status='pending_approval') AS pending,count(*) FILTER (WHERE status IN ('approved','work_started','in_progress')) AS active,count(*) FILTER (WHERE status IN ('resolved','verified')) AS resolved FROM app.complaints",
    )).rows[0]);
    return NextResponse.json({ stats: Object.fromEntries(Object.entries(stats ?? {}).map(([key, value]) => [key, Number(value)])) }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return errorResponse(error); }
}

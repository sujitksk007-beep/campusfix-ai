import { NextResponse } from "next/server";
import { withIdentity } from "@/lib/database";
import { errorResponse } from "@/lib/http";
export async function GET() {
  try {
    const { requireAuthenticatedUser } = await import("@/lib/campusfix-session");
    const { identity } = await requireAuthenticatedUser();
    const result = await withIdentity(identity, client => client.query("select id,name,description,active,created_at from app.hostels where active=true order by name"));
    return NextResponse.json({ hostels: result.rows }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return errorResponse(error);
  }
}

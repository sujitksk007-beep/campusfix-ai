import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { assertSameOrigin, errorResponse, readJson } from "@/lib/http";
import { databaseError, uuidField } from "@/lib/validation";

export async function GET(request: Request) {
  try {
    const { profile, readDb: db } = await requireUser();
    // Use RLS so historical notifications cannot disclose a complaint after access is revoked.
    if (new URL(request.url).searchParams.get("summary") === "1") {
      const { count, error } = await db.from("notifications").select("id", { head: true, count: "exact" }).eq("user_id", profile.id).eq("is_read", false);
      databaseError(error);
      return NextResponse.json({ unread: count ?? 0 }, { headers: { "Cache-Control": "private, no-store" } });
    }
    const { data: notifications, error } = await db.from("notifications").select("*").eq("user_id", profile.id).order("created_at", { ascending: false }).order("id",{ascending:false}).limit(100);
    databaseError(error);
    return NextResponse.json({ notifications }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return errorResponse(error); }
}

export async function PATCH(req: Request) {
  try {
    assertSameOrigin(req);
    const { profile, db } = await requireUser();
    const body = await readJson(req);
    let query = db.from("notifications").update({ is_read: true }).eq("user_id", profile.id);
    if (body.all !== true) query = query.eq("id", uuidField(body.id));
    const { error } = await query;
    databaseError(error);
    return NextResponse.json({ ok: true });
  } catch (error) { return errorResponse(error); }
}

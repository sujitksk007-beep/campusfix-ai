import { NextResponse } from "next/server";
import { requireAuthenticatedUser } from "@/lib/campusfix-session";
import { withIdentity } from "@/lib/database";
import { assertSameOrigin, errorResponse, readJson } from "@/lib/http";
import { uuidField } from "@/lib/validation";

export async function GET(request: Request) {
  try {
    const { identity } = await requireAuthenticatedUser();
    // Use RLS so historical notifications cannot disclose a complaint after access is revoked.
    if (new URL(request.url).searchParams.get("summary") === "1") {
      const result = await withIdentity(identity, client => client.query<{ unread: string }>("select count(*)::text unread from app.notifications where user_id=$1 and is_read=false", [identity.id]));
      return NextResponse.json({ unread: Number(result.rows[0]?.unread ?? 0) }, { headers: { "Cache-Control": "private, no-store" } });
    }
    const result = await withIdentity(identity, client => client.query("select id,user_id,complaint_id,title,body,is_read,created_at from app.notifications where user_id=$1 order by created_at desc,id desc limit 100", [identity.id]));
    return NextResponse.json({ notifications: result.rows }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return errorResponse(error); }
}

export async function PATCH(req: Request) {
  try {
    assertSameOrigin(req);
    const { identity } = await requireAuthenticatedUser();
    const body = await readJson(req);
    if (body.all !== true) {
      const id = uuidField(body.id);
      await withIdentity(identity, client => client.query("update app.notifications set is_read=true where user_id=$1 and id=$2", [identity.id, id]));
    } else {
      await withIdentity(identity, client => client.query("update app.notifications set is_read=true where user_id=$1 and is_read=false", [identity.id]));
    }
    return NextResponse.json({ ok: true });
  } catch (error) { return errorResponse(error); }
}

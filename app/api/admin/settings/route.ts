import { currentCampusContext } from "@/lib/campusfix-session";
import { withIdentity } from "@/lib/database";
import { assertSameOrigin, errorResponse, HttpError, readJson } from "@/lib/http";
import { DEPARTMENTS } from "@/lib/priority";
import { booleanField, phoneField } from "@/lib/validation";
import { getVoiceConfig } from "@/lib/calls";
import { NextResponse } from "next/server";

export async function GET() {
  try {
    const { profile } = await currentCampusContext(["admin"]);
    return NextResponse.json({ profile, departments: DEPARTMENTS, services: {
      database: true, email: false, calls: Boolean(getVoiceConfig().config),
    }, scheduler_configured: Boolean(process.env.CRON_SECRET && process.env.CRON_SECRET.length >= 32) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return errorResponse(error); }
}

export async function PATCH(req: Request) {
  try {
    assertSameOrigin(req);
    const { identity, profile } = await currentCampusContext(["admin"]);
    const body = await readJson(req);
    if (body.call_enabled === true) throw new HttpError(400, "Paid call alerts are disabled. Use in-app notifications.");
    const phone = body.phone === undefined ? profile.phone : phoneField(body.phone);
    const callEnabled = body.call_enabled === undefined ? profile.call_enabled : booleanField(body.call_enabled, "Call alerts");
    if (callEnabled && !phone) throw new HttpError(400, "Add your phone number before enabling call alerts.");
    const updated = await withIdentity(identity, async client => (await client.query(
      "UPDATE app.profiles SET phone=$2,call_enabled=$3,updated_at=now() WHERE id=$1 RETURNING id,username,full_name,role,department,phone,account_status='ACTIVE' AS active,call_enabled",
      [identity.id, phone, callEnabled],
    )).rows[0]);
    if (!updated) throw new HttpError(401, "This session has expired. Sign in again.");
    return NextResponse.json({ profile: { ...updated, email: null, staff_hostels: profile.staff_hostels } });
  } catch (error) { return errorResponse(error); }
}

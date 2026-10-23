import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { assertSameOrigin, errorResponse, HttpError, readJson } from "@/lib/http";
import { DEPARTMENTS } from "@/lib/priority";
import { getVoiceConfig } from "@/lib/calls";
import { booleanField, databaseError, phoneField } from "@/lib/validation";

export async function GET() {
  try {
    const { profile } = await requireUser(["admin"]);
    return NextResponse.json({ profile, departments: DEPARTMENTS, services: {
      database: true, email: false, calls: Boolean(getVoiceConfig().config),
    }, scheduler_configured: Boolean(process.env.CRON_SECRET && process.env.CRON_SECRET.length >= 32) });
  } catch (error) { return errorResponse(error); }
}

export async function PATCH(req: Request) {
  try {
    assertSameOrigin(req);
    const { profile, db } = await requireUser(["admin"]);
    const body = await readJson(req);
    if (body.call_enabled === true) throw new HttpError(400,"Paid call alerts are disabled. Use in-app notifications.");
    const phone = body.phone === undefined ? profile.phone : phoneField(body.phone);
    const callEnabled = body.call_enabled === undefined ? profile.call_enabled : booleanField(body.call_enabled, "Call alerts");
    if (callEnabled && !phone) throw new HttpError(400, "Add your phone number before enabling call alerts.");
    const { data, error } = await db.from("profiles").update({ phone, call_enabled: callEnabled }).eq("id", profile.id).select("*").single();
    databaseError(error);
    return NextResponse.json({ profile: data });
  } catch (error) { return errorResponse(error); }
}

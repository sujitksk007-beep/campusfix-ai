import { NextResponse } from "next/server";
import { currentCampusProfile } from "@/lib/campusfix-session";
import { errorResponse } from "@/lib/http";

export async function GET() {
  try {
    const profile = await currentCampusProfile();
    return NextResponse.json({ profile }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return errorResponse(error); }
}

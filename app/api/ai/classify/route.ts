import { NextResponse } from "next/server";
import { currentCampusContext } from "@/lib/campusfix-session";
import { assertSameOrigin, errorResponse, readJson } from "@/lib/http";
import { classifyComplaint } from "@/lib/priority";
import { textField } from "@/lib/validation";

export async function POST(req: Request) {
  try {
    assertSameOrigin(req);
    await currentCampusContext();
    const body = await readJson(req);
    const title = textField(body.title ?? "Campus issue", "Title", 2, 160);
    const description = textField(body.description, "Description", 15, 4000);
    return NextResponse.json(classifyComplaint({ title, description }));
  } catch (error) { return errorResponse(error); }
}

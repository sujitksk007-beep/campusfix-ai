import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { assertSameOrigin, errorResponse, HttpError, readJson } from "@/lib/http";
import { booleanField, databaseError, textField, uuidField } from "@/lib/validation";

export async function PATCH(req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(req);
    const { db } = await requireUser(["admin"]);
    const id = uuidField((await context.params).id);
    const body = await readJson(req);
    const patch: Record<string, unknown> = {};
    if (body.name !== undefined) patch.name = textField(body.name, "Name", 2, 100);
    if (body.description !== undefined) patch.description = textField(body.description, "Description", 0, 400);
    if (body.active !== undefined) patch.active = booleanField(body.active, "Active");
    if (!Object.keys(patch).length) throw new HttpError(400, "Choose a field to update.");
    const { data: hostel, error } = await db.from("hostels").update(patch).eq("id", id).select("*").maybeSingle();
    if (error?.code === "P0409") throw new HttpError(409,"Resolve active reports and reassign residents before archiving this hostel.");
    databaseError(error);
    if (!hostel) throw new HttpError(404, "Hostel not found.");
    return NextResponse.json({ hostel });
  } catch (error) { return errorResponse(error); }
}

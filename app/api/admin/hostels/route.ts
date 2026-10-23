import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { assertSameOrigin, errorResponse, HttpError, readJson } from "@/lib/http";
import { textField, databaseError } from "@/lib/validation";

export async function GET() {
  try {
    const { db } = await requireUser(["admin"]);
    // Admin can see all hostels, even inactive ones (optional, but good for management)
    const { data: hostels, error } = await db.from("hostels")
      .select("*")
      .order("name");
    
    if (error) databaseError(error);
    return NextResponse.json({ hostels: hostels || [] });
  } catch (error) { 
    return errorResponse(error); 
  }
}

export async function POST(req: Request) {
  try {
    assertSameOrigin(req);
    const { db } = await requireUser(["admin"]);
    const body = await readJson(req);
    
    const name = textField(body.name, "Hostel Name", 2, 120);
    // Let's use 'description' for Boys/Girls category for now.
    const description = textField(body.description || "Hostel", "Category", 2, 500);
    const numbering=body.floor_numbering||"ground";
    if(typeof numbering!=="string"||!["ground","one"].includes(numbering))throw new HttpError(400,"Choose Ground–7 or 1–8 floor numbering.");

    const { data: hostel, error } = await db.from("hostels").insert({
      name,
      description,
      floor_numbering:numbering,
      active: true
    }).select("*").single();

    if (error) databaseError(error);

    return NextResponse.json({ hostel }, { status: 201 });
  } catch (error) { 
    return errorResponse(error); 
  }
}

import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { errorResponse } from "@/lib/http";
import { databaseError } from "@/lib/validation";
export async function GET() {
  try {
    const { readDb: db } = await requireUser();
    const { data: hostels, error } = await db.from("hostels")
      .select("*")
      .eq("active", true)
      .order("name");
    
    if (error) databaseError(error);
    return NextResponse.json({ hostels: hostels || [] });
  } catch (error) { 
    return errorResponse(error); 
  }
}

import { assertSameOrigin, errorResponse } from "@/lib/http";
export async function POST(request: Request) { try { assertSameOrigin(request); const { signOut } = await import("@/auth"); await signOut({ redirect: false }); return Response.json({ success: true }, { headers: { "Cache-Control": "no-store" } }); } catch (error) { return errorResponse(error); } }

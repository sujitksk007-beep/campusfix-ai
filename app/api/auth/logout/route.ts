import { NextResponse } from "next/server";
import { authProvider } from "@/lib/auth-provider";
import { createServerPkceClient } from "@/lib/supabase-server";
import { assertSameOrigin, errorResponse, HttpError } from "@/lib/http";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    if (authProvider() === "clerk") {
      const { auth, clerkClient } = await import("@clerk/nextjs/server");
      const { sessionId } = await auth();
      if (sessionId) {
        try { await (await clerkClient()).sessions.revokeSession(sessionId); }
        catch { throw new HttpError(503, "Sign-out failed. Please try again."); }
      }
    } else {
      const { error } = await (await createServerPkceClient()).auth.signOut({ scope: "local" });
      if (error) throw new HttpError(503, "Sign-out failed. Please try again.");
    }
    return NextResponse.json({ success: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return errorResponse(error); }
}

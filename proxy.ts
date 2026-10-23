import { NextResponse, type NextRequest, type NextFetchEvent } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { clerkMiddleware } from "@clerk/nextjs/server";
import { authProvider } from "./lib/auth-provider";

function publicPage(path: string) {
  if(path==="/auth/email-session")return true;
  return path === "/" || path === "/resolved" || path === "/auth/callback" || path === "/auth/recovery" || path === "/login" || path.startsWith("/login/") || path === "/signup" || path.startsWith("/signup/");
}
const clerkProxy = clerkMiddleware(async (auth, request) => {
  if (!publicPage(request.nextUrl.pathname) && !request.nextUrl.pathname.startsWith("/api/")) {
    const { userId } = await auth();
    if (!userId) return NextResponse.redirect(new URL("/login", request.url));
  }
  return NextResponse.next();
});

export async function proxy(request: NextRequest, event: NextFetchEvent) {
  const path = request.nextUrl.pathname;
  // These routes have no user session or use their own signed/bearer authentication.
  if (["/sw.js", "/offline.html", "/manifest.webmanifest"].includes(path) || path === "/" || path === "/resolved" || path === "/api/jobs/dispatch" || path === "/api/calls/status") return NextResponse.next();
  if (authProvider() === "clerk") {
    if (!process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY || !process.env.CLERK_SECRET_KEY) {
      if (publicPage(path)) return NextResponse.next();
      return NextResponse.json({ error: "Clerk authentication is not configured." }, { status: 503 });
    }
    return clerkProxy(request, event);
  }
  // API handlers verify the user themselves. Avoid a second remote auth call per request.
  if (publicPage(path) || path.startsWith("/api/")) return NextResponse.next();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (!url || !key) return NextResponse.json({ error: "Authentication is not configured." }, { status: 503 });
  let response = NextResponse.next({ request });
  const supabase = createServerClient(url, key, {
    global: { fetch: (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(12_000) }) },
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: items => {
        items.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        items.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });
  const { data, error } = await supabase.auth.getClaims();
  if (error || !data?.claims?.sub) {
    const redirect = NextResponse.redirect(new URL("/login", request.url));
    response.cookies.getAll().forEach(cookie => redirect.cookies.set(cookie));
    return redirect;
  }
  return response;
}
export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"] };

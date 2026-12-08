import { NextResponse, type NextRequest } from "next/server";

const publicPaths = new Set(["/", "/resolved", "/login", "/signup", "/forgot-password", "/reset-password", "/recover", "/staff/setup", "/offline.html", "/manifest.webmanifest", "/sw.js"]);
export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  if (publicPaths.has(path) || path.startsWith("/api/auth/") || path.startsWith("/api/health") || path.startsWith("/api/jobs/") || path.startsWith("/api/calls/status")) return NextResponse.next();
  const { auth } = await import("./auth");
  const session = await auth();
  if (!session?.user?.id) {
    if (path.startsWith("/api/")) return NextResponse.json({ error: "Sign in to continue." }, { status: 401, headers: { "Cache-Control": "no-store" } });
    return NextResponse.redirect(new URL("/login", request.url));
  }
  const { lookupLogin } = await import("./lib/database");
  const current = await lookupLogin(session.user.username);
  if (!current || current.id !== session.user.id || current.account_status !== "ACTIVE" || current.session_version !== session.user.sessionVersion || current.role !== session.user.role) {
    if (path.startsWith("/api/")) return NextResponse.json({ error: "This session has expired. Sign in again." }, { status: 401, headers: { "Cache-Control": "no-store" } });
    return NextResponse.redirect(new URL("/login", request.url));
  }
  const role = session.user.role;
  const rolePaths = ["/admin", "/staff", "/student"];
  const inRoleArea = (prefix: string) => path === prefix || path.startsWith(`${prefix}/`);
  const correctRoleArea = path === `/${role}` || path.startsWith(`/${role}/`);
  if (rolePaths.some(inRoleArea) && !correctRoleArea) return NextResponse.redirect(new URL(`/${role}`, request.url));
  return NextResponse.next();
}
export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"] };

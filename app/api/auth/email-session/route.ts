/** Retired email fragment/session exchange. Accounts now authenticate with Credentials only. */
export async function POST() {
  return Response.json({ error: "Email sign-in is retired. Use your CampusFix username and password." }, { status: 410, headers: { "Cache-Control": "no-store" } });
}

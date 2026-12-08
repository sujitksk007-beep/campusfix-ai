/** Email-based account recovery is retired. Auth.js recovery is being implemented separately. */
export async function POST() {
  return Response.json({ error: "Email-based recovery is unavailable." }, { status: 410, headers: { "Cache-Control": "no-store" } });
}

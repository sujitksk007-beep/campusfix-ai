import { createHash, randomBytes, randomUUID } from "node:crypto";
import { currentCampusContext } from "@/lib/campusfix-session";
import { appOrigin } from "@/lib/app-origin";
import { normalizeUsername, withIdentity } from "@/lib/database";
import { assertSameOrigin, errorResponse, HttpError, readJson } from "@/lib/http";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const { identity } = await currentCampusContext(["admin"]);
    const body = await readJson(request, 2048);
    const username = normalizeUsername(body.identifier);
    if (!username.includes("@")) throw new HttpError(400, "Enter the Staff member’s email address.");
    const origin = appOrigin(request);
    const token = randomBytes(32).toString("base64url");
    const tokenHash = createHash("sha256").update(token).digest("hex");
    await withIdentity(identity, async client => {
      const staff = await client.query("SELECT id FROM app.profiles WHERE username=$1 AND role='staff' FOR UPDATE", [username]);
      if (!staff.rowCount) throw new HttpError(404, "Create this Staff account in Staff Management before issuing its setup link.");
      await client.query("UPDATE app.staff_setup_tokens SET consumed_at=coalesce(consumed_at,now()) WHERE user_id=$1 AND consumed_at IS NULL", [staff.rows[0].id]);
      await client.query("INSERT INTO app.staff_setup_tokens(id,user_id,token_hash,expires_at) VALUES($1,$2,$3,now()+interval '48 hours')", [randomUUID(), staff.rows[0].id, tokenHash]);
      await client.query("INSERT INTO app.account_audit(actor_id,action,target) VALUES($1,'issue_staff_setup_link',$2)", [identity.id, username]);
    });
    return Response.json({ identifier: username, credential: token, invitation_url: `${origin}/staff/setup?token=${encodeURIComponent(token)}`, expires_in_hours: 48 }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return errorResponse(error); }
}

import { createHash, randomBytes } from "node:crypto";
import { currentCampusContext } from "@/lib/campusfix-session";
import { errorResponse, HttpError, readJson, assertSameOrigin } from "@/lib/http";
import { normalizeUsername, withIdentity } from "@/lib/database";

const idPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET() {
  try {
    const { identity } = await currentCampusContext(["admin"]);
    const requests = await withIdentity(identity, async client => (await client.query(`
      SELECT r.id,r.user_id,p.username,p.role,r.status,
        CASE WHEN r.status='approved' AND t.expires_at<=now() AND t.consumed_at IS NULL THEN 'expired' ELSE r.status END display_status,
        r.requested_at,r.reviewed_at,r.completed_at,t.expires_at token_expires_at,
        (SELECT prior.status FROM app.password_reset_requests prior
          WHERE prior.user_id=r.user_id AND prior.requested_at<r.requested_at
          ORDER BY prior.requested_at DESC LIMIT 1) previous_status
      FROM app.password_reset_requests r
      JOIN app.profiles p ON p.id=r.user_id
      LEFT JOIN LATERAL (SELECT x.expires_at,x.consumed_at FROM app.password_reset_tokens x
        WHERE x.request_id=r.id ORDER BY x.created_at DESC LIMIT 1) t ON true
      ORDER BY r.requested_at DESC LIMIT 100
    `)).rows);
    return Response.json({ requests }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return errorResponse(error); }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const { identity } = await currentCampusContext(["admin"]);
    const body = await readJson(request, 2048);
    if (body.action === "direct_issue") {
      const username = normalizeUsername(body.username);
      const code = randomBytes(32).toString("base64url");
      const tokenHash = createHash("sha256").update(code, "utf8").digest("hex");
      const configuredTtl = Number(process.env.CAMPUSFIX_RECOVERY_TOKEN_TTL_SECONDS ?? 900);
      if (!Number.isInteger(configuredTtl) || configuredTtl < 60 || configuredTtl > 900) throw new HttpError(503, "Reset code expiry is not configured correctly.");
      const issued = await withIdentity(identity, async client => (await client.query<{ reset_request_id: string; expires_at: string; username: string; full_name: string; role: string }>(
        "select * from app.admin_issue_password_reset($1,$2,$3)", [username, tokenHash, configuredTtl],
      )).rows[0]);
      if (!issued) throw new HttpError(404, "Active Student or Staff account was not found.");
      return Response.json({ action: "direct_issue", requestId: issued.reset_request_id, username: issued.username, fullName: issued.full_name, role: issued.role, code, expiresAt: issued.expires_at }, { headers: { "Cache-Control": "no-store", "Pragma": "no-cache" } });
    }
    if (body.action !== "issue" && body.action !== "reject" && body.action !== "revoke") throw new HttpError(400, "Choose a valid recovery action.");
    if (typeof body.requestId !== "string" || !idPattern.test(body.requestId)) throw new HttpError(400, "Select a valid password reset request.");

    if (body.action === "issue") {
      const code = randomBytes(32).toString("base64url");
      const tokenHash = createHash("sha256").update(code, "utf8").digest("hex");
      const configuredTtl = Number(process.env.CAMPUSFIX_RECOVERY_TOKEN_TTL_SECONDS ?? 900);
      if (!Number.isInteger(configuredTtl) || configuredTtl < 60 || configuredTtl > 900) throw new HttpError(503, "Reset code expiry is not configured correctly.");
      const expiry = await withIdentity(identity, async client => (await client.query<{ expires_at: string }>(
        "select app.issue_password_reset($1,$2,$3) expires_at", [body.requestId, tokenHash, configuredTtl],
      )).rows[0]?.expires_at);
      if (!expiry) throw new HttpError(409, "This request is no longer pending. Refresh the request list.");
      return Response.json({ action: "issue", code, expiresAt: expiry }, { headers: { "Cache-Control": "no-store", "Pragma": "no-cache" } });
    }

    const result = await withIdentity(identity, async client => (await client.query<{ changed: boolean }>(
      body.action === "reject" ? "select app.reject_password_reset($1) changed" : "select app.revoke_password_reset($1) changed",
      [body.requestId],
    )).rows[0]?.changed);
    if (result !== true) throw new HttpError(409, "This request status has changed. Refresh the request list.");
    return Response.json({ action: body.action, message: body.action === "reject" ? "Request rejected." : "Reset code revoked." }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "P0002") {
      return errorResponse(new HttpError(409, "This request is no longer pending. Refresh the request list."));
    }
    return errorResponse(error);
  }
}

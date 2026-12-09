import { createHash, randomBytes, randomUUID } from "node:crypto";
import { currentCampusContext } from "@/lib/campusfix-session";
import { appOrigin } from "@/lib/app-origin";
import { hashPassword, normalizeUsername, withIdentity } from "@/lib/database";
import { createServiceClient } from "@/lib/supabase-server";
import { assertSameOrigin, errorResponse, HttpError, readJson } from "@/lib/http";
import { ALL_DEPARTMENTS, DEPARTMENTS } from "@/lib/priority";
import { textField, uuidField } from "@/lib/validation";

const issueSetupToken = async (client: import("pg").PoolClient, userId: string) => {
  const token = randomBytes(32).toString("base64url");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  await client.query("UPDATE app.staff_setup_tokens SET consumed_at=coalesce(consumed_at,now()) WHERE user_id=$1 AND consumed_at IS NULL", [userId]);
  await client.query("INSERT INTO app.staff_setup_tokens(id,user_id,token_hash,expires_at) VALUES($1,$2,$3,now()+interval '48 hours')", [randomUUID(), userId, tokenHash]);
  return token;
};

export async function GET() {
  try {
    const { identity } = await currentCampusContext(["admin"]);
    const staff = await withIdentity(identity, async client => (await client.query(`
      SELECT p.id,p.username AS email,p.full_name,p.department,p.phone,p.call_enabled,
        (p.account_status='ACTIVE') AS active,
        CASE WHEN p.password_reset_required THEN 'PENDING_ACTIVATION' ELSE 'ACTIVE' END AS activation_status,
        p.created_at,COALESCE(array_agg(sh.hostel_id) FILTER (WHERE sh.hostel_id IS NOT NULL),'{}') AS hostel_ids
      FROM app.profiles p LEFT JOIN app.staff_hostels sh ON sh.profile_id=p.id
      WHERE p.role='staff' GROUP BY p.id ORDER BY p.full_name,p.username
    `)).rows);
    return Response.json({ staff }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return errorResponse(error); }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const { identity } = await currentCampusContext(["admin"]);
    const body = await readJson(request, 16 * 1024);
    const email = normalizeUsername(body.email);
    if (!email.includes("@")) throw new HttpError(400, "Enter the Staff member’s email as their sign-in username.");
    const name = textField(body.name, "Full name", 2, 120);
    const department = textField(body.department, "Department", 2, 80);
    if (department !== ALL_DEPARTMENTS && !(DEPARTMENTS as readonly string[]).includes(department)) throw new HttpError(400, "Choose a supported department.");
    const rawPhone = typeof body.whatsapp_number === "string" ? body.whatsapp_number.trim() : "";
    const phone = rawPhone ? textField(rawPhone, "Phone", 7, 20) : null;
    if (!Array.isArray(body.hostel_ids) || body.hostel_ids.length < 1 || body.hostel_ids.length > 100) throw new HttpError(400, "Select at least one assigned hostel.");
    const hostelIds = [...new Set(body.hostel_ids.map((id: unknown) => uuidField(id, "Hostel")))];
    const origin = appOrigin(request);
    const initialHash = await hashPassword(randomBytes(32).toString("base64url"));

    const result = await withIdentity(identity, async client => {
      const activeHostels = await client.query("SELECT id FROM app.hostels WHERE active AND id=ANY($1::uuid[])", [hostelIds]);
      if (activeHostels.rowCount !== hostelIds.length) throw new HttpError(400, "Choose active hostels for this Staff member.");
      const existing = await client.query<{ id: string; role: string }>("SELECT id,role FROM app.profiles WHERE username=$1 FOR UPDATE", [email]);
      if (existing.rowCount && existing.rows[0].role !== "staff") throw new HttpError(409, "That username already belongs to a non-Staff account.");
      const staffId = existing.rows[0]?.id ?? randomUUID();
      if (existing.rowCount) {
        await client.query("UPDATE app.profiles SET full_name=$2,department=$3,phone=$4,account_status='ACTIVE',updated_at=now() WHERE id=$1", [staffId, name, department, phone]);
      } else {
        await client.query(`INSERT INTO app.profiles(id,username,full_name,password_hash,role,account_status,identity_status,department,phone,call_enabled,password_reset_required)
          VALUES($1,$2,$3,$4,'staff','ACTIVE','SELF_REGISTERED_UNVERIFIED',$5,$6,false,true)`, [staffId, email, name, initialHash, department, phone]);
      }
      await client.query("DELETE FROM app.staff_hostels WHERE profile_id=$1", [staffId]);
      for (const hostelId of hostelIds) await client.query("INSERT INTO app.staff_hostels(profile_id,hostel_id,created_at) VALUES($1,$2,now())", [staffId, hostelId]);
      const token = await issueSetupToken(client, staffId);
      await client.query("INSERT INTO app.account_audit(actor_id,action,target,details) VALUES($1,$2,$3,$4::jsonb)", [identity.id, existing.rowCount ? "update_staff" : "create_staff", email, JSON.stringify({ department, hostel_ids: hostelIds })]);
      return { staff: { id: staffId, email, full_name: name, department, phone, call_enabled: false, active: true, activation_status: "PENDING_ACTIVATION", hostel_ids: hostelIds }, token };
    });
    const invitation_url = `${origin}/staff/setup?token=${encodeURIComponent(result.token)}`;
    let invite_error: string | undefined;
    try {
      const supabase = createServiceClient();
      const invitation = await supabase.auth.admin.inviteUserByEmail(email, { redirectTo: invitation_url });
      if (invitation.error) {
        // A previous reset/OTP request may already have created this address
        // in Supabase Auth. In that case an invite is rejected as a duplicate;
        // send the existing account a recovery email carrying our one-time
        // local staff setup token instead.
        const reason = invitation.error.message.toLowerCase();
        const alreadyRegistered = /already (been )?(registered|invited)|already exists|user already/i.test(reason);
        if (alreadyRegistered) {
          const recovery = await supabase.auth.resetPasswordForEmail(email, { redirectTo: invitation_url });
          if (recovery.error) invite_error = `Email delivery failed while sending the setup email: ${recovery.error.message}`;
        } else {
          invite_error = `Email delivery failed while sending the invitation: ${invitation.error.message}`;
        }
      }
    } catch {
      invite_error = "Email delivery is not configured. Use the generated setup link below.";
    }
    return Response.json({ staff: result.staff, activation_required: true, invitation_url, invite_error }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) { return errorResponse(error); }
}

export async function DELETE(request: Request) {
  try {
    assertSameOrigin(request);
    const { identity } = await currentCampusContext(["admin"]);
    const email = normalizeUsername(new URL(request.url).searchParams.get("email"));
    const staff = await withIdentity(identity, async client => {
      const updated = await client.query("UPDATE app.profiles SET account_status='DISABLED',session_version=session_version+1,updated_at=now() WHERE username=$1 AND role='staff' RETURNING id,username", [email]);
      if (!updated.rowCount) throw new HttpError(404, "Staff account not found.");
      await client.query("UPDATE app.staff_setup_tokens SET consumed_at=coalesce(consumed_at,now()) WHERE user_id=$1 AND consumed_at IS NULL", [updated.rows[0].id]);
      await client.query("INSERT INTO app.account_audit(actor_id,action,target) VALUES($1,'disable_staff',$2)", [identity.id, email]);
      return updated.rows[0];
    });
    return Response.json({ success: true, staff }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return errorResponse(error); }
}

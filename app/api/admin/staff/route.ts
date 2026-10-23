import { NextResponse } from "next/server";
import { requireUser, normalizeEmail } from "@/lib/auth";
import { assertSameOrigin, errorResponse, HttpError, readJson } from "@/lib/http";
import { DEPARTMENTS } from "@/lib/priority";
import { textField, databaseError, uuidField } from "@/lib/validation";
import { authProvider } from "@/lib/auth-provider";
import { revokeAccountSessions } from "@/lib/revoke-account-sessions";
import { randomBytes } from "node:crypto";
import { credentialHash } from "@/lib/college-auth";

export async function GET() {
  try {
    const { db } = await requireUser(["admin"]);
    
    // Fetch both staff invites and profiles
    const { data: invites, error: inviteError } = await db.from("staff_invites").select("*").order("full_name");
    const { data: profiles, error: profileError } = await db.from("profiles").select("*, staff_hostels(hostel_id)").eq("role", "staff");
    databaseError(inviteError);
    databaseError(profileError);
    const { data: credentials, error: credentialError } = await db.from("college_credentials").select("identifier,user_id").eq("role", "staff");
    databaseError(credentialError);
    const identifiers = new Map((credentials || []).map(c => [c.user_id, c.identifier]));
    
    const staffMap = new Map<string, Record<string, unknown>>();
    
    if (invites) {
      for (const inv of invites) {
        if (inv.email) {
          staffMap.set(inv.email.toLowerCase(), {
            email: inv.email,
            full_name: inv.full_name,
            department: inv.department,
            phone: inv.phone || inv.whatsapp_number || null,
            call_enabled: inv.call_enabled ?? true,
            active: inv.active ?? true,
            hostel_ids: inv.hostel_ids || [],
            activation_status: inv.activation_status || 'ACTIVE',
            created_at: inv.created_at || new Date().toISOString()
          });
        }
      }
    }

    if (profiles) {
      for (const p of profiles) {
        if (p.email) {
          const identifier = identifiers.get(p.id) || p.email.toLowerCase();
          staffMap.set(identifier, {
            id: p.id,
            email: identifier,
            full_name: p.full_name,
            department: p.department || "General",
            phone: p.phone || p.whatsapp_number || null,
            call_enabled: p.call_enabled ?? true,
            active: p.active ?? true,
            hostel_ids: (p as { staff_hostels?: { hostel_id: string }[] }).staff_hostels?.map(sh => sh.hostel_id) || [],
            activation_status: 'ACTIVE',
            created_at: p.created_at || new Date().toISOString()
          });
        }
      }
    }

    return NextResponse.json({ staff: Array.from(staffMap.values()) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return errorResponse(error); }
}

export async function POST(req: Request) {
  try {
    assertSameOrigin(req);
    const { db, profile } = await requireUser(["admin"]);
    const body = await readJson(req);
    
    const name = textField(body.name, "Full Name", 2, 100);
    const email = normalizeEmail(body.email);
    
    let rawPhone = String(body.whatsapp_number || body.phone || "").trim();
    if (rawPhone && !rawPhone.startsWith("+")) rawPhone = "+91" + rawPhone;
    const phone = rawPhone ? textField(rawPhone, "WhatsApp Number", 10, 16) : null;
    
    const department = textField(body.department, "Department", 2, 80);
    
    if (!(DEPARTMENTS as readonly string[]).includes(department)) throw new HttpError(400, "Select a valid department.");

    // Call upsert_staff RPC with new hostel_ids param
    if (!Array.isArray(body.hostel_ids) || body.hostel_ids.length === 0 || body.hostel_ids.length > 100) {
      throw new HttpError(400, "Select at least one hostel for this staff member.");
    }
    const hostel_ids = [...new Set(body.hostel_ids.map(id => uuidField(id, "Hostel ID")))];
    const { data: staffData, error: rpcError } = await db.rpc("manage_college_staff", {
      p_actor: profile.id,
      p_email: email,
      p_full_name: name,
      p_department: department,
      p_phone: phone,
      p_active: true,
      p_hostel_ids: hostel_ids
    });

    if (rpcError) {
      databaseError(rpcError);
    }
    // College credentials replace SMTP delivery in the zero-cost deployment.
    if (authProvider() === "supabase") {
      if (staffData?.activation_status === "PENDING_ACTIVATION") {
        const token = randomBytes(32).toString("base64url");
        const issued = await db.rpc("issue_college_credential", { p_actor: profile.id, p_identifier: email, p_alias: email, p_hash: credentialHash(token), p_staff: true });
        if (issued.error) return NextResponse.json({ staff: staffData, activation_required: true, invite_error: "Staff saved. Open Staff invitations to reissue a private link." }, { status: 201, headers: { "Cache-Control": "no-store" } });
        return NextResponse.json({ staff: staffData, activation_required: true, invitation_url: `${new URL(process.env.APP_URL || req.url).origin}/login#invite=${encodeURIComponent(token)}&email=${encodeURIComponent(email)}` }, { status: 201, headers: { "Cache-Control": "no-store" } });
      }
      return NextResponse.json({ staff: staffData, activation_required: true }, { status: 201 });
    }
    // Existing verified staff can use their usual sign-in method.
    if (staffData?.activation_status === "ACTIVE") {
      return NextResponse.json({ staff: staffData }, { status: 201 });
    }

    // Invite through the email provider; never assign a shared password or confirm ownership.
    try {
      if (authProvider() === "clerk") {
        const { clerkClient } = await import("@clerk/nextjs/server");
        await (await clerkClient()).invitations.createInvitation({ emailAddress: email, redirectUrl: `${process.env.APP_URL || new URL(req.url).origin}/signup` });
        return NextResponse.json({ staff: staffData }, { status: 201 });
      }
      const { error: inviteError } = await db.auth.admin.inviteUserByEmail(email, {
        redirectTo: `${process.env.APP_URL || new URL(req.url).origin}/auth/callback`,
        data: { full_name: name },
      });

      if (inviteError) {
        return NextResponse.json(
          {
            staff: staffData || { email, full_name: name, department, phone, active: true, hostel_ids },
            invite_error: "Email delivery failed. Check the provider configuration and retry.",
          },
          { status: 201 }
        );
      }
    } catch (err: unknown) {
      console.error('Staff invitation delivery failed');
      return NextResponse.json(
        {
          staff: staffData || {
            email,
            full_name: name,
            department,
            phone,
            active: true,
            hostel_ids,
          },
          invite_error: 'Invitation delivery failed. Check the provider configuration and retry.',
        },
        { status: 201 }
      );
    }

    return NextResponse.json({ staff: staffData || { email, full_name: name, department, phone, active: true, hostel_ids } }, { status: 201 });
  } catch (error) { return errorResponse(error); }
}

export async function DELETE(req: Request) {
  try {
    assertSameOrigin(req);
    const { db, profile } = await requireUser(["admin"]);
    const { searchParams } = new URL(req.url);
    const email = searchParams.get("email")?.toLowerCase().trim();
    if (!email) throw new HttpError(400, "Email is required");

    const {error}=await db.rpc("manage_college_staff",{p_actor:profile.id,p_email:normalizeEmail(email),p_full_name:"",p_department:"",p_phone:null,p_hostel_ids:[],p_active:false});
    databaseError(error);
    const warning=await revokeAccountSessions(db,"email",email);
    return NextResponse.json({ success: true, warning });
  } catch (error) { return errorResponse(error); }
}

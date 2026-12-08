"use client";
import { useState } from "react";
import { AppShell } from "@/components/AppShell";
import { api } from "@/components/api";
export default function ActivationPage() {
  const [message, setMessage] = useState(""), [busy, setBusy] = useState(false);
  const [invitationUrl, setInvitationUrl] = useState("");
  return <AppShell role="admin"><h1>Staff invitations & recovery</h1><p>Save the staff member’s department and hostels in Staff Management first. Verify their identity through an approved college channel and privately share the link below. Reissuing invalidates the previous invitation. Students must verify their @nitp.ac.in email through student registration.</p>
    <form className="account-form" onSubmit={async event => {
      event.preventDefault(); const form = new FormData(event.currentTarget); setBusy(true); setMessage(""); setInvitationUrl("");
      try { const result = await api<{ invitation_url: string }>("/api/admin/activation", { method: "POST", body: JSON.stringify({ identifier: form.get("identifier"), staff: true }) }); setMessage("Private single-use link (expires in 48 hours):"); setInvitationUrl(result.invitation_url); }
      catch (error) { setMessage(error instanceof Error ? error.message : "Invitation failed."); } finally { setBusy(false); }
    }}><label>Staff email<input name="identifier" type="email" required /></label><button className="button primary" disabled={busy}>Issue invitation / recovery link</button></form><p role="status" style={{ overflowWrap: "anywhere" }}>{message}{invitationUrl && <><br /><a href={invitationUrl} target="_blank" rel="noreferrer">Open staff setup</a><br /><span style={{ userSelect: "all" }}>{invitationUrl}</span></>}</p></AppShell>;
}

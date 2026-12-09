"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { api, dateTime } from "@/components/api";

type ResetRequest = {
  id: string;
  username: string;
  role: "student" | "staff" | "admin";
  status: string;
  display_status: string;
  requested_at: string;
  reviewed_at: string | null;
  completed_at: string | null;
  token_expires_at: string | null;
  previous_status: string | null;
};

export default function PasswordResetRequestsPage() {
  const [requests, setRequests] = useState<ResetRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [directUsername, setDirectUsername] = useState("");
  const [issued, setIssued] = useState<{ requestId: string; username: string; code: string; expiresAt: string } | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true); setError("");
    try { const result = await api<{ requests: ResetRequest[] }>("/api/admin/password-resets"); setRequests(result.requests); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "Could not load recovery requests."); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => {
    let active = true;
    api<{ requests: ResetRequest[] }>("/api/admin/password-resets")
      .then(result => { if (active) setRequests(result.requests); })
      .catch(failure => { if (active) setError(failure instanceof Error ? failure.message : "Could not load recovery requests."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  async function act(item: ResetRequest, action: "issue" | "reject" | "revoke") {
    if (action !== "issue" && !window.confirm(action === "reject" ? `Reject the reset request for ${item.username}?` : `Revoke the active reset code for ${item.username}?`)) return;
    setBusyId(item.id); setError(""); setNotice(""); setIssued(null);
    try {
      if (action === "issue") {
        const result = await api<{ code: string; expiresAt: string }>("/api/admin/password-resets", { method: "POST", body: JSON.stringify({ requestId: item.id, action }) });
        setIssued({ requestId: item.id, username: item.username, code: result.code, expiresAt: result.expiresAt });
        setNotice("Reset code generated. It is shown once; verify the person's identity and deliver it through an approved offline channel.");
      } else {
        const result = await api<{ message: string }>("/api/admin/password-resets", { method: "POST", body: JSON.stringify({ requestId: item.id, action }) });
        setNotice(result.message);
      }
      await refresh();
    } catch (failure) { setError(failure instanceof Error ? failure.message : "The recovery action could not be completed."); }
    finally { setBusyId(""); }
  }

  async function issueForAccount(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusyId("direct"); setError(""); setNotice(""); setIssued(null);
    try {
      const result = await api<{ requestId: string; username: string; fullName: string; role: string; code: string; expiresAt: string }>("/api/admin/password-resets", {
        method: "POST", body: JSON.stringify({ action: "direct_issue", username: directUsername }),
      });
      setIssued({ requestId: result.requestId, username: result.username, code: result.code, expiresAt: result.expiresAt });
      setNotice(`A one-time reset code was created for ${result.fullName} (${result.role}). Verify their identity and deliver the code through an approved offline channel.`);
      setDirectUsername("");
      await refresh();
    } catch (failure) { setError(failure instanceof Error ? failure.message : "The reset code could not be created."); }
    finally { setBusyId(""); }
  }

  return <AppShell role="admin">
    <div className="workspace-header"><div><span className="eyebrow">Account security</span><h1>Password reset requests</h1>
      <p>Confirm identity through an approved campus channel before issuing a code. CampusFix will not send email.</p></div>
      <div className="recovery-page-actions"><button className="button secondary" onClick={() => void refresh()} disabled={loading}>Refresh history</button><Link className="button secondary" href="/admin">Back to Admin dashboard</Link></div></div>
    <section className="issue-card recovery-review-note"><strong>Protect each code</strong><p>Codes are random, single-use, and expire within 15 minutes. Only a hash is stored. The plaintext is shown once in this view and is not saved after you leave or refresh it.</p></section>
    <section className="issue-card recovery-review-note">
      <h2>Start a reset anytime</h2>
      <p>Issue a one-time code for an active Student or Staff account, even if they have not submitted a request. Their current password stays private; the code lets them choose a new password on the Reset Password page.</p>
      <form className="recovery-direct-form" onSubmit={event => void issueForAccount(event)}>
        <label htmlFor="direct-reset-username">Student or Staff username</label>
        <input id="direct-reset-username" name="username" value={directUsername} onChange={event => setDirectUsername(event.target.value)} autoComplete="off" required maxLength={64} />
        <button className="button primary" disabled={Boolean(busyId)}>{busyId === "direct" ? "Creating code…" : "Create reset code"}</button>
      </form>
    </section>
    {error && <p className="auth-form-error" role="alert">{error}</p>}
    {notice && <p className="recovery-success" role="status">{notice}</p>}
    {issued && <section className="recovery-code-card" aria-live="polite">
      <span className="eyebrow">One-time code for {issued.username}</span>
      <code className="recovery-code">{issued.code}</code>
      <p>Expires {dateTime(issued.expiresAt)}. This plaintext code will not be available again after leaving this page.</p>
    </section>}
    <div className="account-table recovery-table"><table>
      <thead><tr><th>Username</th><th>Role</th><th>Requested</th><th>Status</th><th>Previous</th><th>Reviewed</th><th>Actions</th></tr></thead>
      <tbody>{requests.map(item => <tr key={item.id}>
        <td>{item.username}</td><td>{item.role}</td><td>{dateTime(item.requested_at)}</td>
        <td><span className={`recovery-status recovery-status-${item.display_status}`}>{item.display_status}</span></td>
        <td>{item.previous_status || "—"}</td><td>{item.reviewed_at ? dateTime(item.reviewed_at) : "—"}</td>
        <td><div className="recovery-actions">
          {item.status === "pending" && <><button className="button primary small-button" disabled={busyId === item.id} onClick={() => void act(item,"issue")}>{busyId === item.id ? "Working…" : "Approve & issue code"}</button><button className="button secondary small-button" disabled={busyId === item.id} onClick={() => void act(item,"reject")}>Reject</button></>}
          {item.status === "approved" && <button className="button secondary small-button" disabled={busyId === item.id} onClick={() => void act(item,"revoke")}>Revoke code</button>}
        </div></td>
      </tr>)}</tbody>
    </table>{loading ? <p role="status">Loading password reset history…</p> : requests.length === 0 ? <p>No password reset requests.</p> : null}</div>
  </AppShell>;
}

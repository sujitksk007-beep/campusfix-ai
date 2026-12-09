"use client";
import { AppShell } from "@/components/AppShell";
import { useApi, api, type Complaint, type ComplaintUpdate } from "@/components/api";
import { Loading, ErrorMessage } from "@/components/UI";
import Image from "next/image";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";

const STATUS_LABELS: Record<string, string> = {
  pending_approval: "Pending Review",
  approved: "Assigned",
  work_started: "Work Started",
  in_progress: "In Progress",
  resolved: "Resolved",
  verified: "Verified",
  rejected: "Rejected",
  duplicate: "Duplicate",
};

export default function ComplaintDetail({role="student"}:{role?:"student"|"staff"|"admin"}) {
  const params = useParams();
  const id = params.id as string;
  const { data, loading, error, refresh } = useApi<{ complaint: Complaint; updates: ComplaintUpdate[]; image_url: string | null; resolution_image_url?: string | null }>(`/api/complaints/${id}`);
  const [note, setNote] = useState("");
  const [actionError, setActionError] = useState("");
  const [saving, setSaving] = useState(false);

  async function reviewResolution(status: "verified" | "pending_approval") {
    setSaving(true);
    setActionError("");
    try {
      await api(`/api/complaints/${id}`, { method: "PATCH", body: JSON.stringify({ status, note }) });
      await refresh();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Unable to save review.");
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <AppShell role={role}><Loading /></AppShell>;
  if (error || !data) return <AppShell role={role}><ErrorMessage message={error || "Complaint not found"} /></AppShell>;

  const c = data.complaint;
  const statusLabel = STATUS_LABELS[c.status] ?? c.status;
  const badgeClass = `badge badge-${c.status.toLowerCase().replace(/ /g, "_")}`;

  return (
    <AppShell role={role}>
      <div style={{ marginBottom: "24px" }}>
        <Link href={`/${role}`} className="back-link" style={{ marginBottom: "12px" }}><ArrowLeft size={16} strokeWidth={1.5} /> Back to workspace</Link>
        <div className="issue-card-header">
          <div>
            <h1 style={{ margin: "0 0 6px", fontSize: "28px", color: "var(--text)" }}>{c.title}</h1>
            <p className="ticket-ref muted" style={{ margin: 0, fontSize: "13px" }}>
              Ref {c.request_id || c.public_id} · Submitted on {new Date(c.created_at).toLocaleString("en-IN")}
            </p>
          </div>
          <span className={badgeClass}>
            <span /> {statusLabel}
          </span>
        </div>
      </div>

      <div className="detail-grid">
        <div className="stack-lg">
          <section className="card">
            <h2 style={{ marginBottom: "16px" }}>Issue Information</h2>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: "16px", marginBottom: "20px" }}>
              <div>
                <span className="field-label">Category</span>
                <div style={{ fontWeight: 500 }}>{c.category}</div>
              </div>
              <div>
                <span className="field-label">Department</span>
                <div style={{ fontWeight: 500 }}>{c.department}</div>
              </div>
              <div>
                <span className="field-label">Priority</span>
                <div style={{ fontWeight: 500, textTransform: "capitalize", color: c.priority === "critical" ? "var(--red)" : "inherit" }}>{c.priority}</div>
              </div>
            </div>

            <span className="field-label">Description</span>
            <p style={{ margin: 0, lineHeight: 1.6, whiteSpace: "pre-wrap", color: "var(--secondary)" }}>{c.description}</p>
          </section>

          {data.image_url && (
            <section className="card">
              <h2 style={{ marginBottom: "16px" }}>Evidence</h2>
              <div style={{ position: "relative", width: "100%", height: "min(70vh, 500px)", borderRadius: "8px", overflow: "hidden", backgroundColor: "var(--soft)", border: "1px solid var(--line)" }}>
                <Image src={data.image_url} alt="Complaint Evidence" fill sizes="(max-width: 768px) 100vw, 900px" unoptimized loading="eager" style={{ objectFit: "contain" }} />
              </div>
            </section>
          )}

          {c.resolution_note && (
            <section className="card card-resolved-border">
              <h2 style={{ marginBottom: "12px" }}>Resolution Notes</h2>
              <p style={{ margin: 0, lineHeight: 1.6, whiteSpace: "pre-wrap", color: "var(--secondary)" }}>{c.resolution_note}</p>
            </section>
          )}
          {data.resolution_image_url && (
            <section className="card card-resolved-border">
              <h2 style={{ marginBottom: "16px" }}>Resolution Photo</h2>
              <div style={{ position: "relative", width: "100%", height: "min(70vh, 500px)", borderRadius: "8px", overflow: "hidden", backgroundColor: "var(--soft)", border: "1px solid var(--line)" }}>
                <Image src={data.resolution_image_url} alt="Staff Resolution Photo" fill sizes="(max-width: 768px) 100vw, 900px" unoptimized loading="eager" style={{ objectFit: "contain" }} />
              </div>
            </section>
          )}
          {c.status === "resolved" && role !== "staff" && (
            <section className="card form-stack">
              <h2>Review the resolution</h2>
              <p className="muted" style={{ margin: 0 }}>Confirm the fix or explain why the issue needs more work.</p>
              <label htmlFor="reopen-reason">Reason to reopen (at least 10 characters)</label>
              <textarea id="reopen-reason" value={note} onChange={event => setNote(event.target.value)} disabled={saving} />
              {actionError && <p role="alert" className="auth-form-error">{actionError}</p>}
              <div style={{ display: "flex", gap: "12px", flexWrap: "wrap" }}>
                <button className="button primary" disabled={saving} onClick={() => reviewResolution("verified")}>Confirm resolution</button>
                <button className="button secondary" disabled={saving || note.trim().length < 10} onClick={() => reviewResolution("pending_approval")}>Reopen issue</button>
              </div>
            </section>
          )}
        </div>

        <div className="stack-lg">
          <section className="card">
            <h2 style={{ marginBottom: "16px" }}>Location</h2>
            <div>
              <span className="field-label">Details</span>
              <div style={{ fontWeight: 500 }}>{c.location || (c.room_number ? `Room ${c.room_number}` : "Not specified")}</div>
            </div>
          </section>

          <section className="card">
            <h2 style={{ marginBottom: "16px" }}>Status &amp; History</h2>
            <div className="stack-md">
              <div>
                <span className="field-label">Last Updated</span>
                <div style={{ fontWeight: 500 }}>{new Date(c.updated_at).toLocaleString("en-IN")}</div>
              </div>
              {c.assigned_staff_id ? (
                <div>
                  <span className="field-label">Assigned Team</span>
                  <div style={{ fontWeight: 500 }}>Staff Assigned</div>
                </div>
              ) : (
                <div>
                  <span className="field-label">Assigned Team</span>
                  <div className="muted" style={{ fontWeight: 500 }}>Not assigned yet</div>
                </div>
              )}
              {data.updates.map(update => (
                <div key={update.id} style={{ paddingTop: "12px", borderTop: "1px solid var(--line)" }}>
                  <time dateTime={update.created_at} className="muted" style={{ fontSize: "12px" }}>{new Date(update.created_at).toLocaleString("en-IN")}</time>
                  <p style={{ margin: "4px 0 0", color: "var(--secondary)" }}>{update.note}</p>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </AppShell>
  );
}

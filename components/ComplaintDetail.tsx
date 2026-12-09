"use client";
import { AppShell } from "@/components/AppShell";
import { useApi, api, type Complaint, type ComplaintUpdate } from "@/components/api";
import { Loading, ErrorMessage } from "@/components/UI";
import Image from "next/image";
import { ArrowLeft, Clock, CheckCircle2, AlertCircle, Loader2 } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";

const STATUS_CONFIG: Record<string, { label: string; color: string; icon: typeof Clock }> = {
  pending_approval: { label: "Pending Review", color: "#f97316", icon: Clock },
  approved:         { label: "Assigned",        color: "#3b82f6", icon: Loader2 },
  work_started:     { label: "Work Started",    color: "#8b5cf6", icon: Loader2 },
  in_progress:      { label: "In Progress",     color: "#8b5cf6", icon: Loader2 },
  resolved:         { label: "Resolved",        color: "#16a34a", icon: CheckCircle2 },
  verified:         { label: "Verified",        color: "#16a34a", icon: CheckCircle2 },
  rejected:         { label: "Rejected",        color: "#E50914", icon: AlertCircle },
  duplicate:        { label: "Duplicate",       color: "#64748b", icon: AlertCircle },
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
  const cfg = STATUS_CONFIG[c.status] ?? { label: c.status, color: "#64748b", icon: Clock };
  const Icon = cfg.icon;

  return (
    <AppShell role={role}>
      <div style={{ marginBottom: "2rem" }}>
        <Link href={`/${role}`} className="back-link" style={{ marginBottom: "1rem" }}><ArrowLeft size={16} /> Back to workspace</Link>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "1rem" }}>
          <div>
            <h1 style={{ margin: "0 0 0.5rem", fontSize: "2rem", color: "var(--text)" }}>{c.title}</h1>
            <p style={{ color: "var(--muted)", margin: 0, fontSize: "0.9rem" }}>Ref: {c.request_id || c.public_id} • Submitted on {new Date(c.created_at).toLocaleString("en-IN")}</p>
          </div>
          <span style={{ display: "inline-flex", alignItems: "center", gap: "0.4rem", padding: "0.5rem 1rem", borderRadius: "9999px", fontSize: "0.9rem", fontWeight: 700, background: cfg.color + "22", color: cfg.color }}>
            <Icon size={16} /> {cfg.label}
          </span>
        </div>
      </div>

      <div className="detail-grid">
        <div style={{ display: "flex", flexDirection: "column", gap: "2rem" }}>
          <section className="card">
            <h2 style={{ fontSize: "1.2rem", marginBottom: "1.5rem", fontFamily: "Inter, sans-serif", fontWeight: 600 }}>Issue Information</h2>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "1.5rem", marginBottom: "1.5rem" }}>
              <div>
                <label style={{ display: "block", fontSize: "0.8rem", color: "var(--muted)", textTransform: "uppercase", letterSpacing: "1px", marginBottom: "0.25rem" }}>Category</label>
                <div style={{ fontWeight: 500 }}>{c.category}</div>
              </div>
              <div>
                <label style={{ display: "block", fontSize: "0.8rem", color: "var(--muted)", textTransform: "uppercase", letterSpacing: "1px", marginBottom: "0.25rem" }}>Department</label>
                <div style={{ fontWeight: 500 }}>{c.department}</div>
              </div>
              <div>
                <label style={{ display: "block", fontSize: "0.8rem", color: "var(--muted)", textTransform: "uppercase", letterSpacing: "1px", marginBottom: "0.25rem" }}>Priority</label>
                <div style={{ fontWeight: 500, textTransform: "capitalize", color: c.priority === "critical" ? "var(--red)" : "inherit" }}>{c.priority}</div>
              </div>
            </div>
            
            <label style={{ display: "block", fontSize: "0.8rem", color: "var(--muted)", textTransform: "uppercase", letterSpacing: "1px", marginBottom: "0.5rem" }}>Description</label>
            <p style={{ margin: 0, lineHeight: 1.6, whiteSpace: "pre-wrap" }}>{c.description}</p>
          </section>

          {data.image_url && (
            <section className="card">
              <h2 style={{ fontSize: "1.2rem", marginBottom: "1.5rem", fontFamily: "Inter, sans-serif", fontWeight: 600 }}>Evidence</h2>
              <div style={{ position: "relative", width: "100%", height: "min(70vh, 500px)", borderRadius: "8px", overflow: "hidden", backgroundColor: "var(--soft)" }}>
                <Image src={data.image_url} alt="Complaint Evidence" fill sizes="(max-width: 768px) 100vw, 900px" unoptimized loading="eager" style={{ objectFit: "contain" }} />
              </div>
            </section>
          )}

          {c.resolution_note && (
            <section className="card" style={{ borderLeft: "4px solid #16a34a" }}>
              <h2 style={{ fontSize: "1.2rem", marginBottom: "1rem", fontFamily: "Inter, sans-serif", fontWeight: 600 }}>Resolution Notes</h2>
              <p style={{ margin: 0, lineHeight: 1.6, whiteSpace: "pre-wrap" }}>{c.resolution_note}</p>
            </section>
          )}
          {data.resolution_image_url && (
            <section className="card" style={{ borderLeft: "4px solid #16a34a" }}>
              <h2 style={{ fontSize: "1.2rem", marginBottom: "1.5rem", fontFamily: "Inter, sans-serif", fontWeight: 600 }}>Resolution Photo</h2>
              <div style={{ position: "relative", width: "100%", height: "min(70vh, 500px)", borderRadius: "8px", overflow: "hidden", backgroundColor: "var(--soft)" }}>
                <Image src={data.resolution_image_url} alt="Staff Resolution Photo" fill sizes="(max-width: 768px) 100vw, 900px" unoptimized loading="eager" style={{ objectFit: "contain" }} />
              </div>
            </section>
          )}
          {c.status === "resolved" && role!=="staff" && (
            <section className="card">
              <h2>Review the resolution</h2>
              <p>Confirm the fix or explain why the issue needs more work.</p>
              <label htmlFor="reopen-reason">Reason to reopen (at least 10 characters)</label>
              <textarea id="reopen-reason" value={note} onChange={event => setNote(event.target.value)} disabled={saving} />
              {actionError && <p role="alert">{actionError}</p>}
              <div style={{ display: "flex", gap: "1rem", flexWrap: "wrap", marginTop: "1rem" }}>
                <button className="button primary" disabled={saving} onClick={() => reviewResolution("verified")}>Confirm resolution</button>
                <button className="button secondary" disabled={saving || note.trim().length < 10} onClick={() => reviewResolution("pending_approval")}>Reopen issue</button>
              </div>
            </section>
          )}
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "2rem" }}>
          <section className="card">
            <h2 style={{ fontSize: "1.2rem", marginBottom: "1.5rem", fontFamily: "Inter, sans-serif", fontWeight: 600 }}>Location</h2>
            <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
              <div>
                <label style={{ display: "block", fontSize: "0.8rem", color: "var(--muted)", textTransform: "uppercase", letterSpacing: "1px", marginBottom: "0.25rem" }}>Details</label>
                <div style={{ fontWeight: 500 }}>{c.location || (c.room_number ? `Room ${c.room_number}` : "Not specified")}</div>
              </div>
            </div>
          </section>

          <section className="card">
            <h2 style={{ fontSize: "1.2rem", marginBottom: "1.5rem", fontFamily: "Inter, sans-serif", fontWeight: 600 }}>Status & History</h2>
            <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
              <div>
                <label style={{ display: "block", fontSize: "0.8rem", color: "var(--muted)", textTransform: "uppercase", letterSpacing: "1px", marginBottom: "0.25rem" }}>Last Updated</label>
                <div style={{ fontWeight: 500 }}>{new Date(c.updated_at).toLocaleString("en-IN")}</div>
              </div>
              {c.assigned_staff_id ? (
                <div>
                  <label style={{ display: "block", fontSize: "0.8rem", color: "var(--muted)", textTransform: "uppercase", letterSpacing: "1px", marginBottom: "0.25rem" }}>Assigned Team</label>
                  <div style={{ fontWeight: 500 }}>Staff Assigned</div>
                </div>
              ) : (
                <div>
                  <label style={{ display: "block", fontSize: "0.8rem", color: "var(--muted)", textTransform: "uppercase", letterSpacing: "1px", marginBottom: "0.25rem" }}>Assigned Team</label>
                  <div style={{ fontWeight: 500, color: "var(--muted)" }}>Not assigned yet</div>
                </div>
              )}
              {data.updates.map(update => (
                <div key={update.id}>
                  <time dateTime={update.created_at}>{new Date(update.created_at).toLocaleString("en-IN")}</time>
                  <p>{update.note}</p>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </AppShell>
  );
}

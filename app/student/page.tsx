"use client";
import { ComplaintPagination, useComplaintsPage } from "@/components/ComplaintPagination";
import { type Complaint } from "@/components/api";
import { AppShell } from "@/components/AppShell";
import { Loading } from "@/components/UI";
import Link from "next/link";
import Image from "next/image";
import { Plus, Clock, CheckCircle2, AlertCircle, Loader2, ArrowRight, Camera } from "lucide-react";

const STATUS_CONFIG: Record<string, { label: string; color: string; icon: typeof Clock }> = {
  pending_approval: { label: "Pending Review", color: "#f97316", icon: Clock },
  approved:         { label: "Assigned",        color: "#3b82f6", icon: Loader2 },
  work_started:    { label: "Work Started",    color: "#8b5cf6", icon: Loader2 },
  in_progress:     { label: "In Progress",     color: "#8b5cf6", icon: Loader2 },
  resolved:         { label: "Resolved",        color: "#16a34a", icon: CheckCircle2 },
  verified:         { label: "Verified",        color: "#16a34a", icon: CheckCircle2 },
  rejected:         { label: "Rejected",        color: "#E50914", icon: AlertCircle },
  duplicate:        { label: "Duplicate",       color: "#64748b", icon: AlertCircle },
};

function ComplaintCard({ c }: { c: Complaint }) {
  const cfg = STATUS_CONFIG[c.status] ?? { label: c.status, color: "#64748b", icon: Clock };
  const Icon = cfg.icon;
  const dateStr = new Date(c.created_at).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
  const isDirectImage = Boolean(c.image_path && (/^https?:\/\//i.test(c.image_path) || c.image_path.startsWith("data:")));

  return (
    <div style={{ background: "var(--card)", border: "1px solid var(--line)", borderRadius: "12px", padding: "1.5rem", display: "flex", gap: "1rem" }}>
      {c.image_path && (
        <div style={{ flexShrink: 0, width: "100px", height: "100px", borderRadius: "8px", overflow: "hidden", backgroundColor: "var(--soft)", display: "flex", alignItems: "center", justifyContent: "center" }}>
          {isDirectImage ? (
            <Image src={c.image_path} alt="Thumbnail" width={100} height={100} unoptimized style={{ width: "100%", height: "100%", objectFit: "cover" }} />
          ) : (
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "0.25rem", color: "var(--muted)", fontSize: "0.75rem" }}>
              <Camera size={24} />
              <span>Photo</span>
            </div>
          )}
        </div>
      )}
      <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: "0.75rem" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "1rem" }}>
          <div>
            <span style={{ fontSize: "0.75rem", color: "var(--muted)", textTransform: "uppercase", letterSpacing: "1px", fontWeight: 700 }}>{c.request_id || c.public_id}</span>
            <h3 style={{ margin: "0.25rem 0 0", fontSize: "1.1rem", color: "var(--text)", fontFamily: "Inter, sans-serif", fontWeight: 600 }}>{c.title}</h3>
          </div>
          <span style={{ flexShrink: 0, display: "inline-flex", alignItems: "center", gap: "0.3rem", padding: "0.2rem 0.65rem", borderRadius: "9999px", fontSize: "0.8rem", fontWeight: 700, background: cfg.color + "22", color: cfg.color }}>
            <Icon size={12} /> {cfg.label}
          </span>
        </div>
        <p style={{ margin: 0, color: "var(--muted)", fontSize: "0.9rem", lineHeight: 1.5, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{c.description}</p>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "1.25rem", color: "var(--muted)", fontSize: "0.82rem", alignItems: "center" }}>
          <span style={{ display: "flex", alignItems: "center", gap: "0.25rem" }}>📍 {c.location || (c.room_number ? `Room ${c.room_number}` : "Not specified")}</span>
          <span style={{ display: "flex", alignItems: "center", gap: "0.25rem" }}>🏢 {c.department}</span>
          <span style={{ display: "flex", alignItems: "center", gap: "0.25rem", color: c.priority === "critical" ? "var(--red)" : "inherit" }}>⚡ Priority: <strong style={{ textTransform: "capitalize" }}>{c.priority}</strong></span>
          <span style={{ display: "flex", alignItems: "center", gap: "0.25rem" }}>📅 {dateStr}</span>
        </div>
        <div style={{ marginTop: "auto", paddingTop: "0.5rem" }}>
          <Link href={`/student/complaints/${c.id}`} className="text-button" style={{ display: "inline-flex", alignItems: "center", gap: "0.25rem" }}>
            View full details <ArrowRight size={14} />
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function StudentDashboard() {
  const { data, loading, error, pagination } = useComplaintsPage();

  const complaints = data?.complaints ?? [];
  const active = complaints.filter(c => !["resolved","verified","rejected","duplicate"].includes(c.status));
  const resolved = complaints.filter(c => ["resolved","verified","rejected","duplicate"].includes(c.status));

  return (
    <AppShell role="student">
      <ComplaintPagination pagination={pagination} />
      <div className="workspace-header">
        <div>
          <h1>My Reports</h1>
          <p>Track all your submitted campus issues here.</p>
        </div>
        <Link href="/student/new-complaint" className="button primary">
          <Plus size={16} /> Report an Issue
        </Link>
      </div>

      {loading ? (
        <Loading />
      ) : error ? (
        <div style={{ color: "#E50914" }}>{error}</div>
      ) : complaints.length === 0 ? (
        <div style={{ textAlign: "center", padding: "4rem 2rem", color: "var(--muted)" }}>
          <p style={{ fontSize: "1.1rem", marginBottom: "1rem" }}>You have not reported any issues yet.</p>
          <Link href="/student/new-complaint" className="button primary">Report your first issue ?</Link>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "2rem" }}>
          {active.length > 0 && (
            <section>
              <h2 style={{ fontSize: "1.1rem", marginBottom: "1rem", borderBottom: "2px solid #E50914", paddingBottom: "0.5rem", display: "inline-block" }}>Active ({active.length})</h2>
              <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
                {active.map(c => <ComplaintCard key={c.id} c={c} />)}
              </div>
            </section>
          )}
          {resolved.length > 0 && (
            <section>
              <h2 style={{ fontSize: "1.1rem", marginBottom: "1rem", borderBottom: "2px solid #16a34a", paddingBottom: "0.5rem", display: "inline-block" }}>Closed reports ({resolved.length})</h2>
              <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
                {resolved.map(c => <ComplaintCard key={c.id} c={c} />)}
              </div>
            </section>
          )}
        </div>
      )}
    </AppShell>
  );
}

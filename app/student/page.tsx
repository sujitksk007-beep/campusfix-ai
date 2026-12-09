"use client";
import { ComplaintPagination, useComplaintsPage } from "@/components/ComplaintPagination";
import { type Complaint } from "@/components/api";
import { AppShell } from "@/components/AppShell";
import { EmptyState, ErrorMessage, Loading } from "@/components/UI";
import Link from "next/link";
import Image from "next/image";
import { ArrowRight, Building2, Calendar, Camera, Flag, MapPin, Plus } from "lucide-react";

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

function ComplaintCard({ c }: { c: Complaint }) {
  const label = STATUS_LABELS[c.status] ?? c.status;
  const badgeClass = `badge badge-${c.status.toLowerCase().replace(/ /g, "_")}`;
  const dateStr = new Date(c.created_at).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
  const isDirectImage = Boolean(c.image_path && (/^https?:\/\//i.test(c.image_path) || c.image_path.startsWith("data:")));

  return (
    <div className="card" style={{ display: "flex", gap: "16px", flexWrap: "wrap" }}>
      {c.image_path && (
        <div style={{ flexShrink: 0, width: "100px", height: "100px", borderRadius: "8px", overflow: "hidden", backgroundColor: "var(--soft)", border: "1px solid var(--line)", display: "flex", alignItems: "center", justifyContent: "center" }}>
          {isDirectImage ? (
            <Image src={c.image_path} alt="Thumbnail" width={100} height={100} unoptimized style={{ width: "100%", height: "100%", objectFit: "cover" }} />
          ) : (
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "4px", color: "var(--muted)", fontSize: "12px" }}>
              <Camera size={20} strokeWidth={1.5} />
              <span>Photo</span>
            </div>
          )}
        </div>
      )}
      <div className="stack-sm" style={{ flex: 1, minWidth: "220px" }}>
        <div className="issue-card-header">
          <div>
            <span className="ticket-ref eyebrow">{c.request_id || c.public_id}</span>
            <h3 className="issue-card-title">{c.title}</h3>
          </div>
          <span className={badgeClass}>
            <span /> {label}
          </span>
        </div>
        <p style={{ margin: 0, color: "var(--secondary)", fontSize: "14px", lineHeight: 1.5, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{c.description}</p>
        <div className="meta-row">
          <span className="meta-item"><MapPin size={14} strokeWidth={1.5} /> {c.location || (c.room_number ? `Room ${c.room_number}` : "Not specified")}</span>
          <span className="meta-item"><Building2 size={14} strokeWidth={1.5} /> {c.department}</span>
          <span className="meta-item" style={{ color: c.priority === "critical" ? "var(--red)" : "inherit" }}>
            <Flag size={14} strokeWidth={1.5} /> Priority: <span style={{ textTransform: "capitalize" }}>{c.priority}</span>
          </span>
          <span className="meta-item"><Calendar size={14} strokeWidth={1.5} /> {dateStr}</span>
        </div>
        <div style={{ marginTop: "auto", paddingTop: "8px" }}>
          <Link href={`/student/complaints/${c.id}`} className="text-button" style={{ display: "inline-flex", alignItems: "center", gap: "4px" }}>
            View full details <ArrowRight size={14} strokeWidth={1.5} />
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
          <Plus size={16} strokeWidth={1.5} /> Report an Issue
        </Link>
      </div>

      {loading ? (
        <Loading />
      ) : error ? (
        <ErrorMessage message={error} />
      ) : complaints.length === 0 ? (
        <EmptyState
          title="No reports yet"
          description="You have not reported any issues yet."
          action={<Link href="/student/new-complaint" className="button primary">Report your first issue</Link>}
        />
      ) : (
        <div className="stack-lg">
          {active.length > 0 && (
            <section>
              <h2 className="section-rule-pending" style={{ fontSize: "18px", marginBottom: "16px" }}>Active ({active.length})</h2>
              <div className="stack-md">
                {active.map(c => <ComplaintCard key={c.id} c={c} />)}
              </div>
            </section>
          )}
          {resolved.length > 0 && (
            <section>
              <h2 className="section-rule-resolved" style={{ fontSize: "18px", marginBottom: "16px" }}>Closed reports ({resolved.length})</h2>
              <div className="stack-md">
                {resolved.map(c => <ComplaintCard key={c.id} c={c} />)}
              </div>
            </section>
          )}
        </div>
      )}
    </AppShell>
  );
}

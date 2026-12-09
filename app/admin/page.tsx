"use client";
import { ComplaintPagination, useComplaintsPage } from "@/components/ComplaintPagination";
import { useApi, api, type Complaint, type StaffInvite } from "@/components/api";
import { AppShell } from "@/components/AppShell";
import { ComplaintTable } from "@/components/ComplaintTable";
import { Loading } from "@/components/UI";
import Link from "next/link";
import { Building2, Check, Copy, MapPin, Plus, Tag, X } from "lucide-react";
import { useState } from "react";
import { ComplaintPhoto } from "@/components/ComplaintPhoto";
import { StatusBadge } from "@/components/StatusBadge";
import { dateTime } from "@/components/api";
import { ALL_DEPARTMENTS, DEPARTMENTS } from "@/lib/priority";

type DirectoryStaff = StaffInvite & { id?: string; whatsapp_number?: string };
function AdminActionCard({ issue, staffList, onUpdate }: { issue: Complaint, staffList: DirectoryStaff[], onUpdate: () => void }) {
  const [selectedStaffId, setSelectedStaffId] = useState("");
  const [rerouteDept, setRerouteDept] = useState(issue.department);
  const [rerouteReason, setRerouteReason] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const eligibleStaff = staffList.filter((s) => {
    const matchesDept = s.department === ALL_DEPARTMENTS || s.department === issue.department;
    const matchesHostel = !issue.hostel_id || (s.hostel_ids && s.hostel_ids.includes(issue.hostel_id));
    return s.id && s.active && matchesDept && matchesHostel;
  });
  const effectiveStaffId =
    selectedStaffId && eligibleStaff.some(s => (s.id || s.email || "") === selectedStaffId)
      ? selectedStaffId
      : eligibleStaff.length === 1
        ? (eligibleStaff[0].id || eligibleStaff[0].email || "")
        : "";
  const selectedStaffObj = staffList.find(s => s.id === effectiveStaffId || s.email === effectiveStaffId);

  const getWhatsAppLink = (phone?: string | null) => {
    if (!phone) return "#";
    const cleanNum = phone.replace(/[^0-9]/g, "");
    const fullNum = cleanNum.length === 10 ? "91" + cleanNum : cleanNum;
    const msg = `*CampusFix Task Assignment*\n\n*Issue*: ${issue.title}\n*Location*: ${issue.location}\n*Priority*: ${issue.priority}\n\nPlease check your staff dashboard and provide an ETA.`;
    return `https://api.whatsapp.com/send?phone=${fullNum}&text=${encodeURIComponent(msg)}`;
  };

  const handleAction = async (status: string) => {
    if (status === "approved" && !effectiveStaffId) {
      setError("Please select a staff member to assign.");
      return;
    }
    if ((status === "rejected" || status === "duplicate") && note.trim().length < 5) {
      setError(`Please provide a reason (at least 5 characters) to ${status === "rejected" ? "reject" : "mark as duplicate"}.`);
      return;
    }
    setIsSubmitting(true);
    setError("");
    try {
      await api(`/api/complaints/${issue.id}`, {
        method: "PATCH",
        body: JSON.stringify({ 
          status, 
          ...(status === "approved" ? { assigned_staff_id: effectiveStaffId } : { note })
        })
      });

      if (status === "approved") {
        const phone = selectedStaffObj?.phone || selectedStaffObj?.whatsapp_number;
        if (phone) window.open(getWhatsAppLink(phone), "_blank");
      }

      onUpdate();
    } catch (err) {
      setError(err instanceof Error ? err.message : `Failed to update issue.`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleReroute = async () => {
    if (!rerouteDept || rerouteDept === issue.department) {
      setError("Choose a different department to reroute this complaint.");
      return;
    }
    if (rerouteReason.trim().length < 10) {
      setError("Enter a routing reason of at least 10 characters.");
      return;
    }
    setIsSubmitting(true);
    setError("");
    try {
      await api(`/api/complaints/${issue.id}`, {
        method: "PATCH",
        body: JSON.stringify({ department: rerouteDept, note: rerouteReason.trim() }),
      });
      setSelectedStaffId("");
      setRerouteReason("");
      onUpdate();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to reroute complaint.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="card stack-md">
      <ComplaintPhoto id={issue.id} hasPhoto={!!issue.image_path}/>
      <small className="ticket-ref muted">{issue.public_id||issue.id} · {dateTime(issue.created_at)}</small>
      <div className="issue-card-header">
        <div>
          <h3 className="issue-card-title">{issue.title}</h3>
          <p className="issue-card-desc">{issue.description}</p>
          <div className="meta-row">
            <span className="meta-item"><MapPin size={14} strokeWidth={1.5} /> {issue.location || (issue.room_number ? `Room ${issue.room_number}` : "Not specified")}</span>
            <span className="meta-item"><Tag size={14} strokeWidth={1.5} /> {issue.category}</span>
            <span className="meta-item"><Building2 size={14} strokeWidth={1.5} /> {issue.department}</span>
          </div>
          {issue.stacked_count > 0 && (
            <div style={{ marginTop: "8px", color: "var(--red)", fontSize: "13px", fontWeight: 500 }}>
              Historical grouped reports: {issue.stacked_count}
            </div>
          )}
        </div>
        <StatusBadge value={issue.priority} />
      </div>

      {error && <div className="auth-form-error" role="alert">{error}</div>}

      <div className="stack-md" style={{ paddingTop: "16px", borderTop: "1px solid var(--line)" }}>
        <div>
          <label className="field-label" style={{ color: "var(--text)", fontSize: "13px", marginBottom: "8px" }}>
            Assign Staff / Worker (Required for Approval)
          </label>
          <select 
            value={effectiveStaffId} 
            onChange={(e) => setSelectedStaffId(e.target.value)}
            className="input-control"
            style={{ maxWidth: "460px" }}
          >
            <option value="">{`Select staff for ${issue.department} (${eligibleStaff.length} available)`}</option>
            {eligibleStaff.map((staff) => (
              <option key={staff.id || staff.email || ""} value={staff.id || staff.email || ""}>
                {staff.full_name} · {staff.email} ({staff.department})
              </option>
            ))}
          </select>
          {eligibleStaff.length > 0 ? (
            <p className="muted" style={{ fontSize: "12px", marginTop: "6px" }}>
              Available staff ({eligibleStaff.length}): {eligibleStaff.map((s) => `${s.full_name} (${s.email})`).join(", ")}
            </p>
          ) : (
            <p className="muted" style={{ fontSize: "12px", marginTop: "6px" }}>
              No active staff in {issue.department} mapped to this hostel. Add staff under Manage Staff or reroute the department below.
            </p>
          )}
        </div>

        <details style={{ fontSize: "13px" }}>
          <summary style={{ cursor: "pointer", color: "var(--muted)", fontWeight: 500 }}>Reroute department</summary>
          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center", marginTop: "10px" }}>
            <select
              value={rerouteDept}
              onChange={(e) => setRerouteDept(e.target.value)}
              disabled={isSubmitting}
              className="input-control"
              style={{ width: "auto" }}
            >
              {DEPARTMENTS.map((dept) => (
                <option key={dept} value={dept}>{dept}</option>
              ))}
            </select>
            <input
              type="text"
              placeholder="Routing reason (at least 10 characters)"
              value={rerouteReason}
              onChange={(e) => setRerouteReason(e.target.value)}
              disabled={isSubmitting}
              className="input-control"
              style={{ flex: 1, minWidth: "200px" }}
            />
            <button type="button" onClick={handleReroute} disabled={isSubmitting} className="button secondary">
              Reroute
            </button>
          </div>
        </details>

        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
          <input 
            type="text" 
            placeholder="Reason for rejection or duplication" 
            value={note} 
            onChange={(e) => setNote(e.target.value)}
            className="input-control"
            style={{ flex: 1, minWidth: "200px" }}
          />
          <button onClick={() => handleAction("rejected")} disabled={isSubmitting} className="button secondary danger-outline">
            <X size={16} strokeWidth={1.5} /> Reject
          </button>
          <button onClick={() => handleAction("duplicate")} disabled={isSubmitting} className="button secondary">
            <Copy size={16} strokeWidth={1.5} /> Duplicate
          </button>
          <button onClick={() => handleAction("approved")} disabled={isSubmitting || !effectiveStaffId} className="button primary ok-action">
            <Check size={16} strokeWidth={1.5} /> Approve &amp; Assign
          </button>
        </div>
      </div>
    </div>
  );
}

function MetricCard({ title, value, tone }: { title: string; value: number; tone?: "brand" | "red" | "warn" | "ok" }) {
  const toneColor =
    tone === "red"
      ? "var(--red)"
      : tone === "warn"
        ? "var(--warn)"
        : tone === "ok"
          ? "var(--ok)"
          : "var(--brand)";
  return (
    <div className="stat-card" style={{ borderTop: `2px solid ${toneColor}` }}>
      <span>{title}</span>
      <strong>{value}</strong>
    </div>
  );
}

export default function AdminDashboard() {
  const { data, loading, error, refresh: refreshComplaints, pagination } = useComplaintsPage(30_000);
  const { data: staffData } = useApi<{ staff: DirectoryStaff[] }>("/api/admin/staff");
  const { data: totals, error: statsError, refresh: refreshStats } = useApi<{ stats: { total: number; pending: number; active: number; resolved: number } }>("/api/complaints/stats", 30_000);

  const refreshAll = () => {
    void refreshComplaints();
    void refreshStats();
  };
  const syncedPagination = {
    ...pagination,
    reset: () => {
      pagination.reset();
      void refreshStats();
    },
  };
  const staffNames = Object.fromEntries(
    (staffData?.staff || [])
      .filter((s): s is DirectoryStaff & { id: string } => Boolean(s.id))
      .map((s) => [s.id, `${s.full_name} (${s.email})`]),
  );
  const byRecentActivity = (a: Complaint, b: Complaint) =>
    +new Date(b.resolved_at || b.updated_at || b.created_at) - +new Date(a.resolved_at || a.updated_at || a.created_at);

  const pending = data?.complaints?.filter((c) => c.status === "pending_approval") || [];
  const active = [...(data?.complaints?.filter((c) => ["approved", "work_started", "in_progress"].includes(c.status)) || [])].sort(byRecentActivity);
  const resolved = [...(data?.complaints?.filter((c) => ["resolved", "verified"].includes(c.status)) || [])].sort(byRecentActivity);

  return (
    <AppShell role="admin">
      <ComplaintPagination pagination={syncedPagination} />
      <div className="workspace-header">
        <div>
          <h1>Admin Overview</h1>
          <p>Manage all campus issues and coordinate with staff.</p>
        </div>
        <Link href="/admin/staff" className="button primary">
          <Plus size={16} strokeWidth={1.5} /> Manage Staff
        </Link>
      </div>

      <section className="issue-card recovery-dashboard-card">
        <div><span className="eyebrow">Account security</span><h2>Password reset requests</h2>
          <p>Verify the account holder through an approved campus channel before issuing a one-time offline reset code.</p></div>
        <Link className="button secondary" href="/admin/password-resets">Review recovery requests</Link>
      </section>

      {loading && !data ? (
        <Loading />
      ) : error ? (
        <div className="notice error-notice" role="alert">{error}</div>
      ) : (
        <div className="stack-lg">
          {totals ? (
            <div className="stat-grid" style={{ marginBottom: 0 }}>
              <MetricCard title="Total tickets" value={totals.stats.total} tone="brand" />
              <MetricCard title="Pending" value={totals.stats.pending} tone="red" />
              <MetricCard title="In progress" value={totals.stats.active} tone="warn" />
              <MetricCard title="Resolved" value={totals.stats.resolved} tone="ok" />
            </div>
          ) : (
            <p className="muted">{statsError || "Loading totals…"}</p>
          )}

          <section>
            <h2 className="section-rule-pending" style={{ marginBottom: "16px" }}>
              Pending Approval ({pending.length})
            </h2>
            {pending.length > 0 ? (
              <div className="stack-md">
                {pending.map(issue => (
                  <AdminActionCard 
                    key={issue.id} 
                    issue={issue} 
                    staffList={staffData?.staff || []} 
                    onUpdate={refreshAll} 
                  />
                ))}
              </div>
            ) : (
              <p className="muted">No issues waiting for approval.</p>
            )}
          </section>

          <section className="card">
            <h2 style={{ marginBottom: "16px" }}>
              Active Tasks ({active.length})
            </h2>
            {active.length > 0 ? (
              <ComplaintTable items={active} role="admin" staffNames={staffNames} />
            ) : (
              <p className="muted">No active tasks being worked on.</p>
            )}
          </section>

          <section className="card">
            <h2 style={{ marginBottom: "16px" }}>
              Recently Resolved ({resolved.length})
            </h2>
            {resolved.length > 0 ? (
              <ComplaintTable items={resolved.slice(0, 10)} role="admin" staffNames={staffNames} />
            ) : (
              <p className="muted">No resolved issues yet.</p>
            )}
          </section>
        </div>
      )}
    </AppShell>
  );
}


"use client";
import { ComplaintPagination, useComplaintsPage } from "@/components/ComplaintPagination";
import { useApi, api, type Complaint, type StaffInvite } from "@/components/api";
import { AppShell } from "@/components/AppShell";
import { ComplaintTable } from "@/components/ComplaintTable";
import { Loading } from "@/components/UI";
import Link from "next/link";
import { Plus, Check, X, Copy } from "lucide-react";
import { useState } from "react";
import { ComplaintPhoto } from "@/components/ComplaintPhoto";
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
    const msg = `🛠️ *CampusFix Task Assignment*\n\n📌 *Issue*: ${issue.title}\n📍 *Location*: ${issue.location}\n⚠️ *Priority*: ${issue.priority.toUpperCase()}\n\nPlease check your staff dashboard and provide an ETA.`;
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
    <div style={{ padding: '1.5rem', backgroundColor: 'var(--card)', borderRadius: '12px', border: '1px solid var(--line)', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <ComplaintPhoto id={issue.id} hasPhoto={!!issue.image_path}/>
      <small>{issue.public_id||issue.id} · {dateTime(issue.created_at)}</small>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '0.75rem' }}>
        <div>
          <h3 style={{ fontSize: '1.15rem', fontWeight: 600, color: 'var(--text)', marginBottom: '0.25rem' }}>{issue.title}</h3>
          <p style={{ color: 'var(--muted)', fontSize: '0.9rem', marginBottom: '0.5rem' }}>{issue.description}</p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1rem', color: 'var(--muted)', fontSize: '0.85rem' }}>
            <span>📍 {issue.location || (issue.room_number ? `Room ${issue.room_number}` : "Not specified")}</span>
            <span>🏷️ {issue.category}</span>
            <span>🏢 {issue.department}</span>
          </div>
          {issue.stacked_count > 0 && (
            <div style={{ marginTop: '0.5rem', color: 'var(--red)', fontSize: '0.85rem', fontWeight: 600 }}>
              Historical grouped reports: {issue.stacked_count}
            </div>
          )}
        </div>
        <span style={{ padding: '0.25rem 0.75rem', borderRadius: '9999px', fontSize: '0.8rem', backgroundColor: issue.priority === 'critical' ? '#fee2e2' : 'var(--soft)', color: issue.priority === 'critical' ? 'var(--red)' : 'var(--text)', fontWeight: 600 }}>
          {issue.priority.toUpperCase()}
        </span>
      </div>

      {error && <div style={{ color: 'var(--red)', fontSize: '0.85rem' }}>{error}</div>}

      <div style={{ marginTop: '0.5rem', paddingTop: '1rem', borderTop: '1px solid var(--line)', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
            <label style={{ fontSize: '0.9rem', fontWeight: 500, color: 'var(--text)' }}>Assign Staff / Worker (Required for Approval):</label>
          </div>
          <select 
            value={effectiveStaffId} 
            onChange={(e) => setSelectedStaffId(e.target.value)}
            style={{ width: '100%', padding: '0.6rem', borderRadius: '6px', border: '1px solid var(--line)', background: 'var(--bg)', color: 'var(--text)', maxWidth: '460px' }}
          >
            <option value="">{`Select staff for ${issue.department} (${eligibleStaff.length} available)...`}</option>
            {eligibleStaff.map((staff) => (
              <option key={staff.id || staff.email || ""} value={staff.id || staff.email || ""}>
                {staff.full_name} · {staff.email} ({staff.department})
              </option>
            ))}
          </select>
          {eligibleStaff.length > 0 ? (
            <p style={{ color: 'var(--muted)', fontSize: '0.82rem', marginTop: '0.4rem' }}>
              Available staff ({eligibleStaff.length}): {eligibleStaff.map((s) => `${s.full_name} (${s.email})`).join(", ")}
            </p>
          ) : (
            <p style={{ color: 'var(--muted)', fontSize: '0.82rem', marginTop: '0.4rem' }}>
              No active staff in {issue.department} mapped to this hostel. Add staff under Manage Staff or reroute the department below.
            </p>
          )}
        </div>

        <details style={{ fontSize: '0.85rem' }}>
          <summary style={{ cursor: 'pointer', color: 'var(--muted)', fontWeight: 500 }}>Reroute department</summary>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center', marginTop: '0.6rem' }}>
            <select
              value={rerouteDept}
              onChange={(e) => setRerouteDept(e.target.value)}
              disabled={isSubmitting}
              style={{ padding: '0.55rem', borderRadius: '6px', border: '1px solid var(--line)', background: 'var(--bg)', color: 'var(--text)' }}
            >
              {DEPARTMENTS.map((dept) => (
                <option key={dept} value={dept}>{dept}</option>
              ))}
            </select>
            <input
              type="text"
              placeholder="Routing reason (at least 10 characters)..."
              value={rerouteReason}
              onChange={(e) => setRerouteReason(e.target.value)}
              disabled={isSubmitting}
              style={{ flex: 1, padding: '0.55rem', borderRadius: '6px', border: '1px solid var(--line)', background: 'var(--bg)', color: 'var(--text)', minWidth: '200px' }}
            />
            <button type="button" onClick={handleReroute} disabled={isSubmitting} className="button secondary">
              Reroute
            </button>
          </div>
        </details>

        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
          <input 
            type="text" 
            placeholder="Reason for rejection or duplication..." 
            value={note} 
            onChange={(e) => setNote(e.target.value)}
            style={{ flex: 1, padding: '0.6rem', borderRadius: '6px', border: '1px solid var(--line)', background: 'var(--bg)', color: 'var(--text)', minWidth: '200px' }}
          />
          <button onClick={() => handleAction("rejected")} disabled={isSubmitting} className="button secondary" style={{ color: 'var(--red)', borderColor: 'var(--red)', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            <X size={16} /> Reject
          </button>
          <button onClick={() => handleAction("duplicate")} disabled={isSubmitting} className="button secondary" style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            <Copy size={16} /> Duplicate
          </button>
          <button onClick={() => handleAction("approved")} disabled={isSubmitting || !effectiveStaffId} className="button primary" style={{ backgroundColor: '#16a34a', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            <Check size={16} /> Approve & Assign
          </button>
        </div>
      </div>
    </div>
  );
}

function MetricCard({ title, value, color }: { title: string, value: number, color: string }) {
  return (
    <div style={{ padding: '1.5rem', backgroundColor: 'var(--card)', borderRadius: '12px', border: `1px solid var(--line)`, borderTop: `4px solid ${color}`, display: 'flex', flexDirection: 'column' }}>
      <span style={{ fontSize: '0.9rem', color: 'var(--muted)', fontWeight: 500 }}>{title}</span>
      <span style={{ fontSize: '2rem', fontWeight: 700, color: 'var(--text)', marginTop: '0.5rem' }}>{value}</span>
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
          <Plus size={16} /> Manage Staff
        </Link>
      </div>

      <section className="issue-card recovery-dashboard-card">
        <div><span className="eyebrow">ACCOUNT SECURITY</span><h2>Password reset requests</h2>
          <p>Verify the account holder through an approved campus channel before issuing a one-time offline reset code.</p></div>
        <Link className="button secondary" href="/admin/password-resets">Review recovery requests</Link>
      </section>

      {loading && !data ? (
        <Loading />
      ) : error ? (
        <div className="error-message">{error}</div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
          {/* Dashboard Metrics */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem' }}>
            {totals ? <><MetricCard title="Total tickets" value={totals.stats.total} color="#3b82f6" />
            <MetricCard title="Pending" value={totals.stats.pending} color="var(--red)" />
            <MetricCard title="In progress" value={totals.stats.active} color="#f59e0b" />
            <MetricCard title="Resolved" value={totals.stats.resolved} color="#10b981" /></> : <p>{statsError || "Loading totals…"}</p>}
          </div>

          <section>
            <h2 style={{ marginBottom: '1rem', color: 'var(--red)', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              Pending Approval ({pending.length})
            </h2>
            {pending.length > 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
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
            <h2 style={{ marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              Active Tasks ({active.length})
            </h2>
            {active.length > 0 ? (
              <ComplaintTable items={active} role="admin" staffNames={staffNames} />
            ) : (
              <p className="muted">No active tasks being worked on.</p>
            )}
          </section>

          <section className="card">
            <h2 style={{ marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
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


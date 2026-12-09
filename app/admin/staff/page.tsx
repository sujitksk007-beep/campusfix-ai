"use client";
import { AppShell } from "@/components/AppShell";
import { useApi, api, type StaffInvite, type Hostel } from "@/components/api";
import { ErrorMessage, Loading } from "@/components/UI";
import { STAFF_DEPARTMENTS } from "@/lib/priority";
import { useState } from "react";
import { Phone, UserPlus, Trash2 } from "lucide-react";

export default function StaffManagement() {
  const { data: staffData, loading, error, refresh } = useApi<{ staff: StaffInvite[] }>("/api/admin/staff");
  const { data: hostelsData } = useApi<{ hostels: Hostel[] }>("/api/hostels");
  
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [name, setName] = useState("");
  const [department, setDepartment] = useState("IT Services");
  const [selectedHostels, setSelectedHostels] = useState<string[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [addError, setAddError] = useState("");
  const [addSuccess, setAddSuccess] = useState("");
  const [invitationUrl, setInvitationUrl] = useState("");
  const [copiedInvitation, setCopiedInvitation] = useState(false);

  const handleHostelToggle = (hostelId: string) => {
    setSelectedHostels(prev => 
      prev.includes(hostelId) ? prev.filter(id => id !== hostelId) : [...prev, hostelId]
    );
  };

  const handleAddStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedHostels.length === 0) {
      setAddError("Please select at least one assigned hostel.");
      return;
    }
    
    setIsSubmitting(true);
    setAddError("");
    setAddSuccess("");
    setInvitationUrl("");

    try {
      const result = await api<{ staff: StaffInvite; invite_error?: string; activation_required?: boolean; invitation_url?: string }>("/api/admin/staff", {
        method: "POST",
        body: JSON.stringify({ email, name, whatsapp_number: phone, department, hostel_ids: selectedHostels })
      });
      setInvitationUrl(result.invitation_url || "");
      setCopiedInvitation(false);
      if (result.invite_error) setAddError(`Staff account saved. ${result.invite_error}`);
      setAddSuccess(result.invitation_url ? `Staff account saved. ${result.invite_error ? "Copy and privately share this one-time setup link (expires in 48 hours):" : `Invitation email sent to ${email}. You can also copy this one-time link (expires in 48 hours):`}` : `Saved ${name}. Use Staff invitations for a new invitation or password recovery.`);
      setEmail("");
      setPhone("");
      setName("");
      setSelectedHostels([]);
      refresh();
    } catch (err) {
      setAddError(err instanceof Error ? err.message : "Failed to add staff");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRevoke = async (emailToRevoke: string) => {
    if (!confirm(`Are you sure you want to revoke access for ${emailToRevoke}?`)) return;
    try {
      const result=await api<{warning?:string}>(`/api/admin/staff?email=${encodeURIComponent(emailToRevoke)}`, { method: "DELETE" });
      if(result.warning)setAddError(result.warning);
      refresh();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to revoke access");
    }
  };

  return (
    <AppShell role="admin">
      <div className="workspace-header">
        <div>
          <h1>Staff Directory</h1>
          <p>Assign and manage campus staff by their email, department, and hostel locations.</p>
          <a href="/admin/activation" className="text-button">Reissue invitation or recover staff access</a>
        </div>
      </div>

      <div className="admin-grid">
        <section>
          <div className="card" style={{ padding: 0, overflow: "hidden" }}>
            {loading ? <Loading /> : error ? <div style={{ padding: "24px" }}><ErrorMessage message={error} /></div> : (
              <div className="table-wrap" style={{ margin: 0, borderTop: 0, borderRadius: "12px" }}>
                <table>
                  <thead>
                    <tr>
                      <th>Name &amp; Email</th>
                      <th>Department &amp; Hostels</th>
                      <th>Phone</th>
                      <th>Status</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {staffData?.staff?.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="muted" style={{ padding: "48px 20px", textAlign: "center" }}>No staff members found.</td>
                      </tr>
                    ) : (
                      staffData?.staff?.map(staff => (
                        <tr key={staff.email}>
                          <td style={{ fontWeight: 500 }}>
                            <div style={{ color: "var(--text)" }}>{staff.full_name}</div>
                            <div className="muted" style={{ fontSize: "12px", marginTop: "4px", fontWeight: 400 }}>{staff.email}</div>
                          </td>
                          <td className="muted">
                            <div style={{ fontWeight: 500, color: "var(--text)", marginBottom: "6px" }}>{staff.department}</div>
                            <div style={{ fontSize: "12px", display: "flex", gap: "4px", flexWrap: "wrap" }}>
                              {staff.hostel_ids?.length > 0 ? staff.hostel_ids.map(hid => {
                                const hname = hostelsData?.hostels?.find(h => h.id === hid)?.name || "Hostel";
                                return <span key={hid} style={{ background: "var(--soft)", border: "1px solid var(--line)", padding: "2px 6px", borderRadius: "6px" }}>{hname}</span>;
                              }) : <span style={{ color: "var(--red)" }}>Unassigned</span>}
                            </div>
                          </td>
                          <td className="muted">
                            <div className="meta-item">
                              <Phone size={14} strokeWidth={1.5} /> {staff.phone || "N/A"}
                            </div>
                          </td>
                          <td>
                            <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                              <button className="button secondary small-button" onClick={()=>{setEmail(staff.email);setName(staff.full_name);setPhone(staff.phone||"");setDepartment(staff.department);setSelectedHostels(staff.hostel_ids||[]);setAddSuccess("Edit the form, then save to update responsibilities or reactivate access.");}}>{staff.active?"Edit":"Reactivate"}</button>
                              <span className={`badge ${staff.active ? "badge-resolved" : ""}`}>
                                <span /> {staff.activation_status === "PENDING_ACTIVATION" ? "Invited" : staff.active ? "Active" : "Inactive"}
                              </span>
                            </div>
                          </td>
                          <td>
                            <button onClick={() => handleRevoke(staff.email)} title="Revoke Access" className="icon-button" style={{ color: "var(--red)" }}>
                              <Trash2 size={15} strokeWidth={1.5} />
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>

        <section>
          <div className="card" style={{ position: "sticky", top: "24px" }}>
            <h2 style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "20px" }}>
              <UserPlus size={18} strokeWidth={1.5} /> Invite or update staff
            </h2>

            {addError && <div className="notice error-notice" role="alert">{addError}</div>}
            {addSuccess && <div className="notice success-notice" role="status" style={{ overflowWrap: "anywhere" }}><div>{addSuccess}{invitationUrl && <div style={{ marginTop: "8px" }}><a href={invitationUrl} target="_blank" rel="noreferrer" className="recovery-login-link">Open staff setup</a><div className="mono" style={{ marginTop: "6px", userSelect: "all", fontSize: "12px" }}>{invitationUrl}</div><button type="button" className="button secondary small-button" style={{ marginTop: "8px" }} onClick={async()=>{try{await navigator.clipboard.writeText(invitationUrl);setCopiedInvitation(true);}catch{setAddError("Select the invitation URL above and copy it manually.");}}}>{copiedInvitation?"Invitation link copied":"Copy invitation link"}</button></div>}</div></div>}

            <form onSubmit={handleAddStaff} className="form-stack">
              <label>
                Full Name
                <input required type="text" value={name} onChange={e => setName(e.target.value)} placeholder="Ramesh Kumar" />
              </label>

              <label>
                Email Address (Required for login)
                <input required type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="ramesh@campusfix.local" />
              </label>

              <label>
                Phone (optional)
                <input type="tel" value={phone} onChange={e => setPhone(e.target.value)} placeholder="+919876543210" pattern="^\+[1-9]\d{1,14}$" title="Start with country code e.g. +91" />
              </label>

              <label>
                Department
                <select value={department} onChange={e => setDepartment(e.target.value)}>
                  {STAFF_DEPARTMENTS.map(dept => (
                    <option key={dept} value={dept}>{dept}</option>
                  ))}
                </select>
              </label>

              <div>
                <span className="field-label" style={{ marginBottom: "6px" }}>Hostel Assignments (Select at least one)</span>
                <div className="stack-sm" style={{ maxHeight: "160px", overflowY: "auto", padding: "10px", border: "1px solid var(--line)", borderRadius: "8px", background: "var(--bg)" }}>
                  {hostelsData?.hostels?.map(hostel => (
                    <label key={hostel.id} style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "13px", color: "var(--text)", cursor: "pointer", fontWeight: 400 }}>
                      <input
                        type="checkbox"
                        checked={selectedHostels.includes(hostel.id)}
                        onChange={() => handleHostelToggle(hostel.id)}
                        style={{ width: "16px", height: "16px" }}
                      />
                      {hostel.name}
                    </label>
                  ))}
                </div>
              </div>

              <button type="submit" className="button primary" disabled={isSubmitting}>
                {isSubmitting ? "Saving & sending…" : "Save staff & send invitation"}
              </button>
            </form>
          </div>
        </section>
      </div>
    </AppShell>
  );
}


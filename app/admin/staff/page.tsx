"use client";
import { AppShell } from "@/components/AppShell";
import { useApi, api, type StaffInvite, type Hostel } from "@/components/api";
import { Loading } from "@/components/UI";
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
          <a href="/admin/activation">Reissue invitation or recover staff access</a>
        </div>
      </div>

      <div className="admin-grid">
        <section>
          <div style={{ background: 'var(--card)', borderRadius: '12px', border: '1px solid var(--line)', overflowX: 'auto' }}>
            {loading ? <Loading /> : error ? <div style={{ color: '#E50914', padding: '2rem' }}>{error}</div> : (
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
                <thead style={{ background: 'var(--soft)', borderBottom: '1px solid var(--line)' }}>
                  <tr>
                    <th style={{ padding: '1rem', fontWeight: 600, color: 'var(--muted)', fontSize: '0.85rem' }}>Name & Email</th>
                    <th style={{ padding: '1rem', fontWeight: 600, color: 'var(--muted)', fontSize: '0.85rem' }}>Department & Hostels</th>
                    <th style={{ padding: '1rem', fontWeight: 600, color: 'var(--muted)', fontSize: '0.85rem' }}>Phone</th>
                    <th style={{ padding: '1rem', fontWeight: 600, color: 'var(--muted)', fontSize: '0.85rem' }}>Status</th>
                    <th style={{ padding: '1rem', fontWeight: 600, color: 'var(--muted)', fontSize: '0.85rem' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {staffData?.staff?.length === 0 ? (
                    <tr>
                      <td colSpan={5} style={{ padding: '4rem 2rem', textAlign: 'center', color: 'var(--muted)' }}>No staff members found.</td>
                    </tr>
                  ) : (
                    staffData?.staff?.map(staff => (
                      <tr key={staff.email} style={{ borderBottom: '1px solid var(--line)' }}>
                        <td style={{ padding: '1rem', fontWeight: 500 }}>
                          <div style={{ color: 'var(--text)' }}>{staff.full_name}</div>
                          <div style={{ color: 'var(--muted)', fontSize: '0.85rem', marginTop: '4px' }}>{staff.email}</div>
                        </td>
                        <td style={{ padding: '1rem', color: 'var(--muted)' }}>
                          <div style={{ fontWeight: 500, color: 'var(--text)', marginBottom: '4px' }}>{staff.department}</div>
                          <div style={{ fontSize: '0.8rem', display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                            {staff.hostel_ids?.length > 0 ? staff.hostel_ids.map(hid => {
                              const hname = hostelsData?.hostels?.find(h => h.id === hid)?.name || 'Hostel';
                              return <span key={hid} style={{ background: 'var(--soft)', padding: '2px 6px', borderRadius: '4px' }}>{hname}</span>;
                            }) : <span style={{ color: '#E50914' }}>Unassigned</span>}
                          </div>
                        </td>
                        <td style={{ padding: '1rem', color: 'var(--muted)' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                            <Phone size={14}/> {staff.phone || 'N/A'}
                          </div>
                        </td>
                        <td style={{ padding: '1rem' }}>
                          <button className="button secondary" onClick={()=>{setEmail(staff.email);setName(staff.full_name);setPhone(staff.phone||"");setDepartment(staff.department);setSelectedHostels(staff.hostel_ids||[]);setAddSuccess("Edit the form, then save to update responsibilities or reactivate access.");}}>{staff.active?"Edit":"Reactivate"}</button>
                          <span style={{ padding: '0.25rem 0.6rem', borderRadius: '9999px', fontSize: '0.8rem', fontWeight: 600, backgroundColor: staff.active ? '#16a34a20' : 'var(--line)', color: staff.active ? '#16a34a' : 'var(--muted)' }}>
                            {staff.activation_status === 'PENDING_ACTIVATION' ? 'Invited' : staff.active ? 'Active' : 'Inactive'}
                          </span>
                        </td>
                        <td style={{ padding: '1rem' }}>
                          <button onClick={() => handleRevoke(staff.email)} title="Revoke Access" style={{ background: 'none', border: 'none', color: '#E50914', cursor: 'pointer', padding: '0.5rem', borderRadius: '4px' }}>
                            <Trash2 size={16} />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            )}
          </div>
        </section>

        <section>
          <div style={{ background: 'var(--card)', padding: '1.5rem', borderRadius: '12px', border: '1px solid var(--line)', position: 'sticky', top: '2rem' }}>
            <h2 style={{ fontSize: '1.1rem', display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '1.5rem', color: 'var(--text)' }}>
              <UserPlus size={18}/> Invite or update staff
            </h2>
            
            {addError && <div style={{ color: '#E50914', marginBottom: '1rem', fontSize: '0.9rem', background: '#E5091410', padding: '0.75rem', borderRadius: '8px' }}>{addError}</div>}
            {addSuccess && <div style={{ color: '#16a34a', marginBottom: '1rem', fontSize: '0.9rem', background: '#16a34a10', overflowWrap: 'anywhere', padding: '0.75rem', borderRadius: '8px' }}>{addSuccess}{invitationUrl && <div><a href={invitationUrl} target="_blank" rel="noreferrer">Open staff setup</a><div style={{ marginTop: 6, userSelect: "all" }}>{invitationUrl}</div><button type="button" className="button secondary" style={{ marginTop: 8 }} onClick={async()=>{try{await navigator.clipboard.writeText(invitationUrl);setCopiedInvitation(true);}catch{setAddError("Select the invitation URL above and copy it manually.");}}}>{copiedInvitation?"Invitation link copied":"Copy invitation link"}</button></div>}</div>}

            <form onSubmit={handleAddStaff} style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              <div>
                <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.85rem', fontWeight: 600, color: 'var(--muted)' }}>Full Name</label>
                <input required type="text" value={name} onChange={e => setName(e.target.value)} style={{ width: '100%', padding: '0.65rem', borderRadius: '6px', border: '1px solid var(--line)', background: 'var(--bg)', color: 'var(--text)' }} placeholder="Ramesh Kumar" />
              </div>

              <div>
                <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.85rem', fontWeight: 600, color: 'var(--muted)' }}>Email Address (Required for login)</label>
                <input required type="email" value={email} onChange={e => setEmail(e.target.value)} style={{ width: '100%', padding: '0.65rem', borderRadius: '6px', border: '1px solid var(--line)', background: 'var(--bg)', color: 'var(--text)' }} placeholder="ramesh@campusfix.local" />
              </div>
              
              <div>
                <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.85rem', fontWeight: 600, color: 'var(--muted)' }}>Phone (optional)</label>
                <input type="tel" value={phone} onChange={e => setPhone(e.target.value)} style={{ width: '100%', padding: '0.65rem', borderRadius: '6px', border: '1px solid var(--line)', background: 'var(--bg)', color: 'var(--text)' }} placeholder="+919876543210" pattern="^\+[1-9]\d{1,14}$" title="Start with country code e.g. +91" />
              </div>

              <div>
                <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.85rem', fontWeight: 600, color: 'var(--muted)' }}>Department</label>
                <select value={department} onChange={e => setDepartment(e.target.value)} style={{ width: '100%', padding: '0.65rem', borderRadius: '6px', border: '1px solid var(--line)', background: 'var(--bg)', color: 'var(--text)' }}>
                  <option value="IT Services">IT Services</option>
                  <option value="Civil Maintenance">Civil Maintenance</option>
                  <option value="Electrical Maintenance">Electrical Maintenance</option>
                  <option value="Housekeeping">Housekeeping</option>
                  <option value="Security">Security</option>
                  <option value="Campus Administration">Campus Administration</option>
                </select>
              </div>

              <div>
                <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.85rem', fontWeight: 600, color: 'var(--muted)' }}>Hostel Assignments (Select at least one)</label>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', maxHeight: '150px', overflowY: 'auto', padding: '0.5rem', border: '1px solid var(--line)', borderRadius: '6px', background: 'var(--bg)' }}>
                  {hostelsData?.hostels?.map(hostel => (
                    <label key={hostel.id} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.85rem', color: 'var(--text)', cursor: 'pointer' }}>
                      <input 
                        type="checkbox" 
                        checked={selectedHostels.includes(hostel.id)} 
                        onChange={() => handleHostelToggle(hostel.id)} 
                        style={{ width: '16px', height: '16px' }}
                      />
                      {hostel.name}
                    </label>
                  ))}
                </div>
              </div>

              <button type="submit" className="button primary" disabled={isSubmitting} style={{ marginTop: '0.5rem' }}>
                {isSubmitting ? "Saving & sending..." : "Save staff & send invitation"}
              </button>
            </form>
          </div>
        </section>
      </div>
    </AppShell>
  );
}


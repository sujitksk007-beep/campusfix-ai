"use client";

import { AppShell } from "@/components/AppShell";
import { Building2, Plus } from "lucide-react";
import { useApi, api, type Hostel } from "@/components/api";
import { useState } from "react";
import { Loading } from "@/components/UI";

type HostelForm = { name: string; category: string; floor_numbering: "ground" | "one" };
const emptyForm: HostelForm = { name: "", category: "Boys Hostel", floor_numbering: "ground" };

export default function HostelsPage() {
  const { data, loading, error, refresh } = useApi<{ hostels: Hostel[] }>("/api/admin/hostels");
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Hostel | null>(null);
  const [form, setForm] = useState<HostelForm>(emptyForm);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState("");
  const [notice, setNotice] = useState("");
  const hostels = data?.hostels ?? [];

  function openCreate() {
    setEditing(null); setForm(emptyForm); setFormError(""); setNotice(""); setFormOpen(true);
  }

  function openEdit(hostel: Hostel) {
    setEditing(hostel);
    setForm({ name: hostel.name, category: hostel.description || "Boys Hostel", floor_numbering: hostel.floor_numbering || "ground" });
    setFormError(""); setNotice(""); setFormOpen(true);
  }

  async function saveHostel(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true); setFormError(""); setNotice("");
    try {
      if (editing) {
        await api(`/api/hostels/${editing.id}`, { method: "PATCH", body: JSON.stringify({ name: form.name, description: form.category }) });
        setNotice("Hostel details saved.");
      } else {
        await api("/api/admin/hostels", { method: "POST", body: JSON.stringify({ name: form.name, description: form.category, floor_numbering: form.floor_numbering }) });
        setNotice("Hostel created with its eight floors.");
      }
      setFormOpen(false); setEditing(null); setForm(emptyForm); await refresh();
    } catch (failure) {
      setFormError(failure instanceof Error ? failure.message : "The hostel could not be saved.");
    } finally { setSubmitting(false); }
  }

  async function toggleArchive(hostel: Hostel) {
    setFormError(""); setNotice("");
    try {
      await api(`/api/hostels/${hostel.id}`, { method: "PATCH", body: JSON.stringify({ active: !hostel.active }) });
      setNotice(hostel.active ? "Hostel archived. Its history was preserved." : "Hostel restored.");
      await refresh();
    } catch (failure) { setFormError(failure instanceof Error ? failure.message : "The hostel status could not be changed."); }
  }

  return (
    <AppShell role="admin">
      <section className="hostel-management">
        <header className="hostel-management-header">
          <div><span className="eyebrow">Campus operations</span><h1>Hostels &amp; Buildings</h1><p>Manage residential buildings, floor layouts and availability.</p></div>
          <button onClick={openCreate} className="button primary"><Plus size={16} /> Add Hostel</button>
        </header>

        {(formError || error) && <p className="hostel-message hostel-message-error" role="alert">{formError || error}</p>}
        {notice && <p className="hostel-message hostel-message-success" role="status">{notice}</p>}

        {formOpen && <section className="hostel-form-card" aria-labelledby="hostel-form-heading">
          <div className="hostel-form-heading"><div><span className="eyebrow">{editing ? "Update details" : "New building"}</span><h2 id="hostel-form-heading">{editing ? "Edit hostel" : "Add a hostel or building"}</h2></div><button className="button secondary" type="button" onClick={() => { setFormOpen(false); setEditing(null); setFormError(""); }}>Cancel</button></div>
          <form className="hostel-form-grid" onSubmit={saveHostel}>
            <label>Hostel name<input value={form.name} onChange={event => setForm({ ...form, name: event.target.value })} minLength={2} maxLength={120} placeholder="e.g. Gargi Bhavan" required autoComplete="organization" /></label>
            <label>Category<select value={form.category} onChange={event => setForm({ ...form, category: event.target.value })} required>
              <option value="Boys Hostel">Boys Hostel</option><option value="Girls Hostel">Girls Hostel</option><option value="Academic Block">Academic Block</option><option value="Staff Quarters">Staff Quarters</option>
            </select></label>
            {!editing && <label>Floor configuration<select value={form.floor_numbering} onChange={event => setForm({ ...form, floor_numbering: event.target.value as HostelForm["floor_numbering"] })} required>
              <option value="ground">Ground Floor + Floors 1–7</option><option value="one">Floors 1–8</option>
            </select><small>Eight floor records are created with the hostel.</small></label>}
            <div className="hostel-form-actions"><button className="button primary" disabled={submitting}>{submitting ? "Saving…" : editing ? "Save changes" : "Create hostel"}</button></div>
          </form>
        </section>}

        {loading ? <div className="hostel-loading"><Loading message="Loading hostel records…" /></div> : error ? null : hostels.length === 0 ? (
          <section className="hostel-empty-state"><Building2 size={30} /><h2>No hostels yet</h2><p>Add a campus hostel or building to begin managing floors and rooms.</p><button className="button primary" onClick={openCreate}><Plus size={16} /> Add first hostel</button></section>
        ) : <div className="hostel-card-grid">{hostels.map(hostel => <article className="hostel-card" key={hostel.id}>
          <div className="hostel-card-title"><span className="hostel-icon"><Building2 size={20} /></span><div><h2>{hostel.name}</h2><p>{hostel.description || "Building"}</p></div><span className={`hostel-status ${hostel.active ? "is-active" : "is-archived"}`}>{hostel.active ? "Active" : "Archived"}</span></div>
          <dl className="hostel-metadata"><div><dt>Floor layout</dt><dd>{hostel.floor_numbering === "one" ? "Floors 1–8" : "Ground Floor + Floors 1–7"}</dd></div><div><dt>Floors</dt><dd>{hostel.floor_count ?? hostel.floors?.length ?? 0}</dd></div><div><dt>Rooms</dt><dd>{hostel.room_count ?? 0}</dd></div></dl>
          {hostel.floors?.length ? <p className="hostel-floor-summary">{hostel.floors.map(floor => floor.label).join(" · ")}</p> : null}
          <div className="hostel-card-actions"><button className="button secondary" onClick={() => openEdit(hostel)}>Edit details</button><button className="button secondary" onClick={() => void toggleArchive(hostel)}>{hostel.active ? "Archive" : "Restore"}</button></div>
        </article>)}</div>}
      </section>
    </AppShell>
  );
}

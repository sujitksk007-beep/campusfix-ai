"use client";
import { AppShell } from "@/components/AppShell";
import { Building2, Plus, Loader2 } from "lucide-react";
import { useApi, api, type Hostel } from "@/components/api";
import { useState } from "react";
import { Loading } from "@/components/UI";

export default function HostelsPage() {
  const { data, loading, error, refresh } = useApi<{ hostels: Hostel[] }>("/api/admin/hostels");
  
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ name: "", category: "Boys Hostel",floor_numbering:"ground" });
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState("");

  const hostels = data?.hostels || [];
  
  // Categorize hostels
  const boysHostels = hostels.filter(h => h.description === "Boys Hostel");
  const girlsHostels = hostels.filter(h => h.description === "Girls Hostel");
  const otherHostels = hostels.filter(h => h.description !== "Boys Hostel" && h.description !== "Girls Hostel");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFormError("");
    try {
      await api("/api/admin/hostels", {
        method: "POST",
        body: JSON.stringify({ name: form.name, description: form.category,floor_numbering:form.floor_numbering })
      });
      refresh();
      setAdding(false);
      setForm({ name: "", category: "Boys Hostel",floor_numbering:"ground" });
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Failed to add hostel.");
    } finally {
      setSubmitting(false);
    }
  };

  const renderHostelGrid = (list: Hostel[], title: string, accentColor: string) => {
    if (list.length === 0) return null;
    return (
      <div style={{ marginBottom: "3rem" }}>
        <h2 style={{ fontSize: "1.25rem", fontWeight: 600, color: "var(--text)", marginBottom: "1.25rem", borderBottom: `2px solid ${accentColor}`, paddingBottom: "0.5rem", display: "inline-block" }}>{title}</h2>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 280px), 1fr))", gap: "1.5rem" }}>
          {list.map((h) => (
            <div key={h.id} style={{ background: "var(--card)", border: "1px solid var(--line)", borderRadius: "12px", padding: "1.5rem", display: "flex", flexDirection: "column", gap: "1rem" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
                <span style={{ background: `${accentColor}20`, borderRadius: "8px", padding: "10px", display: "grid", placeItems: "center" }}>
                  <Building2 size={22} color={accentColor} />
                </span>
                <div>
                  <h3 style={{ margin: 0, fontSize: "1.1rem", color: "var(--text)" }}>{h.name}</h3>
                  <p style={{ margin: 0, color: "var(--muted)", fontSize: "0.85rem" }}>{h.description} · {h.active ? "Active" : "Archived"}</p>
                  <button className="button secondary" onClick={async()=>{const name=window.prompt("Hostel name",h.name);if(!name)return;try{await api(`/api/hostels/${h.id}`,{method:"PATCH",body:JSON.stringify({name})});refresh();}catch(e){setFormError(e instanceof Error?e.message:"Update failed.");}}}>Edit name</button>
                  <button className="button secondary" onClick={async()=>{if(!window.confirm(h.active?"Archive this hostel? Active complaints and assigned students must be cleared first. History is preserved.":"Restore this hostel to student selections?"))return;try{await api(`/api/hostels/${h.id}`,{method:"PATCH",body:JSON.stringify({active:!h.active})});refresh();}catch(e){setFormError(e instanceof Error?e.message:"Update failed.");}}}>{h.active?"Archive hostel":"Restore hostel"}</button>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  };

  return (
    <AppShell role="admin">
      <div className="workspace-header">
        <div>
          <h1>Hostels & Buildings</h1>
          <p>Manage campus residential buildings.</p>
        </div>
        <button onClick={() => setAdding(!adding)} className="button primary">
          <Plus size={16} /> Add Hostel
        </button>
      </div>

      {formError && <p role="alert">{formError}</p>}
      {adding && (
        <div style={{ background: "var(--card)", padding: "24px", borderRadius: "12px", border: "1px solid var(--line)", marginBottom: "2rem" }}>
          <h2 style={{ fontSize: "1.1rem", marginBottom: "1.5rem" }}>Add New Hostel</h2>
          {formError && <div style={{ color: "#E50914", padding: "10px", background: "#E5091410", borderRadius: "8px", marginBottom: "1rem" }}>{formError}</div>}
          <label>Floor numbering<select value={form.floor_numbering} onChange={e=>setForm({...form,floor_numbering:e.target.value})}><option value="ground">Ground Floor + Floors 1–7</option><option value="one">Floors 1–8</option></select></label><form onSubmit={handleSubmit} style={{ display: "flex", gap: "1rem", alignItems: "flex-end", flexWrap: "wrap" }}>
            <div style={{ flex: 1, minWidth: "200px" }}>
              <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 600, color: "var(--muted)", marginBottom: "0.5rem" }}>Hostel Name</label>
              <input required value={form.name} onChange={e => setForm({...form, name: e.target.value})} placeholder="e.g. Gargi Bhavan" style={{ width: "100%", padding: "0.7rem", borderRadius: "8px", border: "1px solid var(--line)", background: "var(--bg)", color: "var(--text)" }} />
            </div>
            <div style={{ flex: 1, minWidth: "200px" }}>
              <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 600, color: "var(--muted)", marginBottom: "0.5rem" }}>Category</label>
              <select value={form.category} onChange={e => setForm({...form, category: e.target.value})} style={{ width: "100%", padding: "0.7rem", borderRadius: "8px", border: "1px solid var(--line)", background: "var(--bg)", color: "var(--text)" }}>
                <option value="Boys Hostel">Boys Hostel</option>
                <option value="Girls Hostel">Girls Hostel</option>
                <option value="Academic Block">Academic Block</option>
                <option value="Staff Quarters">Staff Quarters</option>
              </select>
            </div>
            <button type="submit" disabled={submitting} className="button primary" style={{ minWidth: "120px" }}>
              {submitting ? <Loader2 size={16} className="spin" /> : "Save"}
            </button>
          </form>
        </div>
      )}

      {loading ? (
        <Loading />
      ) : error ? (
        <div style={{ color: "#E50914" }}>{error}</div>
      ) : hostels.length === 0 ? (
        <div style={{ textAlign: "center", padding: "4rem 2rem", color: "var(--muted)" }}>
          <p>No hostels found.</p>
        </div>
      ) : (
        <>
          {renderHostelGrid(boysHostels, "Boys Hostels", "#3b82f6")}
          {renderHostelGrid(girlsHostels, "Girls Hostels", "#e879f9")}
          {renderHostelGrid(otherHostels, "Other Buildings", "#64748b")}
        </>
      )}
    </AppShell>
  );
}


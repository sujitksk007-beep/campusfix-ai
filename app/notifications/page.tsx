"use client";
import { AppShell, useProfile } from "@/components/AppShell";
import { useApi, api, type Notification } from "@/components/api";
import { Loading } from "@/components/UI";
import { Bell, CheckCheck } from "lucide-react";
import { useState } from "react";

export default function NotificationsPage() {
  const profile = useProfile();
  const { data, loading, error, refresh } = useApi<{ notifications: Notification[] }>("/api/notifications");
  const [marking, setMarking] = useState(false);
  const [markError, setMarkError] = useState("");

  const handleMarkAll = async () => {
    setMarking(true);
    setMarkError("");
    try {
      await api("/api/notifications", { method: "PATCH" });
      window.dispatchEvent(new Event("campusfix:notifications"));
      refresh();
    } catch (failure) {
      setMarkError(failure instanceof Error ? failure.message : "Notifications could not be updated.");
    } finally {
      setMarking(false);
    }
  };

  const notifications = data?.notifications ?? [];
  const unread = notifications.filter(n => !n.is_read);

  return (
    <AppShell role={profile?.role}>
      <div className="workspace-header">
        <div>
          <h1>Notifications</h1>
          <p>{unread.length} unread notification{unread.length !== 1 ? "s" : ""}.</p>
        </div>
        {unread.length > 0 && (
          <button onClick={handleMarkAll} disabled={marking} className="button secondary" style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <CheckCheck size={16} /> {marking ? "Marking..." : "Mark all as read"}
          </button>
        )}
      </div>
      {markError && <p role="alert" className="auth-form-error">{markError}</p>}

      {loading ? <Loading /> : error ? (
        <div style={{ color: "#E50914" }}>{error}</div>
      ) : notifications.length === 0 ? (
        <div style={{ textAlign: "center", padding: "4rem 2rem", color: "var(--muted)" }}>
          <Bell size={48} strokeWidth={1} style={{ marginBottom: "1rem" }} />
          <p>No notifications yet.</p>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
          {notifications.map(n => (
            <div key={n.id} style={{ background: "var(--card)", border: `1px solid ${n.is_read ? "var(--line)" : "#E50914"}`, borderRadius: "10px", padding: "1rem 1.25rem", display: "flex", gap: "1rem", alignItems: "flex-start" }}>
              <span style={{ width: "8px", height: "8px", borderRadius: "50%", background: n.is_read ? "var(--muted)" : "#E50914", flexShrink: 0, marginTop: "6px" }} />
              <div style={{ flex: 1 }}>
                <p style={{ margin: 0, fontWeight: n.is_read ? 400 : 600, color: "var(--text)" }}>{n.title}</p>
                <p style={{ margin: "0.2rem 0 0.25rem", color: "var(--muted)", fontSize: "0.9rem" }}>{n.body}</p>
                <p style={{ margin: 0, fontSize: "0.8rem", color: "var(--muted)" }}>{new Date(n.created_at).toLocaleString("en-IN")}</p>
              </div>
            </div>
          ))}
        </div>
      )}
    </AppShell>
  );
}

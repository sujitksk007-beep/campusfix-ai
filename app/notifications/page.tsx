"use client";
import { AppShell, useProfile } from "@/components/AppShell";
import { useApi, api, type Notification } from "@/components/api";
import { EmptyState, ErrorMessage, Loading } from "@/components/UI";
import { CheckCheck } from "lucide-react";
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
          <button onClick={handleMarkAll} disabled={marking} className="button secondary">
            <CheckCheck size={16} strokeWidth={1.5} /> {marking ? "Marking…" : "Mark all as read"}
          </button>
        )}
      </div>
      {markError && <p role="alert" className="auth-form-error">{markError}</p>}

      {loading ? <Loading /> : error ? (
        <ErrorMessage message={error} />
      ) : notifications.length === 0 ? (
        <EmptyState title="No notifications yet" description="Complaint assignment and resolution updates will appear here." />
      ) : (
        <div className="stack-sm">
          {notifications.map(n => (
            <div key={n.id} className={n.is_read ? "notification-item" : "notification-item is-unread"}>
              <span className="notification-dot" />
              <div style={{ flex: 1 }}>
                <p style={{ margin: 0, fontWeight: n.is_read ? 400 : 500, color: "var(--text)" }}>{n.title}</p>
                <p style={{ margin: "4px 0", color: "var(--secondary)", fontSize: "13px" }}>{n.body}</p>
                <p className="muted" style={{ margin: 0, fontSize: "12px" }}>{new Date(n.created_at).toLocaleString("en-IN")}</p>
              </div>
            </div>
          ))}
        </div>
      )}
    </AppShell>
  );
}

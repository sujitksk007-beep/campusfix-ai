"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AuthFrame } from "@/components/AuthFrame";
import { api } from "@/components/api";
export default function RecoveryPage() {
  const started = useRef(false), [busy, setBusy] = useState(false), [error, setError] = useState(""), [message, setMessage] = useState("");
  useEffect(() => {
    if (started.current) return; started.current = true;
    const token = new URLSearchParams(window.location.hash.slice(1)).get("token_hash");
    if (!token) return;
    history.replaceState(null, "", "/auth/recovery");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Lock the form while exchanging a browser-only one-use recovery fragment.
    setBusy(true);
    api("/api/auth/recovery/verify", { method: "POST", body: JSON.stringify({ token_hash: token }) }).catch(failure => setError(failure.message)).finally(() => setBusy(false));
  }, []);
  return <AuthFrame title="Choose your own password"><p>Use the secure recovery link provided to you. This does not change your role or reactivate a disabled account.</p>
    <form className="account-form" onSubmit={async event => {
      event.preventDefault(); const form = new FormData(event.currentTarget);
      if (form.get("password") !== form.get("confirm")) { setError("Passwords do not match."); return; }
      setBusy(true); setError("");
      try { const result = await api<{ message: string }>("/api/auth/password", { method: "POST", body: JSON.stringify({ password: form.get("password") }) }); setMessage(result.message); }
      catch (failure) { setError(failure instanceof Error ? failure.message : "Recovery failed."); } finally { setBusy(false); }
    }}><label>New password<input type="password" name="password" autoComplete="new-password" required minLength={12} maxLength={128} /></label><label>Confirm new password<input type="password" name="confirm" autoComplete="new-password" required minLength={12} maxLength={128} /></label>
    {error && <p role="alert">{error}</p>}{message && <p role="status">{message}</p>}<button className="button primary" disabled={busy || !!message}>{busy ? "Please wait…" : "Save password"}</button></form><Link href="/login">Return to Sign In</Link></AuthFrame>;
}

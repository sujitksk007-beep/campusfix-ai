"use client";
import { useState } from "react";
import { signIn } from "next-auth/react";
import { useRouter } from "next/navigation";
import { AuthFrame } from "@/components/AuthFrame";
import { api } from "@/components/api";

export function StaffSetupForm({ token }: { token: string }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return <AuthFrame title="Set up your Staff account">
    <h2>Set up your Staff account</h2>
    <p className="auth-form-note">Choose a password to activate your invitation. This private link can only be used once.</p>
    <form className="account-form" onSubmit={async event => {
      event.preventDefault();
      if (busy) return;
      setBusy(true); setError("");
      const data = new FormData(event.currentTarget);
      try {
        const result = await api<{ username: string }>("/api/auth/staff-setup", { method: "POST", body: JSON.stringify({ token, password: data.get("password"), confirmPassword: data.get("confirmPassword") }) });
        const login = await signIn("credentials", { username: result.username, password: data.get("password"), redirect: false });
        if (!login?.ok) { router.replace("/login?staffSetup=complete"); return; }
        router.replace("/staff");
      } catch (failure) { setError(failure instanceof Error ? failure.message : "The invitation could not be completed."); }
      finally { setBusy(false); }
    }}>
      <label>Password<input name="password" type="password" required minLength={8} maxLength={128} autoComplete="new-password" /></label>
      <label>Confirm password<input name="confirmPassword" type="password" required minLength={8} maxLength={128} autoComplete="new-password" /></label>
      {error && <p role="alert" className="auth-form-error">{error}</p>}
      <button className="button primary" disabled={busy || !token}>{busy ? "Activating…" : "Activate Staff account"}</button>
      {!token && <p role="alert" className="auth-form-error">The invitation token is missing. Ask the administrator to issue a new link.</p>}
    </form>
  </AuthFrame>;
}

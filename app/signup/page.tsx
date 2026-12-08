"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";
import { AuthFrame } from "@/components/AuthFrame";

export default function SignupPage() {
  const router = useRouter();
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [success, setSuccess] = useState("");
  return <AuthFrame title="Create Student Account">
    <h2>Create Student Account</h2>
    <p className="auth-form-note">Your account is created immediately. Student identity details are self-declared until verified by the institute.</p>
    <form className="account-form" onSubmit={async event => {
      event.preventDefault(); setBusy(true); setError(""); setSuccess("");
      const form = new FormData(event.currentTarget); const values = Object.fromEntries(form.entries());
      try {
        const response = await fetch("/api/auth/register", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(values) });
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || "Registration failed.");
        setSuccess("Account created. Signing you in…");
        const login = await signIn("credentials", { username: values.username, password: values.password, redirect: false });
        if (!login?.ok) throw new Error("Account created, but sign-in did not complete. Sign in using your new credentials.");
        const session = await fetch("/api/me", { cache: "no-store" }).then(r => r.json());
        router.replace(`/${session.profile.role}`);
      } catch (failure) { setSuccess(""); setError(failure instanceof Error ? failure.message : "Registration failed."); }
      finally { setBusy(false); }
    }}>
      <label>Full name<input name="fullName" required maxLength={120} autoComplete="name" /></label>
      <label>Username<input name="username" required minLength={3} maxLength={64} autoComplete="username" autoCapitalize="none" spellCheck={false} /><small>An email-shaped login name is only a username; CampusFix will not email it.</small></label>
      <label>Roll number (optional)<input name="rollNumber" maxLength={40} autoComplete="off" /></label>
      <label>Department or branch<input name="department" maxLength={100} /></label>
      <label>Semester<select name="semester" defaultValue=""><option value="">Select semester</option>{Array.from({length:12},(_,i)=><option key={i+1} value={i+1}>{i+1}</option>)}</select></label>
      <label>Password<input name="password" type="password" required minLength={6} maxLength={128} autoComplete="new-password" /></label>
      <label>Confirm password<input name="confirmPassword" type="password" required minLength={6} maxLength={128} autoComplete="new-password" /></label>
      {error && <p role="alert" className="auth-form-error">{error}</p>}
      {success && <p role="status" className="auth-form-note" aria-live="polite">{success}</p>}
      <button className="button primary" disabled={busy}>{busy ? "Creating account…" : "Create account"}</button>
    </form>
    <p className="auth-form-links"><Link href="/login">Already have an account? Sign in</Link></p>
  </AuthFrame>;
}

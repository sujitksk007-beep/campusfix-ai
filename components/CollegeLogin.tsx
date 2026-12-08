"use client";
import { useEffect, useState } from "react";
import { signIn } from "next-auth/react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { AuthFrame } from "./AuthFrame";

export default function CollegeLogin() {
  const router = useRouter();
  const [error, setError] = useState(""), [busy, setBusy] = useState(false), [showPassword, setShowPassword] = useState(false);
  useEffect(() => {
    // Supabase may fall back to its configured Site URL when the requested
    // callback URL is missing from its redirect allowlist. Preserve the
    // recovery token and route it through the same verified recovery flow.
    const fragment = new URLSearchParams(window.location.hash.slice(1));
    if (fragment.get("type") === "recovery" && fragment.get("access_token")) {
      window.location.replace(`/auth/email-session?flow=recovery${window.location.hash}`);
    }
  }, []);
  return <AuthFrame title="Sign in to CampusFix">
    <h2>Sign in to CampusFix</h2>
    <p className="auth-form-note">Use the username and password for your CampusFix account.</p>
    <form className="account-form" onSubmit={async event => {
      event.preventDefault(); setBusy(true); setError("");
      const data = new FormData(event.currentTarget);
      try {
        const result = await signIn("credentials", { username: data.get("username"), password: data.get("password"), redirect: false });
        if (result?.error || !result?.ok) { setError("Invalid username or password."); return; }
        const response = await fetch("/api/me", { cache: "no-store" });
        if (!response.ok) { setError("Sign in could not be completed."); return; }
        const session = await response.json();
        router.replace(`/${session.profile.role}`);
      } catch { setError("Sign in could not be completed. Try again."); }
      finally { setBusy(false); }
    }}>
      <label>Username<input name="username" type="text" required minLength={3} maxLength={64} autoComplete="username" autoCapitalize="none" spellCheck={false} /></label>
      <label>Password<span className="password-control"><input name="password" type={showPassword ? "text" : "password"} required autoComplete="current-password" /><button type="button" aria-label={showPassword ? "Hide password" : "Show password"} onClick={() => setShowPassword(!showPassword)}>{showPassword ? "Hide" : "Show"}</button></span></label>
      {error && <p role="alert" className="auth-form-error">{error}</p>}
      <button className="button primary" disabled={busy}>{busy ? "Please wait…" : "Sign In"}</button>
    </form>
    <div className="auth-form-links"><Link href="/signup">Create Student Account</Link><Link href="/forgot-password">Reset / Forgot password?</Link></div>
    <p className="auth-form-note">Staff accounts are created by an administrator.</p>
  </AuthFrame>;
}

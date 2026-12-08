"use client";

import Link from "next/link";
import { useState } from "react";
import { api } from "@/components/api";

export function ForgotPasswordForm({ recoveryLinkVerified = false }: { recoveryLinkVerified?: boolean }) {
  const [mode, setMode] = useState<"otp" | "offline">("otp");
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [otpPassword, setOtpPassword] = useState("");
  const [otpConfirmPassword, setOtpConfirmPassword] = useState("");
  const [offlineUsername, setOfflineUsername] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [done, setDone] = useState(false);
  const [linkVerified] = useState(recoveryLinkVerified);
  const [linkPassword, setLinkPassword] = useState("");
  const [linkConfirmPassword, setLinkConfirmPassword] = useState("");

  const switchMode = (nextMode: "otp" | "offline") => {
    setMode(nextMode);
    setError("");
    setMessage("");
    setDone(false);
  };

  if (mode === "offline") {
    return <>
      <h2>Admin-assisted reset</h2>
      <p className="auth-form-note">Enter your CampusFix username. An Administrator will verify your identity and review the request. No email is sent.</p>
      <form className="account-form recovery-form" onSubmit={async event => {
        event.preventDefault();
        setBusy(true); setError(""); setMessage("");
        try {
          const result = await api<{ message: string }>("/api/auth/password-recovery/request", {
            method: "POST",
            body: JSON.stringify({ username: offlineUsername }),
          });
          setMessage(result.message ?? "");
        } catch (failure) { setError(failure instanceof Error ? failure.message : "The request could not be completed."); }
        finally { setBusy(false); }
      }}>
        <label>CampusFix username<input name="username" value={offlineUsername ?? ""} onChange={e => setOfflineUsername(e.target.value)} autoComplete="username" autoCapitalize="none" spellCheck={false} required minLength={3} maxLength={64} /></label>
        {error && <p className="auth-form-error" role="alert">{error}</p>}
        {message && <p className="recovery-success" role="status">{message}</p>}
        <button className="button primary full" disabled={busy}>{busy ? <><span className="recovery-spinner" aria-hidden="true" />Submitting request…</> : "Request password reset"}</button>
      </form>
      <div className="auth-form-links">
        <button type="button" className="button secondary" onClick={() => switchMode("otp")}>Use Email OTP instead</button>
        <Link href="/login" className="recovery-login-link">Back to login</Link>
      </div>
    </>;
  }

  if (linkVerified) return <>
    <h2>Choose a new password</h2>
    <p className="auth-form-note">Your Supabase recovery link is verified. Choose a new CampusFix password.</p>
    <form className="account-form recovery-form" onSubmit={async event => {
      event.preventDefault(); setError("");
      if (linkPassword !== linkConfirmPassword) { setError("Passwords do not match."); return; }
      setBusy(true);
      try {
        const result = await api<{ message: string }>("/api/auth/password-recovery/email-otp/complete", { method: "POST", body: JSON.stringify({ password: linkPassword, confirmPassword: linkConfirmPassword }) });
        setMessage(result.message); setDone(true);
      } catch (failure) { setError(failure instanceof Error ? failure.message : "Could not update password."); }
      finally { setBusy(false); }
    }}>
      <label>New password<input type="password" value={linkPassword} onChange={e => setLinkPassword(e.target.value)} autoComplete="new-password" required minLength={6} maxLength={128} disabled={done || busy} /></label>
      <label>Confirm new password<input type="password" value={linkConfirmPassword} onChange={e => setLinkConfirmPassword(e.target.value)} autoComplete="new-password" required minLength={6} maxLength={128} disabled={done || busy} /></label>
      {error && <p className="auth-form-error" role="alert">{error}</p>}
      {message && <p className="recovery-success" role="status">{message}</p>}
      {!done && <button className="button primary full" disabled={busy}>{busy ? "Updating password…" : "Update password"}</button>}
    </form>
    <Link href="/login" className="recovery-login-link">Return to login</Link>
  </>;

  return <>
    <h2>Reset password by email</h2>
    <p className="auth-form-note">Enter your CampusFix email address. Supabase will email you a 6-digit recovery code. Enter the code and choose your new password below.</p>
    {!done && <form className="account-form recovery-form" onSubmit={async event => {
      event.preventDefault();
      setBusy(true); setError(""); setMessage("");
      try {
        const result = await api<{ message: string }>("/api/auth/password-recovery/email-otp/send", {
          method: "POST",
          body: JSON.stringify({ email }),
        });
        setMessage(result.message ?? "");
        setOtpSent(true);
      } catch (failure) {
        setError(failure instanceof Error ? failure.message : "Could not send verification OTP.");
      } finally {
        setBusy(false);
      }
    }}>
      <label>Email address<input name="email" type="email" value={email ?? ""} onChange={e => setEmail(e.target.value)} autoComplete="email" autoCapitalize="none" spellCheck={false} required maxLength={120} disabled={busy} /></label>
      <button className="button primary full" disabled={busy}>{busy ? <><span className="recovery-spinner" aria-hidden="true" />Sending recovery email…</> : (otpSent ? "Resend recovery email" : "Send recovery email")}</button>
    </form>}

    {(otpSent || done) && <form className="account-form recovery-form" style={{ marginTop: "1rem" }} onSubmit={async event => {
      event.preventDefault();
      setError("");
      if (otpPassword !== otpConfirmPassword) { setError("Passwords do not match."); return; }
      setBusy(true);
      try {
        const result = await api<{ message: string }>("/api/auth/password-recovery/email-otp/verify", {
          method: "POST",
          body: JSON.stringify({
            email,
            otp,
            password: otpPassword,
            confirmPassword: otpConfirmPassword,
          }),
        });
        setMessage(result.message ?? "");
        setDone(true);
      } catch (failure) {
        setError(failure instanceof Error ? failure.message : "Could not verify OTP or update password.");
      } finally {
        setBusy(false);
      }
    }}>
      <label>6-digit email code<input name="otp" inputMode="numeric" pattern="\d{6}" value={otp ?? ""} onChange={e => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))} autoComplete="one-time-code" required minLength={6} maxLength={6} placeholder="Enter 6-digit code" disabled={done || busy} /></label>
      <label>New password<input name="password" type="password" value={otpPassword ?? ""} onChange={e => setOtpPassword(e.target.value)} autoComplete="new-password" required minLength={6} maxLength={128} disabled={done || busy} /></label>
      <label>Confirm new password<input name="confirmPassword" type="password" value={otpConfirmPassword ?? ""} onChange={e => setOtpConfirmPassword(e.target.value)} autoComplete="new-password" required minLength={6} maxLength={128} disabled={done || busy} /></label>
      {!done && <button className="button primary full" disabled={busy}>{busy ? <><span className="recovery-spinner" aria-hidden="true" />Verifying &amp; updating…</> : "Verify OTP & Reset Password"}</button>}
    </form>}

    {error && <p className="auth-form-error" role="alert">{error}</p>}
    {message && <p className="recovery-success" role="status">{message}</p>}

    <div className="auth-form-links">
      {!otpSent && !done && <button type="button" className="button secondary" onClick={() => setOtpSent(true)}>I already have an OTP</button>}
      <button type="button" className="button secondary" onClick={() => switchMode("offline")}>Admin-assisted reset</button>
      <Link href="/login" className="recovery-login-link">{done ? "Return to login" : "Back to login"}</Link>
    </div>
  </>;
}

export function ResetPasswordForm() {
  const [username, setUsername] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  return <>
    <h2>Set a new password</h2>
    <p className="auth-form-note">Enter the username and one-time code provided by an Administrator. Codes expire within 15 minutes and work once.</p>
    <form className="account-form recovery-form" onSubmit={async event => {
      event.preventDefault();
      setError("");
      if (password !== confirmPassword) { setError("Passwords do not match."); return; }
      setBusy(true);
      try {
        await api("/api/auth/password-recovery/reset", {
          method: "POST",
          body: JSON.stringify({ username, code, password, confirmPassword }),
        });
        setDone(true);
      } catch (failure) { setError(failure instanceof Error ? failure.message : "The password could not be changed."); }
      finally { setBusy(false); }
    }}>
      <label>CampusFix username<input name="username" value={username ?? ""} onChange={e => setUsername(e.target.value)} autoComplete="username" autoCapitalize="none" spellCheck={false} required minLength={3} maxLength={64} disabled={done} /></label>
      <label>One-time reset code<input name="code" value={code ?? ""} onChange={e => setCode(e.target.value)} autoComplete="one-time-code" autoCapitalize="none" spellCheck={false} required minLength={43} maxLength={43} disabled={done} /></label>
      <label>New password<input name="password" type="password" value={password ?? ""} onChange={e => setPassword(e.target.value)} autoComplete="new-password" required minLength={6} maxLength={128} disabled={done} /></label>
      <label>Confirm new password<input name="confirmPassword" type="password" value={confirmPassword ?? ""} onChange={e => setConfirmPassword(e.target.value)} autoComplete="new-password" required minLength={6} maxLength={128} disabled={done} /></label>
      {error && <p className="auth-form-error" role="alert">{error}</p>}
      {done && <p className="recovery-success" role="status">Password updated. Your existing sessions have been invalidated.</p>}
      {!done && <button className="button primary full" disabled={busy}>{busy ? <><span className="recovery-spinner" aria-hidden="true" />Updating password…</> : "Set new password"}</button>}
    </form>
    <Link href="/login" className="recovery-login-link">{done ? "Return to login" : "Back to login"}</Link>
  </>;
}

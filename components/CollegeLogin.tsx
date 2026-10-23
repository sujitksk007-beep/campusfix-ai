"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { api } from "./api";
import { AuthFrame } from "./AuthFrame";
type Mode = "login" | "register" | "recover" | "invite" | "reverify";
export default function CollegeLogin({ initialMode = "login" }: { initialMode?: Mode }) {
  const [mode, setMode] = useState<Mode>(initialMode), [email, setEmail] = useState("");
  const [credential, setCredential] = useState(""), [error, setError] = useState(""), [message, setMessage] = useState(""), [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    // Synchronize the browser-only private fragment, including same-page invitation links.
    function readLocation() {
      setReady(true);
      const hash = new URLSearchParams(window.location.hash.slice(1));
      if (hash.get("invite")) { setMode("invite"); setCredential(hash.get("invite")!); setEmail(hash.get("email") || ""); setError(""); setMessage(""); history.replaceState(null, "", window.location.pathname); }
      const problem = new URLSearchParams(window.location.search).get("error");
      if (problem) setError(problem.slice(0, 300));
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Browser URL synchronization cannot run during SSR; scrub private fragments immediately.
    readLocation();
    window.addEventListener("hashchange", readLocation);
    return () => window.removeEventListener("hashchange", readLocation);
  }, []);
  function switchMode(next: Mode) { setMode(next); setMessage(""); setError(""); }
  const title = { login: "Welcome back", register: "Welcome to Campus Fix", recover: "Recover your account", invite: "Accept your staff invitation", reverify: "Verify your college email" }[mode];
  return <AuthFrame title={title}>
    <h2>{mode === "login" ? "Sign in to Campus Fix" : title}</h2>
    <p className="auth-form-note">National Institute of Technology Patna</p>
    {["register","login"].includes(mode)&&<><button className="button secondary" disabled={busy||!ready} onClick={async()=>{setBusy(true);setError("");try{const result=await api<{url:string}>("/api/auth/google",{method:"POST"});window.location.assign(result.url);}catch(failure){setError(failure instanceof Error?failure.message:"Google sign-in is temporarily unavailable.");setBusy(false);}}}>Continue with Google</button><p className="auth-form-note">{mode==="register"?"Or verify your college email with a one-time link. No OTP entry required.":"Or sign in with your registered email and password."}</p></>}
    <form className="account-form" onSubmit={async event => {
      event.preventDefault(); const form = new FormData(event.currentTarget); setBusy(true); setError(""); setMessage("");
      try {
        const path = mode === "invite" ? "college" : mode === "register" ? "register" : mode === "recover" ? "recover" : mode === "reverify" ? "reverify" : "login";
        const body = mode === "invite" ? { identifier: email, credential, password: form.get("password") } : { email, ...(["recover","register"].includes(mode) ? {} : { password: form.get("password") }), ...(mode === "reverify" ? { new_email: form.get("new_email") } : {}) };
        const result = await api<{ role?: string; message?: string; redirect?:string }>(`/api/auth/${path}`, { method: "POST", body: JSON.stringify(body) });
        if(result.redirect==="/auth/setup-password")window.location.assign(result.redirect);
        else if (result.role && ["student", "staff", "admin"].includes(result.role)) window.location.assign(`/${result.role}`);
        else setMessage(result.message || "Request completed.");
      } catch (failure) { setError(failure instanceof Error ? failure.message : "Unable to complete your request."); }
      finally { setBusy(false); }
    }}>
      <label>Email address<input type="email" name="email" required disabled={!ready} autoComplete="username" autoCapitalize="none" spellCheck={false} value={email} onChange={event => setEmail(event.target.value)} placeholder={mode === "register" ? "yourname@nitp.ac.in" : "Your registered email"} /></label>
      {mode === "reverify" && <label>New college email<input type="email" name="new_email" required placeholder="yourname@nitp.ac.in" /><span className="auth-form-note">Enter your existing account email above. Confirm both inboxes, then ask the administrator to finalize linking while preserving your complaints.</span></label>}
      {!["recover","register"].includes(mode) && <label>{["login", "reverify"].includes(mode) ? "Password" : "Choose a password"}<input name="password" type="password" required minLength={12} maxLength={128} autoComplete={["login", "reverify"].includes(mode) ? "current-password" : "new-password"} /><span className="auth-form-note">Use 12–128 characters.</span></label>}
      {mode === "register" && <p className="auth-form-note">Only official @nitp.ac.in accounts are permitted for Student access. Create your password after identity verification.</p>}
      {mode === "invite" && <p className="auth-form-note">This private invitation expires after 48 hours and can be used once. Ask your administrator for a new link if it has expired.</p>}
      {error && <p role="alert" className="auth-form-error">{error}</p>}
      {message && <p role="status">{message}</p>}
      <button className="button primary" disabled={busy || !ready}>{busy ? "Please wait…" : { login: "Sign In", register: "Send Verification Link", recover: "Request recovery email", invite: "Set password & activate", reverify: "Verify new college email" }[mode]}</button>
    </form>
    <div className="auth-form-links">{mode === "login" ? <><Link href="/signup">Create Student Account</Link><button type="button" onClick={() => switchMode("recover")}>Forgot Password?</button></> : <Link href="/login" onClick={() => switchMode("login")}>Back to Sign In</Link>}</div>
    <p className="auth-form-note">Staff accounts are invited by an administrator. Administrator access is provisioned privately. Your dashboard is selected securely after sign-in.</p>
    {mode === "login" && <button className="button secondary" onClick={() => switchMode("reverify")}>Existing student with a different email?</button>}
  </AuthFrame>;
}


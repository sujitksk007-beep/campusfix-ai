"use client";
import Link from "next/link";
import { useState, Suspense, useEffect } from "react";
import { ArrowLeft, ShieldCheck, Mail, Key, User } from "lucide-react";
import { createBrowserAuthClient } from "@/lib/supabase";
import { useRouter, useSearchParams } from "next/navigation";

function getBrowserSupabase() {
  return createBrowserAuthClient();
}

function LoginContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const urlError = searchParams.get("error");
  
  const [isSignUp, setIsSignUp] = useState(false);
  const [authMethod, setAuthMethod] = useState<"magic" | "password">("magic");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [loading, setLoading] = useState(false);
  const [cooldown, setCooldown] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState(urlError || "");

  // Handle rate-limit cooldown timer
  useEffect(() => {
    if (cooldown) {
      const timer = setTimeout(() => setCooldown(false), 30000);
      return () => clearTimeout(timer);
    }
  }, [cooldown]);

  // Client-side session check after mount: redirect active users to their role dashboard
  useEffect(() => {
    let mounted = true;
    async function checkSession() {
      try {
        // Check server session via HTTP-only cookie
        const res = await fetch("/api/me");
        if (res.ok) {
          const data = await res.json();
          if (mounted && data.profile?.role) {
            router.replace(`/${data.profile.role}`);
            return;
          }
        }
      } catch {
        // Network or offline; continue to client check
      }

    }
    void checkSession();
    return () => {
      mounted = false;
    };
  }, [router]);

  async function handleAuth(e: React.FormEvent) {
    e.preventDefault();
    
    setLoading(true);
    setMessage("");
    setError("");

    if (!email) {
      setError("Please enter your email.");
      setLoading(false);
      return;
    }

    try {
      const supabase = getBrowserSupabase();

      if (isSignUp) {
        const { error: signUpError } = await supabase.auth.signUp({
          email: email.trim(),
          password: password,
          options: {
            emailRedirectTo: `${window.location.origin}/auth/callback`,
            data: { full_name: fullName }
          }
        });
        if (signUpError) {
          setError(signUpError.message);
        } else {
          setMessage("Account created! Check your email to confirm your account.");
        }
      } else if (authMethod === "magic") {
        const origin = typeof window !== "undefined" ? window.location.origin : "";
        const { error: otpError } = await supabase.auth.signInWithOtp({
          email: email.trim(),
          options: {
            emailRedirectTo: `${origin}/auth/callback`,
          }
        });
        if (otpError) {
          if (
            otpError.status === 429 ||
            (otpError as { code?: string }).code === "over_email_send_rate_limit" ||
            otpError.message?.toLowerCase().includes("rate limit")
          ) {
            setError("Too many requests. Please wait a moment and try again.");
            setCooldown(true);
          } else {
            setError(otpError.message);
          }
        } else {
          setMessage("Sign-in link sent! Please check your email inbox.");
        }
      } else {
        const { error: pwdError } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password: password,
        });
        if (pwdError) {
          setError(pwdError.message);
        } else {
          const res = await fetch("/api/auth/session", { method: "POST" });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || "Account setup failed.");
          window.dispatchEvent(new Event("campusfix:session"));
          router.replace(`/${data.profile.role}`);
        }
      }
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : "";
      if (errorMsg && (errorMsg.includes("fetch failed") || errorMsg.includes("NetworkError"))) {
        setError("Cannot reach Supabase. The project may be paused, deleted, or your network is offline.");
      } else {
        setError(errorMsg || "An unexpected error occurred.");
      }
    } finally {
      setLoading(false);
    }
  }

  const isButtonDisabled = loading || cooldown;

  return (
    <section className="auth-card-container">
      <div className="auth-card">
        <div className="auth-tabs">
          <button 
            type="button"
            onClick={() => { setIsSignUp(false); setError(""); setMessage(""); }}
            className={`auth-tab-btn ${!isSignUp ? "active" : ""}`}
          >
            Sign In
          </button>
          <button 
            type="button"
            onClick={() => { setIsSignUp(true); setError(""); setMessage(""); }}
            className={`auth-tab-btn ${isSignUp ? "active" : ""}`}
          >
            Sign Up
          </button>
        </div>

        <h2 className="auth-card-title">
          {isSignUp ? "Create Account" : "Sign in to CampusFix"}
        </h2>
        <p className="auth-card-subtitle">
          {isSignUp 
            ? "Register using your official email." 
            : authMethod === "magic" 
              ? "Enter your official email to receive a secure sign-in link." 
              : "Enter your email and password to log in."}
        </p>
        
        {error && (
          <div role="alert" className="auth-alert-error">
            {error}
          </div>
        )}
        {message && (
          <div className="auth-alert-success">
            {message}
          </div>
        )}

        <form onSubmit={handleAuth} className="auth-form">
          {isSignUp && (
            <div>
              <label className="auth-field-label">Full Name</label>
              <div className="auth-input-wrapper">
                <User size={18} className="auth-input-icon" />
                <input
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="John Doe"
                  required
                  className="auth-input"
                  disabled={isButtonDisabled}
                />
              </div>
            </div>
          )}
          <div>
            <label className="auth-field-label">Email Address</label>
            <div className="auth-input-wrapper">
              <Mail size={18} className="auth-input-icon" />
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@college.edu"
                required
                className="auth-input"
                disabled={isButtonDisabled}
              />
            </div>
          </div>
          {(isSignUp || authMethod === "password") && (
            <div>
              <label className="auth-field-label">Password</label>
              <div className="auth-input-wrapper">
                <Key size={18} className="auth-input-icon" />
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  required
                  className="auth-input"
                  disabled={isButtonDisabled}
                />
              </div>
            </div>
          )}
          <button
            type="submit"
            disabled={isButtonDisabled}
            className="auth-submit-btn"
          >
            {isButtonDisabled 
              ? "Please wait..." 
              : isSignUp 
                ? "Create Account" 
                : authMethod === "magic" 
                  ? "Send Magic Link" 
                  : "Sign In"}
          </button>
        </form>

        {!isSignUp && (
          <div className="auth-toggle-wrapper">
            <button
              type="button"
              onClick={() => {
                setAuthMethod(authMethod === "magic" ? "password" : "magic");
                setError("");
                setMessage("");
              }}
              className="auth-toggle-btn"
            >
              {authMethod === "magic" ? "Sign in with password instead" : "Sign in with Magic Link instead"}
            </button>
          </div>
        )}
      </div>
    </section>
  );
}

export default function LoginPage() {
  return (
    <main className="auth-page">
      <Link href="/" className="brand">
        <span className="brand-mark">
          <img src="/branding/nit-patna-logo.png" alt="NIT Patna logo" width={32} height={32} style={{ objectFit: 'contain', flexShrink: 0 }} />
        </span>
        <span>CampusFix <span className="brand-sub">NIT PATNA</span></span>
      </Link>

      <div className="auth-layout">
        <section className="auth-intro">
          <span className="auth-intro-eyebrow">YOUR CAMPUS, CARED FOR.</span>
          <h1 className="auth-intro-title">Let&apos;s get<br/>things fixed.</h1>
          <p className="auth-intro-desc">One place to report an issue,<br/>follow its progress, and move on<br/>with your day.</p>
          <div className="auth-trust">
            <ShieldCheck size={24} className="auth-trust-icon" />
            <span className="auth-trust-text">Private workspace.<br/><strong>Verified people.</strong></span>
          </div>
        </section>

        <Suspense fallback={<div className="auth-card-container"><div className="auth-card"><p>Loading...</p></div></div>}>
          <LoginContent />
        </Suspense>
      </div>

      <Link className="auth-back-link" href="/"><ArrowLeft size={16}/> Back to home</Link>
    </main>
  );
}

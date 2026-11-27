"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AuthFrame } from "@/components/AuthFrame";
import { api } from "@/components/api";

export default function SignupPage() {
  const router = useRouter();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");

    const trimmedEmail = email.trim().toLowerCase();
    const domain = trimmedEmail.split("@")[1];
    if (domain !== "nitp.ac.in") {
      setError("Students must use their official @nitp.ac.in email. Subdomains are not accepted.");
      return;
    }

    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    if (password.length < 12 || password.length > 128) {
      setError("Use a password between 12 and 128 characters.");
      return;
    }

    setBusy(true);
    try {
      const result = await api<{ success?: boolean; redirectTo?: string; role?: string; message?: string }>(
        "/api/auth/register",
        {
          method: "POST",
          body: JSON.stringify({
            fullName: fullName.trim(),
            email: trimmedEmail,
            password,
          }),
        }
      );

      if (result.redirectTo) {
        router.push(result.redirectTo);
      } else if (result.role) {
        router.push(`/${result.role}`);
      } else {
        setMessage(result.message || "Registration successful! Redirecting to student dashboard…");
        router.push("/student");
      }
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Unable to complete registration.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthFrame title="Create Student Account">
      <h2>Welcome to Campus Fix</h2>
      <p className="auth-form-note">National Institute of Technology Patna</p>
      <p className="auth-form-note">
        Direct Email + Password Signup. Only official @nitp.ac.in accounts are permitted for Student access.
      </p>

      <form className="account-form" onSubmit={handleSubmit}>
        <label>
          Full Name
          <input
            type="text"
            name="fullName"
            required
            maxLength={120}
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="Your Full Name"
            autoComplete="name"
          />
        </label>

        <label>
          College Email Address
          <input
            type="email"
            name="email"
            required
            autoCapitalize="none"
            spellCheck={false}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="yourname@nitp.ac.in"
            autoComplete="username"
          />
        </label>

        <label>
          Password
          <input
            type="password"
            name="password"
            required
            minLength={12}
            maxLength={128}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="At least 12 characters"
            autoComplete="new-password"
          />
          <span className="auth-form-note">Use 12–128 characters.</span>
        </label>

        <label>
          Confirm Password
          <input
            type="password"
            name="confirmPassword"
            required
            minLength={12}
            maxLength={128}
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder="Re-enter your password"
            autoComplete="new-password"
          />
        </label>

        {error && (
          <p role="alert" className="auth-form-error">
            {error}
          </p>
        )}
        {message && <p role="status">{message}</p>}

        <button className="button primary" disabled={busy}>
          {busy ? "Creating Account…" : "Create Student Account"}
        </button>
      </form>

      <div className="auth-form-links">
        <Link href="/login">Already Registered? Sign In</Link>
      </div>

      <p className="auth-form-note">
        Staff accounts are invited by an administrator. Administrator access is provisioned privately.
      </p>
    </AuthFrame>
  );
}

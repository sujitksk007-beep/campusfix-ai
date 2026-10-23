"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { api, ApiError } from "@/components/api";
import type { Profile } from "@/lib/types";

export default function CompleteSignIn() {
  const router = useRouter();
  const [error, setError] = useState<ApiError | null>(null);
  const pending = useRef<Promise<{profile?: Profile; onboarding?: boolean}> | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    // Reuse the request during React effect replay. Database locking also protects other tabs.
    pending.current ??= api<{profile?: Profile; onboarding?: boolean}>("/api/auth/session", { method: "POST", signal: AbortSignal.timeout(45_000) });
    void pending.current.then(({profile, onboarding}) => {
      if (!active) return;
      if (onboarding) { router.replace("/onboarding"); return; }
      if (!profile) throw new ApiError("Account setup returned an incomplete response. Please retry.", 503);
      if (!["student", "staff", "admin"].includes(profile.role)) throw new ApiError("Your account role needs administrator review.", 403, false);
      window.dispatchEvent(new Event("campusfix:session"));
      router.replace(`/${profile.role}`);
    }).catch(err => { if (active) setError(err instanceof ApiError ? err : new ApiError("Account setup could not finish. Please retry.", 503)); });
    return () => { active = false; };
  }, [router, attempt]);
  return <main className="auth-card-container"><div><h1>Opening your workspace</h1>{error ? <><p role="alert">{error.status === 0 ? "Account setup timed out or the connection was interrupted. Your sign-in is preserved; please retry." : error.message}</p>{error.requestId && <p>Support reference: {error.requestId}</p>}{error.retryable && attempt < 3 && <button className="button primary" onClick={() => { pending.current = null; setError(null); setAttempt(value => value + 1); }}>Retry account setup</button>}{error.retryable && attempt >= 3 && <p>Recovery has not succeeded. Please try later or share the support reference with the administrator.</p>}<p><a href="/login">Return to sign in</a></p></> : <p role="status">Retrieving or creating your account profile…</p>}</div></main>;
}

/** Explicit rollout switch. Never silently fall back when the selected provider fails. */
export function authProvider(): "clerk" | "supabase" {
  const configured = process.env.NEXT_PUBLIC_AUTH_PROVIDER || "supabase";
  if (configured !== "supabase") throw new Error("NIT Patna authentication requires NEXT_PUBLIC_AUTH_PROVIDER=supabase. Clerk is retired; existing profile IDs are preserved.");
  return "supabase";
}

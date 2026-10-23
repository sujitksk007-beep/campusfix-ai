import { createBrowserClient } from "@supabase/ssr";
import { HttpError } from "./http";

function getClientConfig() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (!url || !anon) {
    throw new HttpError(503, "CampusFix is awaiting secure sign-in configuration. Please contact the administrator.");
  }
  try {
    const parsed = new URL(url);
    if (!["https:", "http:"].includes(parsed.protocol)) throw new Error();
  } catch {
    throw new HttpError(503, "The authentication service is not configured correctly.");
  }
  return { url, anon };
}

export function createBrowserAuthClient() {
  const { url, anon } = getClientConfig();
  return createBrowserClient(url, anon);
}

import "server-only";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { HttpError } from "./http";
import { authProvider } from "./auth-provider";

const boundedFetch: typeof fetch = (input, init) => fetch(input, {
  ...init, signal: init?.signal ? AbortSignal.any([init.signal, AbortSignal.timeout(12_000)]) : AbortSignal.timeout(12_000),
});

function getClientConfig() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (!url || !anon) {
    throw new HttpError(503, "CampusFix is awaiting secure sign-in configuration. Please contact the administrator.");
  }
  return { url, anon };
}

export async function createServerPkceClient() {
  const { url, anon } = getClientConfig();
  const cookieStore = await cookies();
  
  return createServerClient(url, anon, {
    db: { retry: false },
    global: { fetch: boundedFetch },
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieStore.set(name, value, options);
          });
        } catch {
          // The `set` method was called from a Server Component.
          // This can be ignored if you have middleware refreshing user sessions.
        }
      },
    },
  });
}

/** Server-side only. Every route must authorize its actor before querying this client. */
export function createServiceClient() {
  const { url } = getClientConfig();
  const service = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!service) throw new HttpError(503, "Service credentials are not configured.");
  return createClient(url, service, {
    db: { retry: false },
    global: { fetch: boundedFetch },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

/** RLS reads use the active provider's token, never the service-role key. */
export async function createUserClient() {
  if (authProvider() === "supabase") return createServerPkceClient();
  const { auth } = await import("@clerk/nextjs/server");
  const session = await auth();
  const { url, anon } = getClientConfig();
  return createClient(url, anon, { db: { retry: false }, accessToken: () => session.getToken(), global: { fetch: boundedFetch } });
}

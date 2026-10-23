"use client";
import { createContext, useEffect, useState, type ReactNode } from "react";
import { createRequestCache } from "@/lib/client-cache";

export const ApiCacheContext = createContext<ReturnType<typeof createRequestCache> | null>(null);
export function ApiProvider({ children }: { children: ReactNode }) {
  const [cache] = useState(createRequestCache);
  useEffect(() => {
    const channel = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel("campusfix-session") : null;
    const changed = () => { cache.clear(); channel?.postMessage("changed"); window.dispatchEvent(new Event("campusfix:refresh")); };
    const invalidate = () => cache.invalidate();
    if (channel) channel.onmessage = () => { cache.clear(); window.dispatchEvent(new Event("campusfix:refresh")); };
    window.addEventListener("campusfix:session", changed);
    window.addEventListener("campusfix:refresh", invalidate);
    return () => { channel?.close(); window.removeEventListener("campusfix:session", changed); window.removeEventListener("campusfix:refresh", invalidate); };
  }, [cache]);
  return <ApiCacheContext.Provider value={cache}>{children}</ApiCacheContext.Provider>;
}

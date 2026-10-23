"use client";
import { useCallback, useContext, useEffect, useState, useSyncExternalStore } from "react";
import { ApiCacheContext } from "./ApiProvider";
import { createRequestCache, type Snapshot } from "@/lib/client-cache";
import type { Complaint } from "@/lib/types";
export type { Role, Profile, Complaint, Hostel, Notification, StaffInvite, CallJob, ComplaintUpdate } from "@/lib/types";

export class ApiError extends Error { constructor(message: string, public status: number, public retryable = status === 0 || status >= 500, public requestId?: string) { super(message); this.name = "ApiError"; } }
export async function api<T>(path: string, options?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, { ...options, signal: options?.signal ?? AbortSignal.timeout(20_000), credentials: "same-origin", cache: "no-store", headers: { ...(options?.body && !(options.body instanceof FormData) ? { "Content-Type": "application/json" } : {}), ...options?.headers } });
  } catch {
    throw new ApiError("Connection interrupted or timed out. Your input is still here; retry to check or save the same report.", 0);
  }
  const result = await response.json().catch(() => null);
  if (!response.ok) throw new ApiError(result?.error || "The request could not be completed. Please try again.", response.status, result?.retryable ?? response.status >= 500, response.headers.get("X-Request-ID") || undefined);
  if (options?.method && options.method !== "GET") window.dispatchEvent(new Event("campusfix:refresh"));
  return result as T;
}
export function useApi<T>(path: string, poll = 0) {
  const shared = useContext(ApiCacheContext);
  const [local] = useState(createRequestCache);
  const cache = shared ?? local;
  const subscribe = useCallback((fn: () => void) => cache.subscribe(path, fn), [cache, path]);
  const snapshot = useCallback(() => cache.get(path) as Snapshot<T>, [cache, path]);
  const state = useSyncExternalStore(subscribe, snapshot, snapshot);
  const refresh = useCallback(() => cache.fetch(path, () => api<T>(path), true), [cache, path]);
  useEffect(() => {
    void cache.fetch(path, () => api<T>(path));
    const update = () => { if (document.visibilityState === "visible") void refresh(); };
    const timer = poll ? window.setInterval(update, Math.max(30_000, poll)) : undefined;
    window.addEventListener("online", update);
    window.addEventListener("focus", update);
    window.addEventListener("campusfix:refresh", update);
    return () => { window.clearInterval(timer); window.removeEventListener("online", update); window.removeEventListener("focus", update); window.removeEventListener("campusfix:refresh", update); };
  }, [cache, path, poll, refresh]);
  return { ...state, refresh };
}
export function dateTime(value: string) { if(!value||!Number.isFinite(Date.parse(value)))return "Date unavailable";return new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short",year:"numeric", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" }).format(new Date(value))+" IST"; }
const priorityOrder = { critical: 0, high: 1, medium: 2, low: 3 };
export function sortedComplaints(items: Complaint[]) { return [...items].sort((a, b) => priorityOrder[a.priority] - priorityOrder[b.priority] || +new Date(b.created_at) - +new Date(a.created_at)); }

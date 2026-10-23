export type Snapshot<T = unknown> = { data: T | null; error: string; loading: boolean; errorStatus?: number };
type Entry = { snapshot: Snapshot; updated: number; listeners: Set<() => void>; pending?: Promise<void> };
/** Instantiate once per browser React tree, never as a server-global private-data cache. */
export function createRequestCache() {
  const entries = new Map<string, Entry>();
  let generation = 0;
  function entry(key: string) {
    if (!entries.has(key)) entries.set(key, { snapshot: { data: null, error: "", loading: true }, updated: 0, listeners: new Set() });
    return entries.get(key)!;
  }
  const publish = (e: Entry, snapshot: Snapshot) => { e.snapshot = snapshot; e.listeners.forEach(fn => fn()); };
  return {
    get: (key: string) => entry(key).snapshot,
    subscribe(key: string, listener: () => void) { const e = entry(key); e.listeners.add(listener); return () => { e.listeners.delete(listener); }; },
    async fetch(key: string, loader: () => Promise<unknown>, force = false) {
      const e = entry(key);
      if (e.pending) return e.pending;
      if (!force && e.updated > Date.now() - 15_000) return;
      const started = generation;
      e.pending = (async () => {
        try {
          const data = await loader();
          if (started !== generation) return;
          e.updated = Date.now(); publish(e, { data, error: "", loading: false });
        } catch (err) {
          if (started !== generation) return;
          const status = err && typeof err === "object" && "status" in err && typeof err.status === "number" ? err.status : undefined;
          publish(e, { data: status === 401 || status === 403 ? null : e.snapshot.data, error: err instanceof Error ? err.message : "Unable to load data.", errorStatus: status, loading: false });
        } finally { if (started === generation) e.pending = undefined; }
      })();
      return e.pending;
    },
    clear() {
      generation++;
      entries.forEach(e => { e.updated = 0; e.pending = undefined; publish(e, { data: null, error: "", loading: true }); });
    },
    invalidate() { entries.forEach(e => { e.updated = 0; }); },
  };
}

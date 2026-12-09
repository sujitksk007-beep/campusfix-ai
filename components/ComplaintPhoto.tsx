"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "./api";

export function ComplaintPhoto({
  id,
  hasPhoto,
  kind = "evidence",
  eager = false,
}: {
  id: string;
  hasPhoto: boolean;
  kind?: "evidence" | "resolution";
  eager?: boolean;
}) {
  const root = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const suffix = kind === "resolution" ? "?kind=resolution" : "";
      const result = await api<{ image_url: string | null }>(`/api/complaints/${id}/photo${suffix}`);
      if (!result.image_url) throw new Error("Photo is no longer available.");
      setUrl(result.image_url);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Photo unavailable.");
    } finally {
      setLoading(false);
    }
  }, [id, kind]);

  useEffect(() => {
    if (!hasPhoto) return;
    if (eager) {
      const timer = window.setTimeout(() => {
        void load();
      }, 0);
      return () => window.clearTimeout(timer);
    }
    if (!root.current) return;
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        void load();
        observer.disconnect();
      }
    }, { rootMargin: "400px" });
    observer.observe(root.current);
    return () => observer.disconnect();
  }, [eager, hasPhoto, load]);

  return (
    <div ref={root} className="complaint-photo">
      {!hasPhoto ? <small>{kind === "resolution" ? "No Resolution Photo" : "No Photo Attached"}</small> : <>
        {loading && <small role="status">Loading photo…</small>}
        {url && !error && <button type="button" className="photo-thumbnail" onClick={() => {
          void load();
          dialog.current?.showModal();
        }} aria-label={kind === "resolution" ? "Open resolution photo" : "Open complaint photo"}>
          <Image src={url} width={160} height={110} sizes="160px" unoptimized loading={eager ? "eager" : undefined} alt={kind === "resolution" ? "Staff-uploaded resolution proof" : "Student-uploaded complaint evidence"} onError={() => setError("Photo link expired or unavailable. Refresh photo.")} />
        </button>}
        {error && <>
          <small role="alert">{error}</small>
          <button type="button" onClick={() => void load()}>Refresh photo</button>
        </>}
        <dialog ref={dialog} className="photo-dialog">
          <button type="button" className="button secondary" onClick={() => dialog.current?.close()}>Close photo</button>
          {loading ? <p>Loading photo…</p> : url && !error ? <div style={{ position: "relative", width: "min(85vw, 900px)", height: "78dvh" }}>
            <Image src={url} alt={kind === "resolution" ? "Full resolution photo" : "Full complaint evidence"} fill sizes="85vw" unoptimized style={{ objectFit: "contain" }} onError={() => setError("Photo unavailable. Close and refresh photo.")} />
          </div> : <p role="status">{error || "Open a photo to preview it."}</p>}
        </dialog>
      </>}
    </div>
  );
}

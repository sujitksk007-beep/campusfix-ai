"use client";
import { useState } from "react";
import { AppShell } from "@/components/AppShell";
import { api, useApi } from "@/components/api";
type Summary = { policy: { budget_bytes: number; warning_percent: number; critical_percent: number; reconciled: boolean }; used_bytes: number; files: number; active_files: number; pending_deletions: number; reclaimed_bytes: number; failed_deletions: number };
export default function StoragePage() {
 const { data, error, refresh } = useApi<Summary>("/api/admin/storage"); const [message,setMessage]=useState(""); const [busy,setBusy]=useState(false);
 return <AppShell role="admin"><div className="workspace-header"><div><h1>Evidence storage</h1><p>Private evidence · 1 GB provider allowance · conservative application budget</p></div></div>{error && <p role="alert" className="notice error-notice">{error}</p>}{data && <>
 {!data.policy.reconciled && <p role="alert" className="notice error-notice">Uploads are paused until the operator reconciles existing storage.</p>}
 <p>{(data.used_bytes/1e6).toFixed(1)} MB reserved / {(data.policy.budget_bytes/1e6).toFixed(0)} MB budget</p>
 <progress max={data.policy.budget_bytes} value={data.used_bytes} aria-label="Storage used" />
 {data.used_bytes/data.policy.budget_bytes*100>=data.policy.warning_percent && <p role="alert" className="notice error-notice">Storage is approaching its limit. Text-only complaints remain available.</p>}
 <dl><dt>Tracked files / active evidence</dt><dd>{data.files} / {data.active_files}</dd><dt>Awaiting verified cleanup</dt><dd>{data.pending_deletions}</dd><dt>Failed deletions</dt><dd>{data.failed_deletions}</dd><dt>Confirmed reclaimed storage</dt><dd>{(data.reclaimed_bytes/1e6).toFixed(1)} MB</dd></dl>
 <p>Usage includes upload reservations. Provider usage must be reconciled before enabling uploads on an existing project. Unresolved evidence is never deleted to make room.</p></>}
 <button className="button primary" disabled={busy} onClick={async()=>{setBusy(true);try{await api("/api/admin/storage",{method:"POST"});setMessage("Cleanup batch finished. Remaining work retries on subsequent operations.");refresh();}catch(e){setMessage(e instanceof Error?e.message:"Cleanup failed.");}finally{setBusy(false);}}}>Run cleanup / retry failures</button>{message && <p role="status" className="notice">{message}</p>}</AppShell>;
}

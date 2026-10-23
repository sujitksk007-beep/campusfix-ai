"use client";
import { useEffect, useState } from "react";
export function AuthLoading() {
  const [slow,setSlow]=useState(false);
  useEffect(()=>{const timer=window.setTimeout(()=>setSlow(true),12_000);return()=>window.clearTimeout(timer);},[]);
  return slow ? <div role="alert"><p>Secure sign-in could not finish loading. Check your connection, then retry. If this continues, contact the administrator.</p><button className="button secondary" onClick={()=>window.location.reload()}>Retry secure sign-in</button></div> : <p role="status">Loading secure sign-in…</p>;
}

"use client";
import {useEffect,useRef,useState} from "react";
import Link from "next/link";
import {api} from "@/components/api";
import {AuthFrame} from "@/components/AuthFrame";
export default function EmailSession(){
 const started=useRef(false),[error,setError]=useState("");
 useEffect(()=>{if(started.current)return;started.current=true;
 const fragment=new URLSearchParams(location.hash.slice(1));const flow=new URLSearchParams(location.search).get("flow")==="recovery"||fragment.get("type")==="recovery"?"recovery":undefined;history.replaceState(null,"","/auth/email-session");
 if(flow==="recovery"){
  api("/api/auth/password-recovery/email-otp/link",{method:"POST",body:JSON.stringify({access_token:fragment.get("access_token")})}).then(()=>location.replace("/forgot-password?recovery=verified")).catch(e=>setError(e.message));
  return;
 }
 api<{redirect:string}>("/api/auth/email-session",{method:"POST",body:JSON.stringify({access_token:fragment.get("access_token"),refresh_token:fragment.get("refresh_token"),flow})}).then(r=>{if(["/student","/admin","/staff","/auth/setup-password","/auth/recovery"].includes(r.redirect))location.replace(r.redirect);else throw Error("Verification failed.");}).catch(e=>setError(e.message));
 },[]);
 return <AuthFrame title="Verify your college email">{error?<><p role="alert">{error}</p><Link href="/signup">Request a fresh verification link</Link></>:<p role="status">Verifying your secure session…</p>}</AuthFrame>;
}

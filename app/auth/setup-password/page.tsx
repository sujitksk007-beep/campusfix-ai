"use client";
import { useEffect,useRef,useState } from "react";
import Link from "next/link";
import { AuthFrame } from "@/components/AuthFrame";
import { api } from "@/components/api";
export default function SetupPassword(){
 const [checking,setChecking]=useState(true),[ready,setReady]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const submitting=useRef(false);
 useEffect(()=>{let active=true;api<{hasPassword:boolean}>("/api/auth/student-password").then(result=>{if(!active)return;if(result.hasPassword)window.location.replace("/student");else setReady(true);}).catch(e=>{if(active)setError(e.message);}).finally(()=>{if(active)setChecking(false);});return()=>{active=false;};},[]);
 return <AuthFrame title="Create Your Campus Fix Password"><p className="auth-form-note">National Institute of Technology Patna</p><p>Finish your verified account with a password for future sign-ins.</p>
 {checking&&<p role="status">Checking your verified session…</p>}
 <form className="account-form" onSubmit={async event=>{
  event.preventDefault();if(submitting.current||!ready)return;
  const form=new FormData(event.currentTarget);
  if(form.get("password")!==form.get("confirm")){setError("Passwords do not match.");return;}
  submitting.current=true;setBusy(true);setError("");
  try{await api("/api/auth/student-password",{method:"POST",body:JSON.stringify({password:form.get("password")})});window.location.replace("/student");}
  catch(e){setError(e instanceof Error?e.message:"Setup could not finish. Please retry.");}finally{submitting.current=false;setBusy(false);}
 }}>
 <label>New Password<input name="password" type="password" autoComplete="new-password" required minLength={12} maxLength={128} disabled={!ready||busy}/></label>
 <label>Confirm Password<input name="confirm" type="password" autoComplete="new-password" required minLength={12} maxLength={128} disabled={!ready||busy}/></label>
 <p className="auth-form-note">Use 12–128 characters. You do not need a current password.</p>
 {error&&<p className="auth-form-error" role="alert">{error}</p>}
 <button className="button primary" disabled={!ready||busy}>{busy?"Creating account…":"Create Account"}</button></form>
 <div className="auth-form-links"><Link href="/signup">Request a new verification link</Link><Link href="/login">Already have a password? Sign In</Link></div>
 </AuthFrame>;
}

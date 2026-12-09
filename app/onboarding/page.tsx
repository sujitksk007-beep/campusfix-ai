"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, useApi } from "@/components/api";
type Admission = {status:string;full_name:string;enrollment_number:string};
export default function Onboarding() {
  const router=useRouter();
  const {data,error,loading,refresh}=useApi<{email:string;institution:{name:string;support_email:string;admission_instructions:string};admission:Admission|null}>("/api/admission");
  const [name,setName]=useState(""); const [enrollment,setEnrollment]=useState("");
  const [busy,setBusy]=useState(false); const [message,setMessage]=useState("");
  async function submit(e:React.FormEvent) {
    e.preventDefault();setBusy(true);setMessage("");
    try { await api("/api/admission",{method:"POST",body:JSON.stringify({name,enrollment})});setMessage("Request received. The college will review your enrollment. Check this page again after approval.");await refresh(); }
    catch(err) {setMessage(err instanceof Error?err.message:"Request failed.");} finally {setBusy(false);}
  }
  return <main className="auth-page"><section className="auth-card" style={{width:"100%",maxWidth:560,margin:"auto"}}><Link href="/" className="text-button">CampusFix</Link><h1 style={{marginTop:"12px"}}>Join your college workspace</h1>
    {loading&&<p role="status">Checking your enrollment…</p>}{error&&<p role="alert" className="auth-form-error">{error}</p>}
    {data&&<><h2>{data.institution.name}</h2><p className="muted">{data.institution.admission_instructions}</p><p>Verified email: <strong>{data.email}</strong></p>
    {data.admission?.status==="approved"?<><p>Your college has approved your enrollment.</p><Link className="button primary" href="/auth/complete">Open workspace</Link></>:data.admission?.status==="rejected"?<p role="status" className="auth-form-error">Your request was declined. Contact the college to correct your enrollment details.</p>:<>
    {data.admission&&<p role="status" className="notice">Approval pending for {data.admission.full_name}, enrollment {data.admission.enrollment_number}. You can correct your request below.</p>}
    <form onSubmit={submit} className="account-form"><label>Full name<input required maxLength={120} autoComplete="name" value={name} onChange={e=>setName(e.target.value)}/></label><label>Enrollment / registration number<input required maxLength={40} value={enrollment} onChange={e=>setEnrollment(e.target.value)}/></label><button className="button primary" disabled={busy}>{busy?"Submitting…":data.admission?"Update request":"Request student access"}</button></form></>}
    {data.institution.support_email&&<p>Need help? <a href={`mailto:${data.institution.support_email}`} className="text-button">{data.institution.support_email}</a></p>}</>}
    {message&&<p role="status" className="notice">{message}</p>}<div className="account-actions"><button className="button secondary" onClick={()=>void refresh()}>Check approval status</button><button className="button secondary" onClick={async()=>{try{await api("/api/auth/logout",{method:"POST"});router.replace("/login");}catch(err){setMessage(err instanceof Error?err.message:"Sign out failed.");}}}>Sign out</button></div>
  </section></main>;
}

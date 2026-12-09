"use client";
import { useState } from "react";
import { AppShell } from "@/components/AppShell";
import { api,useApi } from "@/components/api";
type Settings={name:string;support_email:string;admission_instructions:string};
function SettingsForm({initial}:{initial:Settings}){
  const [values,setValues]=useState(initial);const [busy,setBusy]=useState(false);const [message,setMessage]=useState("");
  async function submit(e:React.FormEvent){e.preventDefault();setBusy(true);try{await api("/api/admin/accounts",{method:"POST",body:JSON.stringify({action:"institution",...values})});setMessage("College settings saved.");}catch(err){setMessage(err instanceof Error?err.message:"Save failed.");}finally{setBusy(false);}}
  return <form className="account-form account-panel" onSubmit={submit}><label>College name<input required maxLength={120} value="National Institute of Technology Patna" readOnly/></label><label>Student support email<input required type="email" value={values.support_email} onChange={e=>setValues({...values,support_email:e.target.value})}/></label><label>Enrollment instructions<textarea required rows={5} maxLength={2000} value={values.admission_instructions} onChange={e=>setValues({...values,admission_instructions:e.target.value})}/></label><button disabled={busy} className="button primary">{busy?"Saving…":"Save college settings"}</button>{message&&<p role="status">{message}</p>}</form>;
}
export default function Institution(){const {data,error,loading}=useApi<{institution:Settings}>("/api/admin/accounts?section=institution");return <AppShell role="admin"><div className="workspace-header"><div><h1>College setup</h1><p>Campus Fix serves National Institute of Technology Patna only. Students need an exact @nitp.ac.in verified email and current approved enrollment.</p></div></div>{loading&&<p role="status">Loading settings…</p>}{error&&<p role="alert" className="notice error-notice">{error}</p>}{data&&<SettingsForm initial={data.institution}/>}<p><a href="/admin/users" className="text-button">Import students and manage access</a> · <a href="/admin/staff" className="text-button">Invite maintenance staff</a></p></AppShell>;}


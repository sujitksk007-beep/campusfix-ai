"use client";
import { useState } from "react";
import { AppShell } from "@/components/AppShell";
import { api, useApi } from "@/components/api";
type Row={id?:string;email?:string;full_name?:string;role?:string;active?:boolean;status?:string;enrollment_number?:string;action?:string;target?:string;actor_id?:string;created_at:string};
export default function Accounts() {
  const [section,setSection]=useState("users");const [page,setPage]=useState(0);
  const {data,error,loading,refresh}=useApi<{items:Row[];total:number}>(`/api/admin/accounts?section=${section}&page=${page}`);
  const [message,setMessage]=useState("");const [busy,setBusy]=useState(false);const [roster,setRoster]=useState("");
  async function change(action:string,target:string) {
    if(!confirm(`Confirm ${action.replaceAll("_"," ")} for ${target}?`)) return;
    setBusy(true);setMessage("");
    try{const result=await api<{warning?:string}>("/api/admin/accounts",{method:"POST",body:JSON.stringify({action,target})});setMessage(result.warning||"Account change saved. Current access checks use the updated membership immediately.");await refresh();}
    catch(err){setMessage(err instanceof Error?err.message:"Save failed.");}finally{setBusy(false);}
  }
  async function importRoster(e:React.FormEvent){
    e.preventDefault();setBusy(true);setMessage("");
    try{
      // TSV pasted from a spreadsheet avoids ambiguous quoted CSV fields.
      const rows=roster.trim().split(/\r?\n/).filter(Boolean).map(line=>{const columns=line.split("\t");if(columns.length!==3)throw new Error("Each row needs three tab-separated columns: email, enrollment number, full name. Do not include a header.");return {email:columns[0].trim(),enrollment:columns[1].trim(),name:columns[2].trim()};});
      if(rows.length>500)throw new Error("Paste at most 500 rows per batch.");
      await api("/api/admin/accounts",{method:"POST",body:JSON.stringify({action:"import",rows})});setMessage(`${rows.length} enrollment records approved. Students can now sign up with these exact email addresses.`);setRoster("");await refresh();
    }catch(err){setMessage(err instanceof Error?err.message:"Import failed.");}finally{setBusy(false);}
  }
  async function linkVerifiedStudent(event:React.FormEvent<HTMLFormElement>){
    event.preventDefault(); const form=new FormData(event.currentTarget);setBusy(true);setMessage("");
    try{const result=await api<{message:string}>("/api/admin/student-link",{method:"POST",body:JSON.stringify({user_id:form.get("user_id")})});setMessage(result.message);await refresh();}
    catch(error){setMessage(error instanceof Error?error.message:"Linking failed.");}finally{setBusy(false);}
  }
  return <AppShell role="admin"><div className="workspace-header"><div><h1>People & access</h1><p>Approve enrollment, manage accounts, and review administrative activity.</p></div><a className="button secondary" href="/admin/institution">College setup</a></div>
    <nav className="account-tabs" aria-label="Account sections">{[["users","Accounts"],["requests","Approval requests"],["roster","Student roster"],["audit","Audit history"]].map(([key,label])=><button key={key} className={`button ${section===key?"primary":"secondary"}`} aria-pressed={section===key} onClick={()=>{setSection(key);setPage(0);}}>{label}</button>)}</nav>
    {message&&<p role="status">{message}</p>}{error&&<p role="alert">{error}</p>}{loading&&<p role="status">Loading records…</p>}
    {section==="users"&&<form className="account-panel account-form" onSubmit={linkVerifiedStudent}><h2>Link a re-verified student email</h2><p>First verify the student identity against the college roster. The student must finish provider email-change verification. This preserves their existing ID and complaints and does not activate disabled accounts.</p><label>Existing student account ID<input name="user_id" required /></label><button className="button secondary" disabled={busy}>Link verified college email</button></form>}
    {section==="roster"&&<form className="account-panel account-form" onSubmit={importRoster}><h2>Approve an enrollment batch</h2><p>Copy three columns from your college spreadsheet: email, enrollment number, full name. Paste up to 500 rows without a header. For 5,000 students, import ten batches. Existing emails are updated; duplicate enrollment numbers are rejected atomically.</p><label>Enrollment records<textarea required rows={7} value={roster} onChange={e=>setRoster(e.target.value)} placeholder={'student@nitp.ac.in\t2026-001\tStudent Name'}/></label><button disabled={busy} className="button primary">Approve roster batch</button></form>}
    <div className="account-table"><table><thead><tr>{section==="audit"?<><th>When</th><th>Action</th><th>Target</th><th>Administrator ID</th></>:<><th>Name / email</th><th>{section==="users"?"Role / access":"Enrollment / status"}</th><th>Actions</th></>}</tr></thead><tbody>{data?.items.map(row=><tr key={row.id||row.email}>{section==="audit"?<><td>{new Date(row.created_at).toLocaleString()}</td><td>{row.action}</td><td>{row.target}</td><td>{row.actor_id}</td></>:<><td><strong>{row.full_name}</strong><br/>{row.email}{row.id&&<small style={{display:"block",overflowWrap:"anywhere"}}>{row.id}</small>}</td><td>{section==="users"?`${row.role} · ${row.active?"Active":"Disabled"}`:`${row.enrollment_number} · ${row.status}`}</td><td><div className="account-actions">{section==="users"?<><button disabled={busy} className="button secondary" onClick={()=>void change(row.active?"deactivate":"activate",row.id!)}>{row.active?"Disable":"Reactivate"}</button>{row.role!=="staff"&&<button disabled={busy||!row.active} className="button secondary" onClick={()=>void change(row.role==="admin"?"remove_admin":"grant_admin",row.id!)}>{row.role==="admin"?"Remove admin":"Assign admin"}</button>}{row.role==="staff"&&<a href="/admin/staff">Edit responsibilities</a>}</>:<>{row.status!=="approved"&&<button disabled={busy} className="button secondary" onClick={()=>void change("approve",row.email!)}>Approve</button>}{["pending","approved"].includes(row.status||"")&&<button disabled={busy} className="button secondary" onClick={()=>void change("reject",row.email!)}>{row.status==="approved"?"Revoke enrollment":"Decline"}</button>}</>}</div></td></>}</tr>)}</tbody></table>{data?.items.length===0&&<p>No records in this section.</p>}</div>
    <div className="account-tabs"><button className="button secondary" disabled={page===0||loading} onClick={()=>setPage(p=>p-1)}>Previous</button><span>Page {page+1} · {data?.total??0} records</span><button className="button secondary" disabled={loading||!data||(page+1)*50>=data.total} onClick={()=>setPage(p=>p+1)}>Next</button></div>
  </AppShell>;
}





"use client";
import { useState, useRef, useEffect } from "react";
import { AppShell } from "@/components/AppShell";
import { api, ApiError, useApi, type Hostel } from "@/components/api";
import { useRouter } from "next/navigation";
import { Upload, ArrowLeft, Send, Loader2 } from "lucide-react";
import Link from "next/link";
import { Loading } from "@/components/UI";

import { compressPhoto } from "@/lib/compress-photo";

const CATEGORIES = ["Electrical Maintenance","Plumbing / Water Issues","Wi-Fi / Connectivity","Housekeeping","Security","Civil / Structural","Campus Administration","Other"];
type Floor={id:string;label:string};
type Room={id:string;room:string;block:string;floor:string};
function LocationChoices({hostel,floor,room,onFloor,onRoom}:{hostel:string;floor:string;room:string;onFloor:(id:string)=>void;onRoom:(id:string)=>void}){
 const {data,error}=useApi<{floors:Floor[]}>(`/api/floors?hostel=${hostel}`);
 return <><label>Floor<select aria-label="Floor" required value={floor} onChange={e=>onFloor(e.target.value)}><option value="">Choose floor</option>{data?.floors.map(f=><option value={f.id} key={f.id}>{f.label}</option>)}</select></label>{error&&<p role="alert">{error}</p>}{floor&&<RoomChoice key={floor} hostel={hostel} floor={floor} room={room} onRoom={onRoom}/>}</>;
}
function RoomChoice({hostel,floor,room,onRoom}:{hostel:string;floor:string;room:string;onRoom:(id:string)=>void}){
 const [page,setPage]=useState(0);const {data,error}=useApi<{rooms:Room[];total:number}>(`/api/rooms?hostel=${hostel}&floor=${floor}&page=${page}`);
 return <><label>Room<select aria-label="Room" required value={room} onChange={e=>onRoom(e.target.value)}><option value="">Choose room</option>{data?.rooms.map(r=><option key={r.id} value={r.id}>{r.block} · {r.room}</option>)}</select></label>{data?.total===0&&<p>No rooms configured on this floor. Contact the administrator to add the actual room records.</p>}{error&&<p role="alert">{error}</p>}{(data?.total||0)>100&&<div><button type="button" disabled={!page} onClick={()=>{setPage(page-1);onRoom("");}}>Previous rooms</button><button type="button" disabled={(page+1)*100>=(data?.total||0)} onClick={()=>{setPage(page+1);onRoom("");}}>More rooms</button></div>}</>;
}

export default function NewComplaint() {
  const router = useRouter();
  const { data: hostelsData, loading: hostelsLoading } = useApi<{ hostels: Hostel[] }>("/api/hostels");
  const hostels = hostelsData?.hostels || [];

  const [form, setForm] = useState({ title: "", description: "", category: CATEGORIES[0], building: "", floor_id:"",room_id:"" });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [processing, setProcessing] = useState(false);
  const [uploadProgress,setUploadProgress]=useState<number|null>(null);
  const uploadedPath = useRef<string | null>(null);
  useEffect(() => () => { if(preview) URL.revokeObjectURL(preview); }, [preview]);
  function removePhoto() { uploadedPath.current=null;setPhoto(null);setPreview(""); }
  async function choosePhoto(file?: File) { removePhoto();if(!file)return;setProcessing(true);try{const compressed=await compressPhoto(file);setPhoto(compressed);setPreview(URL.createObjectURL(compressed));setError("");}catch(e){setError(e instanceof Error?e.message:"Photo processing failed.");}finally{setProcessing(false);} }
  const submission = useRef<{ signature: string; id: string } | null>(null);
  const inFlight = useRef(false);

  const set = (k: string, v: string) => setForm(f => ({ ...f, [k]: v,...(k==="building"?{floor_id:"",room_id:""}:k==="floor_id"?{room_id:""}:{}) }));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (inFlight.current) return;
    if (!form.building||!form.floor_id||!form.room_id) {
      setError("Please select a hostel, floor and configured room.");
      return;
    }
    inFlight.current = true;
    setSubmitting(true);
    setError("");
    try {
      const selectedHostel = hostels.find(h => h.id === form.building || h.name === form.building);
      if (!selectedHostel) {
        throw new Error("Please select a valid hostel.");
      }
      if (photo && !uploadedPath.current) {
        const upload = new FormData();
        upload.set("file", photo);
        const result = await new Promise<{path:string}>((resolve,reject)=>{const xhr=new XMLHttpRequest();xhr.open("POST","/api/uploads");xhr.upload.onprogress=event=>{if(event.lengthComputable)setUploadProgress(Math.round(event.loaded/event.total*100));};xhr.onerror=()=>reject(new Error("Photo upload interrupted. Your text is preserved; retry or remove the photo."));xhr.timeout=60000;xhr.ontimeout=()=>reject(new Error("Photo upload timed out. Retry or remove the photo to submit text only."));xhr.onload=()=>{try{const response=JSON.parse(xhr.responseText);if(xhr.status<200||xhr.status>=300)throw new Error(response.error||"Photo upload failed.");resolve(response);}catch(e){reject(e);}};setUploadProgress(0);xhr.send(upload);});
        uploadedPath.current = result.path;
        setUploadProgress(null);
      }
      const signature = JSON.stringify({ ...form, image_path: uploadedPath.current });
      if (submission.current?.signature !== signature) {
        submission.current = { signature, id: crypto.randomUUID() };
      }
      const saved = await api<{ complaint: { id: string } }>("/api/complaints", {
        method: "POST",
        body: JSON.stringify({
          ...form,
          request_id: submission.current.id,
          image_path: uploadedPath.current,
          hostel_id: selectedHostel?.id,
          building: selectedHostel?.name || form.building,
        }),
      });
      router.push(`/student/complaints/${saved.complaint.id}`);
    } catch (err) {
      if (err instanceof ApiError && err.status === 400 && /upload|photo/i.test(err.message)) uploadedPath.current = null;
      setError(err instanceof Error ? err.message : "Failed to submit complaint.");
      setSubmitting(false);
      setUploadProgress(null);
      inFlight.current = false;
    }
  };

  if (hostelsLoading) return <AppShell role="student"><Loading /></AppShell>;

  return (
    <AppShell role="student">
      <div className="workspace-header">
        <div>
          <h1>Report an Issue</h1>
          <p>Describe the problem and we will route it to the right team.</p>
        </div>
        <Link href="/student" className="button secondary"><ArrowLeft size={16} /> Back</Link>
      </div>

      {error && <div style={{ color: "#E50914", background: "#E5091410", border: "1px solid #E50914", borderRadius: "8px", padding: "0.75rem 1rem", marginBottom: "1.5rem" }}>{error}</div>}

      <p role="note">For fire, sparks, exposed wiring or immediate danger, move away and contact campus emergency or maintenance personnel directly. CampusFix is not an emergency response service.</p>
      <form data-submission-active={submitting || processing} data-unsaved={Boolean(form.title || form.description || photo)} onSubmit={handleSubmit} style={{ maxWidth: "640px", display: "flex", flexDirection: "column", gap: "1.25rem" }}>
        <div>
          <label style={{ display: "block", fontWeight: 600, marginBottom: "0.5rem" }}>Issue Title *</label>
          <input required value={form.title} onChange={e => set("title", e.target.value)} placeholder="e.g. Water leaking in bathroom" style={{ width: "100%", padding: "0.65rem 0.75rem", borderRadius: "8px", border: "1px solid var(--line)", background: "var(--card)", color: "var(--text)" }} />
        </div>

        <div>
          <label style={{ display: "block", fontWeight: 600, marginBottom: "0.5rem" }}>Description *</label>
          <textarea required value={form.description} onChange={e => set("description", e.target.value)} placeholder="Describe the issue in detail - what is happening, since when, how severe..." style={{ width: "100%", padding: "0.65rem 0.75rem", borderRadius: "8px", border: "1px solid var(--line)", background: "var(--card)", color: "var(--text)", minHeight: "100px", resize: "vertical" }} />
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem" }}>
          <div>
            <label style={{ display: "block", fontWeight: 600, marginBottom: "0.5rem" }}>Category *</label>
            <select value={form.category} onChange={e => set("category", e.target.value)} style={{ width: "100%", padding: "0.65rem 0.75rem", borderRadius: "8px", border: "1px solid var(--line)", background: "var(--card)", color: "var(--text)" }}>
              {CATEGORIES.map(c => <option key={c}>{c}</option>)}
            </select>
          </div>
          <div>
            <label style={{ display: "block", fontWeight: 600, marginBottom: "0.5rem" }}>Building *</label>
            <select required value={form.building} onChange={e => set("building", e.target.value)} style={{ width: "100%", padding: "0.65rem 0.75rem", borderRadius: "8px", border: "1px solid var(--line)", background: "var(--card)", color: "var(--text)" }}>
              <option value="" disabled>Select hostel</option>
              {hostels.map(h => <option key={h.id} value={h.id}>{h.name}</option>)}
            </select>
          </div>
        </div>

        {form.building&&<LocationChoices key={form.building} hostel={form.building} floor={form.floor_id} room={form.room_id} onFloor={id=>set("floor_id",id)} onRoom={id=>set("room_id",id)}/>}
        <div>
          <label htmlFor="complaint-photo" style={{ display: "block", fontWeight: 600, marginBottom: "0.5rem" }}><Upload size={16} /> Photo evidence (optional)</label>
          <input id="complaint-photo" type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" disabled={submitting || processing} onChange={event=>void choosePhoto(event.target.files?.[0])} />
          <label htmlFor="camera-photo">Take a photo</label>
          <input id="camera-photo" type="file" accept="image/*" capture="environment" disabled={submitting || processing} onChange={event=>void choosePhoto(event.target.files?.[0])} />
          {processing && <p role="status">Compressing photo…</p>}
          {uploadProgress!==null&&<p role="status">Uploading photo: {uploadProgress}%{uploadProgress===100?" — checking storage…":""}</p>}
          {photo && preview && <><img src={preview} alt="Compressed evidence preview — check details are readable" style={{maxWidth:"100%",maxHeight:320,borderRadius:12}}/><p>{Math.round(photo.size/1000)} KB. Confirm important details are readable.</p><button type="button" className="button secondary" onClick={removePhoto}>Remove photo / submit text only</button></>}
          <p style={{color:"var(--muted)"}}>One private photo, compressed to at most 1280 pixels and 512 KB. Photos are deleted after verified closure. If uploads are unavailable, remove the photo to submit text only.</p>
        </div>
        <button type="submit" disabled={submitting || hostelsLoading || processing} className="button primary" style={{ alignSelf: "flex-start", display: "flex", alignItems: "center", gap: "0.5rem" }}>
          {submitting ? <Loader2 size={16} className="spin" /> : <Send size={16} />} 
          {submitting ? "Submitting..." : "Submit Report"}
        </button>
      </form>
    </AppShell>
  );
}




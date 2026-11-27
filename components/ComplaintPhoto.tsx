"use client";
import {useEffect,useRef,useState} from "react";
import {api} from "./api";
export function ComplaintPhoto({id,hasPhoto}:{id:string;hasPhoto:boolean}){
 const root=useRef<HTMLDivElement>(null),dialog=useRef<HTMLDialogElement>(null);
 const [url,setUrl]=useState(""),[error,setError]=useState(""),[loading,setLoading]=useState(false);
 async function load(){setLoading(true);setError("");try{const result=await api<{image_url:string|null}>(`/api/complaints/${id}/photo`);if(!result.image_url)throw Error("Photo is no longer available.");setUrl(result.image_url);}catch(e){setError(e instanceof Error?e.message:"Photo unavailable.");}finally{setLoading(false);}}
 useEffect(()=>{if(!hasPhoto||!root.current)return;const observer=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)){void load();observer.disconnect();}},{rootMargin:"120px"});observer.observe(root.current);return()=>observer.disconnect();},[id,hasPhoto]); // signed URLs fetched only near viewport
 return <div ref={root} className="complaint-photo">{!hasPhoto?<small>No Photo Attached</small>:<>{loading&&<small role="status">Loading photo…</small>}{url&&!error&&<button type="button" className="photo-thumbnail" onClick={()=>{void load();dialog.current?.showModal();}} aria-label="Open complaint photo"><img src={url} loading="lazy" alt="Student-uploaded complaint evidence" onError={()=>setError("Photo link expired or unavailable. Refresh photo.")}/></button>}{error&&<><small role="alert">{error}</small><button type="button" onClick={()=>void load()}>Refresh photo</button></>}<dialog ref={dialog} className="photo-dialog"><button type="button" className="button secondary" onClick={()=>dialog.current?.close()}>Close photo</button>{loading?<p>Loading photo…</p>:url&&!error?<img src={url} alt="Full complaint evidence" onError={()=>setError("Photo unavailable. Close and refresh photo.")}/>:<p role="status">{error||"Open a photo to preview it."}</p>}</dialog></>}</div>;
}

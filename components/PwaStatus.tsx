"use client";
import { useEffect,useState } from "react";
export function PwaStatus(){const [offline,setOffline]=useState(false);const [waiting,setWaiting]=useState<ServiceWorker|null>(null);
 useEffect(()=>{const update=()=>setOffline(!navigator.onLine);update();window.addEventListener("online",update);window.addEventListener("offline",update);
 if("serviceWorker" in navigator)void navigator.serviceWorker.register("/sw.js").then(reg=>{if(reg.waiting)setWaiting(reg.waiting);reg.addEventListener("updatefound",()=>{const worker=reg.installing;worker?.addEventListener("statechange",()=>{if(worker.state==="installed"&&navigator.serviceWorker.controller)setWaiting(worker);});});}).catch(()=>{});
 return ()=>{window.removeEventListener("online",update);window.removeEventListener("offline",update);};},[]);
 return <>{offline&&<div role="status" className="pwa-status">Offline — reconnect to submit or view private reports.</div>}{waiting&&<button className="pwa-status" onClick={()=>{if(document.querySelector('[data-submission-active="true"]'))return;if(document.querySelector('[data-unsaved="true"]')&&!window.confirm("Your unsaved report will be lost. Reload for the update?"))return;navigator.serviceWorker.addEventListener("controllerchange",()=>location.reload(),{once:true});waiting.postMessage("ACTIVATE_UPDATE");}}>Update available — finish your report, then tap to reload</button>}</>;
}

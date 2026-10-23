"use client";
import { useState } from "react";
import { useApi } from "./api";
import type { ComplaintPage } from "@/lib/complaint-list";

export function useComplaintsPage(poll = 0) {
  const [filter, setFilter] = useState("all");
  const [cursors, setCursors] = useState<string[]>([]);
  const [extra,setExtra]=useState<Record<string,string>>({});
  const cursor = cursors.at(-1);
  const path = `/api/complaints?limit=20&status=${filter}&${new URLSearchParams(extra)}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`;
  const result = useApi<ComplaintPage>(path, poll);
  return { ...result, pagination: {
    page: cursors.length + 1, filter, loading: result.loading,
    extra,changeExtra:(key:string,value:string)=>{setExtra(old=>({...old,[key]:value,...(key==="hostel"?{floor:"",room:""}:key==="floor"?{room:""}:{})}));setCursors([]);},
    hasNext: Boolean(result.data?.next_cursor), hasPrevious: cursors.length > 0,
    next: () => { if (result.data?.next_cursor) setCursors(previous => [...previous, result.data!.next_cursor!]); },
    previous: () => setCursors(previous => previous.slice(0, -1)),
    changeFilter: (value: string) => { setFilter(value); setCursors([]); },
    reset: () => { setCursors([]); void result.refresh(); },
  } };
}

export function ComplaintPagination({ pagination: p }: { pagination: ReturnType<typeof useComplaintsPage>["pagination"] }) {
  return <div className="complaint-pagination" aria-label="Complaint list controls">
    <label>Show <select value={p.filter} onChange={e => p.changeFilter(e.target.value)}>
      <option value="all">All reports</option><option value="pending">Pending review</option>
      <option value="active">Open reports</option><option value="work">Assigned / in progress</option><option value="closed">Closed reports</option>
    </select></label>
    <button className="button secondary" disabled={!p.hasPrevious || p.loading} onClick={p.previous}>Previous page</button>
    <span aria-live="polite">Page {p.page}</span>
    <button className="button secondary" disabled={!p.hasNext || p.loading} onClick={p.next}>Next page</button>
    <button className="button secondary" onClick={p.reset}>Refresh list</button>
    <label>Priority<select value={p.extra.priority||""} onChange={e=>p.changeExtra("priority",e.target.value)}><option value="">All priorities</option>{["critical","high","medium","low"].map(v=><option key={v}>{v}</option>)}</select></label>
    <label>From (IST)<input type="date" value={p.extra.from||""} onChange={e=>p.changeExtra("from",e.target.value)}/></label><label>Through (IST)<input type="date" value={p.extra.to||""} onChange={e=>p.changeExtra("to",e.target.value)}/></label>
    <LocationFilters p={p}/>
    <small>Newest submitted first. Up to 20 reports per page. Refresh to include new reports.</small>
  </div>;
}
function LocationFilters({p}:{p:ReturnType<typeof useComplaintsPage>["pagination"]}){const {data}=useApi<{hostels:{id:string;name:string}[]}>("/api/hostels");return <><label>Hostel<select value={p.extra.hostel||""} onChange={e=>p.changeExtra("hostel",e.target.value)}><option value="">All authorized hostels</option>{data?.hostels.map(h=><option key={h.id} value={h.id}>{h.name}</option>)}</select></label>{p.extra.hostel&&<FloorFilters key={p.extra.hostel} p={p}/>}</>;}
function FloorFilters({p}:{p:ReturnType<typeof useComplaintsPage>["pagination"]}){const {data}=useApi<{floors:{id:string;label:string}[]}>(`/api/floors?hostel=${p.extra.hostel}`);return <><label>Floor<select value={p.extra.floor||""} onChange={e=>p.changeExtra("floor",e.target.value)}><option value="">All floors</option>{data?.floors.map(f=><option key={f.id} value={f.id}>{f.label}</option>)}</select></label>{p.extra.floor&&<RoomFilters key={p.extra.floor} p={p}/>}</>;}
function RoomFilters({p}:{p:ReturnType<typeof useComplaintsPage>["pagination"]}){const {data}=useApi<{rooms:{id:string;room:string}[]}>(`/api/rooms?hostel=${p.extra.hostel}&floor=${p.extra.floor}`);return <label>Room<select value={p.extra.room||""} onChange={e=>p.changeExtra("room",e.target.value)}><option value="">All rooms</option>{data?.rooms.map(r=><option key={r.id} value={r.id}>{r.room}</option>)}</select></label>;}

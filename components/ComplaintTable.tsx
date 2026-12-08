import {ComplaintPhoto} from "./ComplaintPhoto";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { type Complaint, type Role, dateTime } from "./api";
import { StatusBadge } from "./StatusBadge";
export function ComplaintTable({ items, role = "student" }: { items: Complaint[]; role?: Role }) { return <div className="table-wrap"><table><thead><tr><th scope="col">Photo</th><th scope="col">Report</th><th scope="col">Location</th><th scope="col">Priority</th><th scope="col">Status</th><th scope="col">Department</th><th scope="col"><span className="sr-only">Details</span></th></tr></thead><tbody>{items.map(item => <tr key={item.id}><td><ComplaintPhoto id={item.id} hasPhoto={!!item.image_path}/></td><td><div className="issue-cell"><Link href={`/${role}/complaints/${item.id}`}>{item.title}</Link><span>{item.public_id || item.id.slice(0, 8)} <span aria-hidden="true">·</span> {dateTime(item.created_at)}</span></div></td><td>{item.location || (item.room_number ? `Room ${item.room_number}` : "Not specified")}</td><td><StatusBadge value={item.priority}/></td><td><StatusBadge value={item.status}/></td><td className="muted">{item.department}</td><td><Link className="table-open" href={`/${role}/complaints/${item.id}`} aria-label={`View ${item.title}`}><ArrowUpRight size={17}/></Link></td></tr>)}</tbody></table></div>; }


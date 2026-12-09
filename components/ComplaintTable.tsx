import { ComplaintPhoto } from "./ComplaintPhoto";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { type Complaint, type Role, dateTime } from "./api";
import { StatusBadge } from "./StatusBadge";

export function ComplaintTable({
  items,
  role = "student",
  staffNames,
}: {
  items: Complaint[];
  role?: Role;
  staffNames?: Record<string, string>;
}) {
  const showStaffColumn = role === "admin";
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th scope="col">Evidence</th>
            {showStaffColumn && <th scope="col">Staff Photo</th>}
            <th scope="col">Report</th>
            {showStaffColumn && <th scope="col">Staff Submission</th>}
            <th scope="col">Location</th>
            <th scope="col">Priority</th>
            <th scope="col">Status</th>
            <th scope="col">Department</th>
            <th scope="col"><span className="sr-only">Details</span></th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => {
            const staffLabel = item.assigned_staff_id ? staffNames?.[item.assigned_staff_id] || "Staff assigned" : null;
            const activityTime = item.resolved_at || (item.status !== "pending_approval" ? item.updated_at : null);
            return (
              <tr key={item.id}>
                <td><ComplaintPhoto id={item.id} hasPhoto={!!item.image_path} eager /></td>
                {showStaffColumn && (
                  <td><ComplaintPhoto id={item.id} hasPhoto={!!item.resolution_image_path} kind="resolution" eager /></td>
                )}
                <td>
                  <div className="issue-cell">
                    <Link href={`/${role}/complaints/${item.id}`}>{item.title}</Link>
                    <span>{item.public_id || item.id.slice(0, 8)} <span aria-hidden="true">·</span> {dateTime(item.created_at)}</span>
                  </div>
                </td>
                {showStaffColumn && (
                  <td>
                    <div className="issue-cell">
                      {staffLabel && <strong>{staffLabel}</strong>}
                      {item.resolution_note ? (
                        <span style={{ color: "var(--text)" }}>{item.resolution_note}</span>
                      ) : (
                        <span>{item.resolution_image_path ? "Photo uploaded" : "No note yet"}</span>
                      )}
                      {item.eta && !["resolved", "verified", "rejected", "duplicate"].includes(item.status) && (
                        <span>ETA: {dateTime(item.eta)}</span>
                      )}
                      {activityTime && <span>Updated: {dateTime(activityTime)}</span>}
                    </div>
                  </td>
                )}
                <td>{item.location || (item.room_number ? `Room ${item.room_number}` : "Not specified")}</td>
                <td><StatusBadge value={item.priority} /></td>
                <td><StatusBadge value={item.status} /></td>
                <td className="muted">{item.department}</td>
                <td>
                  <Link className="table-open" href={`/${role}/complaints/${item.id}`} aria-label={`View ${item.title}`}>
                    <ArrowUpRight size={17} />
                  </Link>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}


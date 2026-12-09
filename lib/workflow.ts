import { ALL_DEPARTMENTS } from "./priority";
import type { Complaint, ComplaintStatus, Profile } from "./types";

export function canReadComplaint(profile: Profile, complaint: Complaint): boolean {
  if (profile.role === "admin") return true;
  if (profile.role === "student") return complaint.reporter_id === profile.id;
  if (profile.role === "staff") {
    if (!profile.department || (profile.department !== ALL_DEPARTMENTS && profile.department !== complaint.department)) return false;
    if (complaint.hostel_id) {
      if (!profile.staff_hostels || profile.staff_hostels.length === 0) return false;
      return profile.staff_hostels.some((sh) => sh.hostel_id === complaint.hostel_id);
    }
    return true;
  }
  return false;
}

export function allowedTransitions(profile: Profile, complaint: Complaint): ComplaintStatus[] {
  if (!canReadComplaint(profile, complaint)) return [];
  if (profile.role === "student") return complaint.status === "resolved" ? ["verified", "pending_approval"] : [];
  if (profile.role === "admin") {
    if (complaint.status === "pending_approval") return ["approved", "rejected", "duplicate"];
    if (complaint.status === "resolved") return ["verified", "pending_approval"];
    if (["verified", "rejected", "duplicate"].includes(complaint.status)) return ["pending_approval"];
    return [];
  }
  if (profile.role === "staff") {
    if (complaint.status === "approved") return ["work_started"];
    if (complaint.status === "work_started") return ["in_progress"];
    if (complaint.status === "in_progress") return ["resolved"];
    return [];
  }
  return [];
}

export const isUuid = (value: unknown): value is string => typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);

export function detectImageType(bytes: Uint8Array): "jpg" | "png" | "webp" | null {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "jpg";
  if ([137, 80, 78, 71, 13, 10, 26, 10].every((v, i) => bytes[i] === v)) return "png";
  const ascii = (start: number, end: number) => String.fromCharCode(...bytes.slice(start, end));
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "webp";
  return null;
}

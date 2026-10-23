export type Role = "student" | "staff" | "admin";
export type ComplaintStatus = "pending_approval" | "approved" | "work_started" | "in_progress" | "resolved" | "verified" | "rejected" | "duplicate";
export type Priority = "low" | "medium" | "high" | "critical";

export type Profile = {
  id: string;
  email: string | null;
  whatsapp_number?: string | null;
  full_name: string;
  role: Role;
  department: string | null;
  phone: string | null;
  active: boolean;
  call_enabled: boolean;
  staff_hostels?: { hostel_id: string }[];
};

export type Hostel = { id: string; name: string; description: string | null; active: boolean; created_at: string };
export type Complaint = {
  id: string;
  public_id: string;
  request_id: string;
  reporter_id: string;
  title: string;
  description: string;
  hostel_id: string | null;
  location: string;
  category: string;
  department: string;
  priority: Priority;
  priority_reason: string;
  status: ComplaintStatus;
  assigned_staff_id: string | null;
  eta: string | null;
  stacked_count: number;
  summary: string | null;
  image_path: string | null;
  resolution_note: string | null;
  last_actor_id: string | null;
  created_at: string;
  updated_at: string;
  resolved_at: string | null;
};

export type ComplaintUpdate = { id: string; complaint_id: string; actor_id: string | null; status: ComplaintStatus; note: string; created_at: string };
export type Notification = { id: string; user_id: string; complaint_id: string | null; title: string; body: string; is_read: boolean; created_at: string };
export type StaffInvite = { 
  email: string; 
  full_name: string; 
  department: string; 
  phone: string | null; 
  call_enabled: boolean; 
  active: boolean; 
  hostel_ids: string[];
  invite_token?: string;
  activation_status?: "INVITED" | "PENDING_ACTIVATION" | "ACTIVE";
  created_at: string; 
};
export type CallStatus = "queued" | "dispatching" | "blocked" | "uncertain" | "initiated" | "ringing" | "in-progress" | "completed" | "busy" | "failed" | "no-answer" | "canceled";
export type CallJob = {
  id: string;
  complaint_id: string;
  recipient_id: string;
  phone: string | null;
  status: CallStatus;
  attempts: number;
  provider_sid: string | null;
  callback_sequence: number;
  last_error: string | null;
  available_at: string;
  claimed_at: string | null;
  issue_title: string;
  location: string;
  priority: Priority;
  created_at: string;
  updated_at: string;
};

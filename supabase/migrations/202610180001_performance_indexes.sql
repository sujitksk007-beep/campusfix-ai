-- Performance Migration: Targeted indexes for smart stacking, hostel complaint lookups, and RLS joins
-- Supports query: WHERE hostel_id = $1 AND category = $2 AND status IN (...) ORDER BY created_at DESC LIMIT 1
CREATE INDEX IF NOT EXISTS complaints_hostel_category_status_created 
  ON public.complaints(hostel_id, category, status, created_at DESC);

-- Supports RLS checks on complaints(hostel_id) for staff_hostels junction lookups
CREATE INDEX IF NOT EXISTS complaints_hostel_id 
  ON public.complaints(hostel_id);

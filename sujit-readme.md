# Sujit's CampusFix Project Guide

Welcome to the comprehensive guide for **CampusFix**, a smart campus issue reporting and resolution platform tailored for NIT Patna. This document details everything about what this project is, how it's built, the data connections, and the minute details of workflows like the signup window.

---

## 1. What is this Project?
**CampusFix** is a specialized campus maintenance and complaint management application designed to replace informal reporting (like WhatsApp groups, phone calls, or paper registers). It allows students to report issues (like a broken fan, Wi-Fi outage, or plumbing issue), routes them to the correct department based on priority and category, and alerts the respective staff—sometimes even through automated voice calls for critical issues.

**Key Features:**
- Role-based Access (Student, Staff, Admin)
- Secure Email OTP Sign-in (Restricted to `@nitp.ac.in` for students)
- Priority Routing (Critical, High, Medium, Low) based on deterministic rules
- Automated Twilio Voice Call alerts for severe issues (e.g., Fire, Electrical Sparks)
- Real-time updates and notification system

---

## 2. How is it Made? (Tech Stack)

The project uses a modern web stack:
* **Frontend:** Next.js (App Router, version 16.3.4), React 19, Tailwind CSS (for styling), and Lucide React (for icons).
* **Backend:** Next.js Server Components and Route Handlers (API).
* **Database & Auth:** Supabase (PostgreSQL). It handles all user authentication, database storage, Row Level Security (RLS), and Image Storage for complaint photos.
* **Communication:** Twilio API for dispatching voice calls to staff/admins for critical complaints.
* **Testing:** Node native test runner (for logic) and Playwright/PGlite (for database and end-to-end tests).

---

## 3. Data and Connections Built

The platform is deeply integrated with **Supabase** and **Twilio**.

### Database Architecture (Supabase PostgreSQL)
The data is structured into several interconnected tables guarded by strict Row Level Security (RLS) ensuring users only see what they are allowed to:
- **`profiles`**: Stores user information and roles (Student, Staff, Admin).
- **`departments`**: Defines the maintenance departments (e.g., IT Support, Civil, Electrical, Mess & Food Safety).
- **`complaints`**: The core table storing the issue details (Title, Description, Image URL, Category, Location, AI-determined Priority, Status).
- **`complaint_updates`**: Tracks the timeline and history of a complaint (e.g., Status changed from Pending to In Progress).
- **`notifications` & `outbox`**: Handles in-app alerts and queues voice calls.

### External Connections
1. **Supabase Auth API**: Connected for handling Magic Links and OTPs sent via SMTP to user emails.
2. **Supabase Storage**: Connected to upload and retrieve private complaint images securely.
3. **Twilio Voice API**: Connected via server-side API. A cron scheduler hits an endpoint (`/api/jobs/dispatch`) every minute, which reads the `outbox` table and uses Twilio to dial the phone numbers of staff for Critical/High priority issues.

---

## 4. The Signup & Authentication Window (Minute Details)

The authentication system is highly secure and role-based. There is **no manual role picker** on the signup window to prevent students from pretending to be admins. 

**How it works:**
1. **The Login Screen (`/login`)**: All users (Students, Staff, Admins) use the exact same login window. 
2. **Input**: The user enters their email address. No password is required.
3. **OTP Generation**: Supabase generates a secure One-Time Password (OTP) or Magic Link and sends it to the provided email via SMTP.
4. **Verification**: 
   - The user enters the OTP in the app.
   - **Student Constraint**: The backend checks the domain. If the user is a student, their email **must** end with `@nitp.ac.in`. If not, access is denied.
5. **Role Assignment**: 
   - If it's a new `@nitp.ac.in` email, a Student profile is automatically created.
   - Staff and Admin accounts **cannot sign up on their own**. An existing Admin must manually invite/create Staff and Admin profiles in the system first. 
   - When a staff member logs in with their email, the database checks their profile and automatically redirects them to the Staff Dashboard instead of the Student Dashboard.

---

## 5. Minute Workflow Details

### A. Student Submitting a Complaint
- The student visits `/student/new-complaint`.
- They fill out the category, specific location (hostel room), description, and upload a photo.
- The Next.js API receives the data, uploads the photo to Supabase Storage, and saves the image URL.
- The server analyzes the text (e.g., "sparking wire in room 204") and deterministically categorizes it as **Critical** priority and routes it to **Electrical Maintenance**.
- The database creates the complaint and logs the creation event in the timeline.

### B. Staff & Voice Alerts
- The complaint appears in the designated department's queue (`/staff`).
- Because the issue is "Critical", the database triggers an entry into the call outbox.
- Within 1 minute, the background scheduler fires, Twilio reads the outbox, and dials the on-duty Electrical Maintenance staff's phone number to wake them up/alert them.
- Staff acknowledges the issue on their dashboard, changes the status to "In Progress", and eventually "Resolved" (requiring mandatory resolution notes).
- The student receives an in-app notification to verify the resolution or reopen the issue.

### C. Admin Oversight
- Admins have a global dashboard (`/admin`) where they can see all complaints.
- They can override priorities manually if the system misclassified an issue.
- They manage the backend settings: adding new hostels, assigning staff to departments, and configuring Twilio phone numbers.

---

## 6. How to Start the App Locally

If you need to run the code on your machine:
1. Ensure Node.js (version 22+) is installed.
2. Open terminal in the project root.
3. Run `npm install` (or `npm ci`).
4. Duplicate the `.env.example` file and rename it to `.env.local`, then fill in your Supabase and Twilio API keys.
5. Run `npm run dev`.
6. Open `http://localhost:3000` in your browser.

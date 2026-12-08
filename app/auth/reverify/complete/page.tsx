import Link from "next/link";
import { AuthFrame } from "@/components/AuthFrame";

export default function ReverifyCompletePage() {
  return (
    <AuthFrame title="Email change verification">
      <h2>Check both email inboxes</h2>
      <p>
        After confirming the messages sent to your current and new college addresses, contact an administrator to link the verified address to your existing student account.
      </p>
      <p>Your account ID and existing complaints stay in place. Access resumes after the administrator completes the link.</p>
      <Link className="button secondary" href="/login">Return to sign in</Link>
    </AuthFrame>
  );
}

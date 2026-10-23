import { UserProfile } from "@clerk/nextjs";
import { authProvider } from "@/lib/auth-provider";
import { AppShell } from "@/components/AppShell";
import { AuthLoading } from "@/components/AuthLoading";

export default function AccountPage() {
  if (authProvider() === "supabase") return <AppShell><h1>Account & password</h1><p>Your college verifies your enrollment identity. Internal login addresses are usernames, not verified contact emails. For password recovery, verify your identity with the administrator, obtain a new single-use credential, and use Activate account / recover access on the sign-in page.</p></AppShell>;
  return <AppShell><h1>Account & password</h1><UserProfile routing="hash" fallback={<AuthLoading />} /></AppShell>;
}

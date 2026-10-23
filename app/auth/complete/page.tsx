import { auth } from "@clerk/nextjs/server";
import { authProvider } from "@/lib/auth-provider";
import CompleteSignIn from "@/components/CompleteSignIn";

export default async function CompletePage() {
  if (authProvider() === "clerk") {
    const session = await auth();
    if (!session.userId) return <main className="auth-card-container"><div><h1>Sign in to continue</h1><a href="/login">Sign in</a></div></main>;
  }
  return <CompleteSignIn />;
}

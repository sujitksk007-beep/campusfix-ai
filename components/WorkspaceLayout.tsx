import { ClerkProvider } from "@clerk/nextjs";
import { auth } from "@clerk/nextjs/server";
import { authProvider } from "@/lib/auth-provider";
import { ApiProvider } from "./ApiProvider";
import { ClerkSession } from "./ClerkSession";

/** Session initialization is streamed once per workspace layout, not once per page. */
export default async function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  if (authProvider() === "supabase") return <ApiProvider>{children}</ApiProvider>;
  const { userId } = await auth();
  return <ClerkProvider dynamic signInUrl="/login" signUpUrl="/signup">
    <ApiProvider key={userId ?? "signed-out"}><ClerkSession>{children}</ClerkSession></ApiProvider>
  </ClerkProvider>;
}

"use client";
import { useAuth, useClerk } from "@clerk/nextjs";
import { useEffect, useRef } from "react";
import { SignOutContext } from "./SignOutContext";
import { useRouter } from "next/navigation";
import { PageSkeleton } from "./PageSkeleton";

export function ClerkSession({ children }: { children: React.ReactNode }) {
  const { isLoaded, userId } = useAuth();
  const { signOut } = useClerk();
  const previous = useRef(userId);
  const router = useRouter();
  useEffect(() => {
    if (!isLoaded) return;
    if (previous.current !== userId) {
      previous.current = userId;
      window.dispatchEvent(new Event("campusfix:session"));
      router.refresh();
    }
    if (!userId) router.replace("/login");
  }, [isLoaded, userId, router]);
  if (!isLoaded || !userId) return <PageSkeleton />;
  return <SignOutContext.Provider value={async () => {
    await signOut();
    window.dispatchEvent(new Event("campusfix:session"));
  }}>{children}</SignOutContext.Provider>;
}

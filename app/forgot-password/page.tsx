import type { Metadata } from "next";
import { AuthFrame } from "@/components/AuthFrame";
import { ForgotPasswordForm } from "@/components/PasswordRecoveryForms";

export const metadata: Metadata = { title: "Forgot password | CampusFix" };

export default async function ForgotPasswordPage({ searchParams }: { searchParams: Promise<{ recovery?: string }> }) {
  const params = await searchParams;
  return <AuthFrame title="Recover your account"><ForgotPasswordForm recoveryLinkVerified={params.recovery === "verified"} /></AuthFrame>;
}

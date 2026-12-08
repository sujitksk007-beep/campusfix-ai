import type { Metadata } from "next";
import { AuthFrame } from "@/components/AuthFrame";
import { ResetPasswordForm } from "@/components/PasswordRecoveryForms";

export const metadata: Metadata = { title: "Reset password | CampusFix" };

export default function ResetPasswordPage() {
  return <AuthFrame title="Choose a new password"><ResetPasswordForm /></AuthFrame>;
}

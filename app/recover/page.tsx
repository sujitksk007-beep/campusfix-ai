import { redirect } from "next/navigation";

export default function LegacyRecoveryLink() {
  redirect("/forgot-password");
}

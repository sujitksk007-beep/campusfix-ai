import { StaffSetupForm } from "@/components/StaffSetupForm";

export default async function StaffSetupPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token = "" } = await searchParams;
  return <StaffSetupForm token={token} />;
}

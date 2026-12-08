import { redirect } from "next/navigation";
import { currentCampusProfile } from "@/lib/campusfix-session";
import { HttpError } from "@/lib/http";
import { ApiProvider } from "./ApiProvider";

/** All migrated workspaces use the same live Auth.js/PostgreSQL identity as their APIs. */
export default async function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  let profile;
  try {
    profile = await currentCampusProfile();
  } catch (error) {
    if (error instanceof HttpError && error.status === 401) redirect("/login");
    throw error;
  }
  return <ApiProvider key={profile.id}>{children}</ApiProvider>;
}

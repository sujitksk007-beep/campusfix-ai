import { redirect } from "next/navigation";
import { currentCampusProfile } from "@/lib/campusfix-session";
import { HttpError } from "@/lib/http";
import type { Role } from "@/lib/types";
import WorkspaceLayout from "./WorkspaceLayout";
export default async function RoleWorkspace({role,children}:{role:Role;children:React.ReactNode}){
  let profile;
  try {profile=await currentCampusProfile();}
  catch(error){if(error instanceof HttpError&&error.status===401)redirect("/login");if(error instanceof HttpError&&error.status===403)redirect("/auth/complete");throw error;}
  if(profile.role!==role)redirect(`/${profile.role}`);
  return <WorkspaceLayout>{children}</WorkspaceLayout>;
}

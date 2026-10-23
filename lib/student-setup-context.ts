import { createServerPkceClient, createServiceClient } from "./supabase-server";
import { HttpError } from "./http";
import { databaseError } from "./validation";
import { studentEmail } from "./nitp-policy";
export async function studentSetupContext() {
 const auth=await createServerPkceClient(),db=createServiceClient();
 const {data,error}=await auth.auth.getUser();
 if(error||!data.user)throw new HttpError(401,"Your session expired. Request a new college verification link.");
 studentEmail(data.user.email);
 const profile=await db.from("profiles").select("role,active,email").eq("id",data.user.id).single();
 if(profile.error||profile.data.role!=="student"||!profile.data.active||profile.data.email!==data.user.email)throw new HttpError(403,"An active verified student account is required.");
 const proof=await db.rpc("student_identity_verified",{p_user:data.user.id,p_complete:false});
 databaseError(proof.error);
 if(!proof.data)throw new HttpError(403,"Verify your college identity before creating a password.");
 const claims=await auth.auth.getClaims();
 const session=await db.rpc("college_session_valid",{p_user:data.user.id,p_session:claims.data?.claims?.session_id??null});
 if(claims.error||session.error||!session.data)throw new HttpError(401,"Session expired. Verify your college identity again.");
 const password=await db.rpc("student_password_status",{p_user:data.user.id});
 databaseError(password.error);
 return {auth,db,user:data.user,hasPassword:password.data===true};
}

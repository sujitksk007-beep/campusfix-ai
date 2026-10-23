import { assertSameOrigin, errorResponse, HttpError, readJson } from "@/lib/http";
import { securePassword } from "@/lib/nitp-policy";
import { databaseError } from "@/lib/validation";
import { studentSetupContext } from "@/lib/student-setup-context";
export async function GET() {
 try {
  const {db,user,hasPassword}=await studentSetupContext();
  if(hasPassword){const complete=await db.rpc("complete_student_onboarding",{p_user:user.id,p_skip:false});databaseError(complete.error);}
  return Response.json({hasPassword},{headers:{"Cache-Control":"no-store"}});
 }catch(error){return errorResponse(error);}
}
export async function POST(request:Request){
 try{
  assertSameOrigin(request);
  const body=await readJson(request,2048);
  if(Object.keys(body).some(k=>k!=="password"))throw new HttpError(400,"Only a new password is accepted.");
  const {auth,db,user,hasPassword}=await studentSetupContext();
  if(!hasPassword){
   const password=securePassword(body.password);
   const updated=await auth.auth.updateUser({password});
   if(updated.error)throw new HttpError(400,"Password could not be saved. Use a stronger password, or request a fresh verification link if your provider requires a recent sign-in.");
  }
  // Confirm provider storage, including retries after a successful save but lost response.
  const state=await db.rpc("student_password_status",{p_user:user.id});databaseError(state.error);
  if(!state.data)throw new HttpError(503,"Password setup is not yet confirmed. Please retry.");
  const complete=await db.rpc("complete_student_onboarding",{p_user:user.id,p_skip:false});databaseError(complete.error);
  return Response.json({redirect:"/student"},{headers:{"Cache-Control":"no-store"}});
 }catch(error){return errorResponse(error);}
}

import {createServerPkceClient,createServiceClient} from "@/lib/supabase-server";
import {assertSameOrigin,errorResponse,HttpError,readJson} from "@/lib/http";
import {provisionAndDestination} from "@/lib/student-onboarding";
import {databaseError} from "@/lib/validation";
export async function POST(request:Request){
 try{
  assertSameOrigin(request);const body=await readJson(request,16000);
  if(typeof body.access_token!=="string"||typeof body.refresh_token!=="string")throw new HttpError(401,"Verification link is missing or expired. Request a new link.");
  const auth=await createServerPkceClient();
  const exchanged=await auth.auth.setSession({access_token:body.access_token,refresh_token:body.refresh_token});
  if(exchanged.error)throw new HttpError(401,"Verification session expired. Request a new link.");
  try{
   const current=await auth.auth.getUser(),claims=await auth.auth.getClaims();
   const methods=claims.data?.claims?.amr as {method:string;timestamp:number}[]|undefined;
   if(current.error||!current.data.user?.email_confirmed_at||claims.error||!methods?.some(m=>m.method==="otp"&&m.timestamp>Date.now()/1000-900))throw new HttpError(403,"A recent email verification link is required.");
   const user=current.data.user,db=createServiceClient();
   if(user.email?.toLowerCase().endsWith("@nitp.ac.in")){const proof=await db.rpc("record_student_email_verification",{p_user:user.id});databaseError(proof.error);}
   return Response.json({redirect:await provisionAndDestination(db,user)},{headers:{"Cache-Control":"no-store"}});
  }catch(error){await auth.auth.signOut({scope:"local"});throw error;}
 }catch(error){return errorResponse(error);}
}

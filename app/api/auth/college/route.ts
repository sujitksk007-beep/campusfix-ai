import { credentialHash } from "@/lib/college-auth";
import { createServiceClient, createServerPkceClient } from "@/lib/supabase-server";
import { assertSameOrigin, errorResponse, readJson, HttpError } from "@/lib/http";
import { databaseError } from "@/lib/validation";
import { authProvider } from "@/lib/auth-provider";
import { accountEmail } from "@/lib/nitp-policy";
import { requireUser } from "@/lib/auth";
export async function POST(request: Request) {
 try {
 assertSameOrigin(request);
 if(authProvider()!=="supabase") throw new HttpError(503,"College password sign-in requires the operator to complete the Supabase authentication cutover.");
 const body=await readJson(request); const identifier=accountEmail(body.identifier);
 if(body.credential===undefined)throw new HttpError(400,"Sign in with email and password through the common login form.");
 if(typeof body.password!=="string" || body.password.length<12 || body.password.length>128) throw new HttpError(400,"Use a password between 12 and 128 characters.");
 const db=createServiceClient();
 // Global + identifier limits are independent of spoofable client forwarding headers.
 for(const key of ["college:global",`college:${credentialHash(identifier)}`]) {
   const {data,error}=await db.rpc("college_auth_attempt",{p_key:key});databaseError(error);if(!data)throw new HttpError(429,"Too many attempts. Wait fifteen minutes or contact the administrator.");
 }
 if(body.credential!==undefined) {
  if(typeof body.credential!=="string" || !/^[A-Za-z0-9_-]{43}$/.test(body.credential))throw new HttpError(400,"Invalid or expired activation credential.");
  const hash=credentialHash(body.credential);
  const {data,error}=await db.rpc("consume_college_credential",{p_identifier:identifier,p_hash:hash});databaseError(error);
  const credential=data?.[0];if(!credential || credential.role!=="staff" || credential.login_alias!==identifier)throw new HttpError(400,"Invalid or expired staff invitation.");
  const recovered=await db.rpc("college_activation_identity",{p_identifier:identifier,p_hash:hash});databaseError(recovered.error);
  let userId=credential.user_id || recovered.data;
  const existingIdentity=!!userId;
  if(!userId) {
    // Staff identity is attested by the administrator via private invitation delivery.
    const result=await db.auth.admin.createUser({email:credential.login_alias,password:body.password,email_confirm:true});
    if(result.error || !result.data.user)throw new HttpError(503,"Activation could not finish. Ask the administrator to reconcile the account and reissue a credential.");
    userId=result.data.user.id;
  }
  const finished=await db.rpc("finish_college_activation",{p_identifier:identifier,p_hash:hash,p_user:userId});
  if(finished.error?.code==="42501")throw new HttpError(403,"College approval changed. Contact the administrator for a new credential.");
  databaseError(finished.error);
  if(existingIdentity) {
    const result=await db.auth.admin.updateUserById(userId,{password:body.password});if(result.error)throw new HttpError(503,"Recovery failed. Ask the administrator to reissue your invitation.");
  }
  // JWT timestamps have one-second precision; issue the new session after the revocation boundary.
  await new Promise(resolve=>setTimeout(resolve,1100));
 }
 const auth=await createServerPkceClient();const {data,error}=await auth.auth.signInWithPassword({email:identifier,password:body.password});
 if(error || !data.user)throw new HttpError(401,"Invalid login details.");
 const result=await db.from("profiles").select("role,active").eq("id",data.user.id).single();
 if(result.error || !result.data?.active){await auth.auth.signOut();throw new HttpError(403,"Account unavailable. Contact the administrator.");}
 const {profile}=await requireUser(["staff"]);
 return Response.json({role:profile.role},{headers:{"Cache-Control":"no-store"}});
 }catch(error){return errorResponse(error);}
}

import { randomBytes } from "node:crypto";
import { requireUser } from "@/lib/auth";
import { collegeIdentifier, credentialHash } from "@/lib/college-auth";
import { assertSameOrigin, errorResponse, readJson, HttpError } from "@/lib/http";
import { databaseError } from "@/lib/validation";
import { accountEmail } from "@/lib/nitp-policy";
export async function POST(request: Request) {
 try { assertSameOrigin(request); const {db,profile}=await requireUser(["admin"]); const body=await readJson(request); const identifier=collegeIdentifier(body.identifier); const token=randomBytes(32).toString("base64url");
 if(body.staff!==true) throw new HttpError(400,"Students must verify their @nitp.ac.in email and approved enrollment; offline student activation is disabled.");
 accountEmail(identifier);
 const {error}=await db.rpc("issue_college_credential",{p_actor:profile.id,p_identifier:identifier,p_alias:identifier,p_hash:credentialHash(token),p_staff:true});
 if(error?.code==="22023") throw new HttpError(400,"Import an approved roster entry or create an active staff invitation first."); databaseError(error);
 const origin=new URL(process.env.APP_URL || request.url).origin;
 return Response.json({identifier,credential:token,invitation_url:`${origin}/login#invite=${encodeURIComponent(token)}&email=${encodeURIComponent(identifier)}`,expires_in_hours:48},{headers:{"Cache-Control":"no-store"}});
 }catch(error){return errorResponse(error);}
}

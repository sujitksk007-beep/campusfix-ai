import { NextResponse } from "next/server";
import { requireUser, normalizeEmail } from "@/lib/auth";
import { assertSameOrigin, errorResponse, HttpError, readJson } from "@/lib/http";
import { databaseError, textField, uuidField } from "@/lib/validation";
import { revokeAccountSessions } from "@/lib/revoke-account-sessions";
import { studentEmail, INSTITUTION_NAME } from "@/lib/nitp-policy";

export async function GET(req: Request) {
  try {
    const {db} = await requireUser(["admin"]);
    const params = new URL(req.url).searchParams;
    const section = params.get("section") || "users";
    const page = Number(params.get("page") || 0);
    if(!Number.isSafeInteger(page) || page<0 || page>100000) throw new HttpError(400,"Invalid page.");
    const from = page*50;
    let query;
    if(section==="users") query=db.from("profiles").select("id,email,full_name,role,active,department,created_at",{count:"exact"}).order("created_at").order("id");
    else if(section==="requests") query=db.from("student_admissions").select("email,full_name,enrollment_number,status,created_at",{count:"exact"}).eq("status","pending").order("created_at").order("email");
    else if(section==="roster") query=db.from("student_admissions").select("email,full_name,enrollment_number,status,created_at",{count:"exact"}).order("created_at").order("email");
    else if(section==="audit") query=db.from("account_audit").select("id,actor_id,action,target,details,created_at",{count:"exact"}).order("id",{ascending:false});
    else if(section==="institution") {
      const {data,error}=await db.from("institution_settings").select("name,support_email,admission_instructions").eq("id",true).single();
      databaseError(error); return NextResponse.json({institution:data},{headers:{"Cache-Control":"no-store"}});
    } else throw new HttpError(400,"Invalid section.");
    const {data,error,count}=await query.range(from,from+49);
    databaseError(error);
    return NextResponse.json({items:data,total:count,page},{headers:{"Cache-Control":"no-store"}});
  } catch(error) { return errorResponse(error); }
}
export async function POST(req: Request) {
  try {
    assertSameOrigin(req);
    const {db,profile}=await requireUser(["admin"]);
    const body=await readJson(req,256*1024);
    const action=textField(body.action,"Action",1,30);
    let target="college"; let data: Record<string,unknown>={};
    if(["activate","deactivate","grant_admin","remove_admin"].includes(action)) target=uuidField(body.target);
    else if(["approve","reject"].includes(action)) target=action==="approve"?studentEmail(body.target):normalizeEmail(body.target);
    else if(action==="import") {
      if(!Array.isArray(body.rows)||body.rows.length<1||body.rows.length>500) throw new HttpError(400,"Import between 1 and 500 students per batch.");
      data={rows:body.rows.map((row: unknown)=>{if(!row||typeof row!=="object"||Array.isArray(row))throw new HttpError(400,"Each enrollment row must be an object.");const record=row as Record<string,unknown>;return {email:studentEmail(record.email),name:textField(record.name,"Full name",2,120),enrollment:textField(record.enrollment,"Enrollment number",1,40)};})};
    } else if(action==="institution") data={name:INSTITUTION_NAME,support_email:normalizeEmail(body.support_email),admission_instructions:textField(body.admission_instructions,"Admission instructions",1,2000)};
    else throw new HttpError(400,"Unsupported account action.");
    const {error}=await db.rpc("manage_college_account",{p_actor:profile.id,p_action:action,p_target:target,p_data:data});
    if(error?.code==="42501") throw new HttpError(403,"This change is not permitted. Keep another active administrator; your own access requires their review. For disabled accounts, retry Disable to finish session revocation before reactivating.");
    if(error?.code==="23505") throw new HttpError(409,"An enrollment number already belongs to another approved email. Correct the roster before retrying.");
    databaseError(error);
    const warning=action==="deactivate"?await revokeAccountSessions(db,"id",target):undefined;
    return NextResponse.json({success:true,warning});
  } catch(error) { return errorResponse(error); }
}


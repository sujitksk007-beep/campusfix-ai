import { NextResponse } from "next/server";
import { admissionIdentity } from "@/lib/admission";
import { createServiceClient } from "@/lib/supabase-server";
import { assertSameOrigin, errorResponse, readJson, HttpError } from "@/lib/http";
import { databaseError, textField } from "@/lib/validation";

export async function GET() {
  try {
    const identity = await admissionIdentity();
    const db = createServiceClient();
    const [settings, admission] = await Promise.all([
      db.from("institution_settings").select("name,support_email,admission_instructions").eq("id",true).single(),
      db.from("student_admissions").select("status,enrollment_number,full_name").eq("email",identity.email).maybeSingle(),
    ]);
    databaseError(settings.error); databaseError(admission.error);
    return NextResponse.json({ institution: settings.data, admission: admission.data, email: identity.email }, {headers:{"Cache-Control":"no-store"}});
  } catch(error) { return errorResponse(error); }
}
export async function POST(req: Request) {
  try {
    assertSameOrigin(req);
    const identity = await admissionIdentity();
    const body = await readJson(req);
    if (Object.keys(body).some(key => !["name","enrollment"].includes(key))) throw new HttpError(400,"Only your name and enrollment number can be submitted.");
    const {error} = await createServiceClient().rpc("request_student_admission", {
      p_subject: identity.subject, p_issuer: identity.issuer, p_email: identity.email,
      p_name: textField(body.name,"Full name",2,120), p_enrollment: textField(body.enrollment,"Enrollment number",1,40),
    });
    if(error?.code==="P0429") throw new HttpError(429,"Please wait one minute before updating your request.");
    databaseError(error);
    return NextResponse.json({success:true});
  } catch(error) { return errorResponse(error); }
}

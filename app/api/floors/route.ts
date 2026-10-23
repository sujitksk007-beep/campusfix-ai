import {requireUser} from "@/lib/auth";
import {assertSameOrigin,errorResponse,readJson} from "@/lib/http";
import {databaseError,uuidField,textField} from "@/lib/validation";
export async function GET(request:Request){try{const {readDb}=await requireUser();const hostel=uuidField(new URL(request.url).searchParams.get("hostel"));const {data,error}=await readDb.from("hostel_floors").select("*").eq("hostel_id",hostel).order("ordinal");databaseError(error);return Response.json({floors:data},{headers:{"Cache-Control":"no-store"}});}catch(error){return errorResponse(error);}}
export async function PATCH(request:Request){try{assertSameOrigin(request);const {db}=await requireUser(["admin"]);const b=await readJson(request);const {error}=await db.from("hostel_floors").update({label:textField(b.label,"Floor label",1,40)}).eq("id",uuidField(b.id)).eq("hostel_id",uuidField(b.hostel));databaseError(error);return Response.json({success:true});}catch(error){return errorResponse(error);}}

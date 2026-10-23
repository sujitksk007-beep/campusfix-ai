import {requireUser} from "@/lib/auth";
import {errorResponse,HttpError} from "@/lib/http";
import {databaseError,uuidField} from "@/lib/validation";
import {canReadComplaint} from "@/lib/workflow";
import type {Complaint} from "@/lib/types";
export async function GET(_request:Request,context:{params:Promise<{id:string}>}){try{const {profile,readDb}=await requireUser();const id=uuidField((await context.params).id);const record=await readDb.from("complaints").select("*").eq("id",id).maybeSingle();databaseError(record.error);if(!record.data||!canReadComplaint(profile,record.data as Complaint))throw new HttpError(404,"Complaint not found.");if(!record.data.image_path)return Response.json({image_url:null},{headers:{"Cache-Control":"private, no-store"}});const signed=await readDb.storage.from("complaint-evidence").createSignedUrl(record.data.image_path,300);databaseError(signed.error);return Response.json({image_url:signed.data?.signedUrl},{headers:{"Cache-Control":"private, no-store"}});}catch(error){return errorResponse(error);}}

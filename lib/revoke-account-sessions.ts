import "server-only";
import { clerkClient } from "@clerk/nextjs/server";
import type { SupabaseClient } from "@supabase/supabase-js";

/** Membership is disabled first. A provider outage must never undo that denial. */
export async function revokeAccountSessions(db:SupabaseClient,field:"id"|"email",value:string):Promise<string|undefined>{
  try {
    const {data,error}=await db.from("profiles").select("clerk_user_id").eq(field,value).maybeSingle();
    if(error)throw new Error("lookup");
    if(!data?.clerk_user_id)return;
    const client=await clerkClient();
    // Always read page zero: revocation removes sessions from the active result set.
    for(let batch=0;batch<20;batch++){
      const sessions=await client.sessions.getSessionList({userId:data.clerk_user_id,status:"active",limit:100});
      if(!sessions.data.length){
        const {error:saveError}=await db.from("profiles").update({session_revocation_pending:false}).eq(field,value).eq("active",false);
        if(saveError)throw new Error("revocation state");
        return;
      }
      await Promise.all(sessions.data.map(session=>client.sessions.revokeSession(session.id)));
    }
    throw new Error("remaining sessions");
  }catch{
    return "College access is disabled. Provider session revocation could not finish; retry Disable before reactivating this account.";
  }
}

import { callbackUrl, canAdvanceCall, getVoiceConfig, verifyTwilioSignature, type CallJob, type CallState } from "@/lib/calls";
import { errorResponse, HttpError } from "@/lib/http";
import { createServiceClient } from "@/lib/supabase-server";

export const runtime = "nodejs";

async function readForm(request: Request): Promise<URLSearchParams> {
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/x-www-form-urlencoded") throw new HttpError(415, "A form-encoded callback is required.");
  const reader = request.body?.getReader();
  if (!reader) throw new HttpError(400, "Callback body is missing.");
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      bytes += chunk.value.byteLength;
      if (bytes > 32_768) {
        await reader.cancel();
        throw new HttpError(413, "Callback body is too large.");
      }
      chunks.push(chunk.value);
    }
  } finally {
    reader.releaseLock();
  }
  return new URLSearchParams(Buffer.concat(chunks).toString("utf8"));
}

export async function POST(request: Request) {
  try {
    const { config } = getVoiceConfig();
    if (!config) throw new HttpError(503, "Voice callbacks are not configured.");
    const incomingUrl = new URL(request.url);
    const jobId = incomingUrl.searchParams.get("job") ?? "";
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(jobId) || incomingUrl.search !== `?job=${jobId}`) throw new HttpError(400, "Invalid callback URL.");
    const parameters = await readForm(request);
    if (!verifyTwilioSignature(config.authToken, request.headers.get("x-twilio-signature"), callbackUrl(config.appUrl, jobId), parameters)) throw new HttpError(403, "Invalid provider signature.");
    for (const field of ["CallSid", "AccountSid", "From", "To", "CallStatus", "SequenceNumber"]) {
      if (parameters.getAll(field).length !== 1) throw new HttpError(400, "Invalid callback fields.");
    }
    const sid = parameters.get("CallSid")!;
    const incomingStatus = parameters.get("CallStatus")!;
    const sequenceText = parameters.get("SequenceNumber")!;
    if (!/^CA[0-9a-f]{32}$/i.test(sid) || !/^\d+$/.test(sequenceText) || parameters.get("AccountSid") !== config.accountSid || parameters.get("From") !== config.from) throw new HttpError(403, "Callback does not match this voice account.");
    const sequence = Number(sequenceText);
    const status = (incomingStatus === "queued" ? "initiated" : incomingStatus) as CallState;
    const db = createServiceClient();
    for (let attempt = 0; attempt < 3; attempt++) {
      const { data, error } = await db.from("call_jobs").select("id,phone,status,provider_sid,callback_sequence").eq("id", jobId).maybeSingle();
      if (error) throw new HttpError(503, "Unable to read call status.");
      if (!data) throw new HttpError(404, "Call job not found.");
      const job = data as CallJob;
      if (job.phone !== parameters.get("To") || (job.provider_sid && job.provider_sid !== sid)) throw new HttpError(403, "Callback does not match this call.");
      // A callback may beat the create-call HTTP response, or recover an uncertain transport result.
      if (!job.provider_sid && !["dispatching", "uncertain"].includes(job.status)) throw new HttpError(409, "Call has not been dispatched.");
      if (!canAdvanceCall(job.status, status, job.callback_sequence, sequence)) return new Response(null, { status: 204 });
      const { data: updated, error: updateError } = await db.from("call_jobs").update({ status, provider_sid: sid, callback_sequence: sequence, last_error: ["busy", "failed", "no-answer", "canceled"].includes(status) ? `Call ended with provider status: ${status}.` : null, updated_at: new Date().toISOString() })
        .eq("id", jobId).eq("status", job.status).eq("callback_sequence", job.callback_sequence).select("id");
      if (updateError) throw new HttpError(503, "Unable to record call status.");
      if (updated?.length) return new Response(null, { status: 204 });
    }
    throw new HttpError(503, "Call status changed concurrently; retry this callback.");
  } catch (error) {
    return errorResponse(error);
  }
}

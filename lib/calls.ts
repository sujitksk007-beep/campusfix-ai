import { createHmac, timingSafeEqual } from "node:crypto";
import { paidDeliveryDisabled } from "./zero-cost";
import type { SupabaseClient } from "@supabase/supabase-js";

export type CallState = "queued" | "dispatching" | "blocked" | "uncertain" | "initiated" | "ringing" | "in-progress" | "completed" | "busy" | "failed" | "no-answer" | "canceled";
export type CallJob = {
  id: string;
  complaint_id: string;
  recipient_id: string;
  phone: string | null;
  status: CallState;
  attempts: number;
  issue_title: string;
  location: string;
  priority: string;
  provider_sid: string | null;
  callback_sequence: number;
};

type VoiceConfig = { accountSid: string; authToken: string; from: string; appUrl: string };
type VoiceResult = { status: CallState; sid?: string; error?: string; retry?: boolean };
const TERMINAL = new Set<CallState>(["completed", "busy", "failed", "no-answer", "canceled"]);
const PROVIDER_STATES = new Set(["queued", "initiated", "ringing", "in-progress", ...TERMINAL]);
const MAX_ATTEMPTS = 3;
const E164 = /^\+[1-9]\d{7,14}$/;

export function getVoiceConfig(env: NodeJS.ProcessEnv = process.env): { config: VoiceConfig | null; reason: string | null } {
  if (paidDeliveryDisabled()) return { config: null, reason: "Paid voice delivery is disabled in the zero-cost edition. Use in-app notifications." };
  const accountSid = env.TWILIO_ACCOUNT_SID;
  const authToken = env.TWILIO_AUTH_TOKEN;
  const from = env.TWILIO_FROM_NUMBER || (env.TWILIO_WHATSAPP_NUMBER ? env.TWILIO_WHATSAPP_NUMBER.replace(/^whatsapp:/, "") : undefined);
  const appUrl = env.APP_URL;
  if (!accountSid || !authToken || !from || !appUrl) return { config: null, reason: "Voice calling needs Twilio credentials, a caller number and a public HTTPS APP_URL." };
  if (!/^AC[0-9a-f]{32}$/i.test(accountSid) || !E164.test(from)) return { config: null, reason: "Twilio account SID or caller number is invalid." };
  try {
    const url = new URL(appUrl);
    if (url.protocol !== "https:" || url.username || url.password || url.port || url.pathname !== "/" || url.search || url.hash || /^(localhost|127\.|\[::1\])/.test(url.hostname) || !url.hostname.includes(".")) {
      return { config: null, reason: "APP_URL must be the public HTTPS site origin, without a path or custom port." };
    }
    return { config: { accountSid, authToken, from, appUrl: url.origin }, reason: null };
  } catch {
    return { config: null, reason: "APP_URL is not a valid public HTTPS site origin." };
  }
}

function escapeXml(text: string): string {
  return text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, " ").replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[character]!);
}

export function buildVoiceTwiml(job: Pick<CallJob, "priority" | "issue_title" | "location">): string {
  const spoken = `This is an automated CampusFix alert for N I T Patna. A ${job.priority} priority issue has been reported. Reported issue: ${job.issue_title.slice(0, 220)}. Location: ${job.location.slice(0, 180)}. Please inspect the situation promptly, take the necessary action, and update the complaint status in the CampusFix portal. Thank you.`;
  return `<?xml version="1.0" encoding="UTF-8"?><Response><Say voice="Polly.Aditi" language="en-IN">${escapeXml(spoken)}</Say><Hangup/></Response>`;
}

export function callbackUrl(appUrl: string, jobId: string): string {
  return `${appUrl}/api/calls/status?job=${encodeURIComponent(jobId)}`;
}

/** The result is deliberately uncertain on transport/5xx failure: retrying could create another live call. */
export async function sendVoiceCall(job: CallJob, config: VoiceConfig, fetcher: typeof fetch = fetch): Promise<VoiceResult> {
  if (paidDeliveryDisabled()) return { status: "blocked", error: "Paid voice delivery is disabled." };
  if (!job.phone || !E164.test(job.phone)) return { status: "blocked", error: "Recipient needs a valid phone number in international format." };
  const body = new URLSearchParams({ To: job.phone, From: config.from, Twiml: buildVoiceTwiml(job), StatusCallback: callbackUrl(config.appUrl, job.id), StatusCallbackMethod: "POST", Timeout: "30" });
  for (const event of ["initiated", "ringing", "answered", "completed"]) body.append("StatusCallbackEvent", event);
  let response: Response;
  try {
    response = await fetcher(`https://api.twilio.com/2010-04-01/Accounts/${config.accountSid}/Calls.json`, {
      method: "POST",
      headers: { Authorization: `Basic ${Buffer.from(`${config.accountSid}:${config.authToken}`).toString("base64")}`, "Content-Type": "application/x-www-form-urlencoded" },
      body,
      signal: AbortSignal.timeout(12_000),
      redirect: "error",
    });
  } catch {
    return { status: "uncertain", error: "Provider request outcome is unknown. Check Twilio call logs before any manual retry." };
  }
  if (response.status === 429) return { status: "queued", error: "Provider rate limit rejected this request; a retry is scheduled.", retry: true };
  if (response.status >= 500) return { status: "uncertain", error: "Provider returned a server error. Check call logs before any manual retry." };
  if (!response.ok) {
    // Do not persist raw provider responses, which can echo phone numbers or credentials.
    return { status: response.status === 401 || response.status === 403 ? "blocked" : "failed", error: `Provider rejected the call request (HTTP ${response.status}). Check account settings and destination permissions.` };
  }
  try {
    const payload = await response.json() as { sid?: unknown; status?: unknown };
    if (typeof payload.sid !== "string" || !/^CA[0-9a-f]{32}$/i.test(payload.sid)) throw new Error("Missing provider SID");
    const status = typeof payload.status === "string" && PROVIDER_STATES.has(payload.status) && payload.status !== "queued" ? payload.status as CallState : "initiated";
    return { status, sid: payload.sid };
  } catch {
    return { status: "uncertain", error: "Provider accepted a request but returned an unreadable result. Check call logs before retrying." };
  }
}

export async function processCallQueue(db: SupabaseClient, limit = 10, options: { env?: NodeJS.ProcessEnv; fetcher?: typeof fetch; now?: Date } = {}) {
  const now = options.now ?? new Date();
  const { config, reason } = getVoiceConfig(options.env);
  const counts = { configured: !!config, claimed: 0, submitted: 0, blocked: 0, uncertain: 0, failed: 0, retrying: 0 };
  if (!config) {
    const { error } = await db.from("call_jobs").update({ status: "blocked", last_error: reason, available_at: now.toISOString(), updated_at: now.toISOString() }).eq("status", "queued").is("provider_sid", null);
    if (error) throw new Error("Unable to record pending voice configuration.");
    return { ...counts, reason };
  }
  const { data, error } = await db.rpc("claim_call_jobs", { p_limit: Math.max(1, Math.min(10, Math.floor(limit))) });
  if (error) throw new Error("Unable to claim pending calls. Check the database migration and service connection.");
  const jobs = (data ?? []) as CallJob[];
  counts.claimed = jobs.length;
  // The database claim enforces recipient eligibility, resolution checks, cooldown and single ownership.
  // Parallel requests keep a ten-item batch within a serverless request duration.
  await Promise.all(jobs.map(async (job) => {
    const outcome = await sendVoiceCall(job, config, options.fetcher);
    if (outcome.retry && job.attempts >= MAX_ATTEMPTS) {
      outcome.status = "failed";
      outcome.error = "Provider rejected the request repeatedly; automatic retry limit reached.";
      outcome.retry = false;
    }
    // Blocked credentials do not justify repeated outbound attempts. A later dispatch can retry
    // after the cooldown, but the SQL claim still caps all attempted jobs at three.
    const delay = outcome.status === "blocked" ? 15 * 60_000 : Math.min(15 * 60_000, 60_000 * 2 ** Math.max(0, job.attempts - 1));
    const update: Record<string, unknown> = { status: outcome.status, last_error: outcome.error ?? null, updated_at: new Date().toISOString(), available_at: new Date(now.getTime() + delay).toISOString() };
    if (outcome.sid) update.provider_sid = outcome.sid;
    const { error: saveError } = await db.from("call_jobs").update(update).eq("id", job.id).eq("status", "dispatching").is("provider_sid", null);
    // If a signed callback already advanced this job, this conditional update intentionally does nothing.
    if (saveError) throw new Error("A call result could not be persisted. The claim will expire as uncertain; review provider logs.");
    if (outcome.sid) counts.submitted++;
    else if (outcome.status === "blocked") counts.blocked++;
    else if (outcome.status === "uncertain") counts.uncertain++;
    else if (outcome.retry) counts.retrying++;
    else counts.failed++;
  }));
  return { ...counts, reason: null };
}

export function constantTimeEqual(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Uses the configured public URL, never an untrusted Host/X-Forwarded-Host header. */
export function verifyTwilioSignature(token: string, signature: string | null, url: string, parameters: URLSearchParams): boolean {
  if (!token || !signature) return false;
  let payload = url;
  for (const key of [...new Set(parameters.keys())].sort()) {
    for (const value of [...new Set(parameters.getAll(key))].sort()) payload += key + value;
  }
  const expected = createHmac("sha1", token).update(payload).digest("base64");
  return constantTimeEqual(expected, signature);
}

export function canAdvanceCall(current: CallState, incoming: string, oldSequence: number, nextSequence: number): boolean {
  if (!PROVIDER_STATES.has(incoming) || !Number.isSafeInteger(nextSequence) || nextSequence < 0 || nextSequence <= oldSequence || TERMINAL.has(current)) return false;
  const order: Partial<Record<CallState, number>> = { dispatching: -1, uncertain: -1, initiated: 1, ringing: 2, "in-progress": 3, completed: 4, busy: 4, failed: 4, "no-answer": 4, canceled: 4 };
  return (order[incoming as CallState] ?? 0) >= (order[current] ?? 0);
}

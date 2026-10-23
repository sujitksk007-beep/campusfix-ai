import { NextResponse } from "next/server";

export class HttpError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
    this.name = "HttpError";
  }
}

export function errorResponse(error: unknown) {
  const status = error instanceof HttpError ? error.status : 500;
  const message = error instanceof HttpError ? error.message : "The request could not be completed. Please try again.";
  const requestId = crypto.randomUUID();
  if (status >= 500) console.error(JSON.stringify({ event: "api_failure", requestId, status }));
  return NextResponse.json({ error: message }, { status, headers: { "Cache-Control": "no-store", "X-Request-ID": requestId } });
}

/** Cookie-authenticated writes accept only a browser Origin matching this deployment. */
export function assertSameOrigin(request: Request) {
  let expected: string;
  try {
    expected = new URL(process.env.APP_URL || request.url).origin;
  } catch {
    throw new HttpError(503, "The application URL is not configured correctly.");
  }
  const origin = request.headers.get("origin");
  if (!origin || origin !== expected || request.headers.get("sec-fetch-site") === "cross-site") {
    throw new HttpError(403, "This request must be sent from the CampusFix application.");
  }
}

export async function readJson(request: Request, maxBytes = 64 * 1024): Promise<Record<string, unknown>> {
  if (!(request.headers.get("content-type") || "").split(";")[0].trim().toLowerCase().endsWith("/json")) {
    throw new HttpError(415, "Send the request as application/json.");
  }
  const announced = Number(request.headers.get("content-length"));
  if (announced > maxBytes) throw new HttpError(413, "The request is too large.");
  const reader = request.body?.getReader();
  if (!reader) throw new HttpError(400, "A JSON object is required.");
  const decoder = new TextDecoder();
  let raw = "";
  let bytes = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxBytes) {
        await reader.cancel();
        throw new HttpError(413, "The request is too large.");
      }
      raw += decoder.decode(value, { stream: true });
    }
    raw += decoder.decode();
    const data: unknown = JSON.parse(raw);
    if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error();
    return data as Record<string, unknown>;
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(400, "A valid JSON object is required.");
  } finally {
    reader.releaseLock();
  }
}

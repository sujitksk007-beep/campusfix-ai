import { NextResponse } from "next/server";

export class HttpError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
    this.name = "HttpError";
  }
}

export function errorResponse(error: unknown) {
  const status = error instanceof HttpError ? error.status : 500;
  const requestId = crypto.randomUUID();
  const message = error instanceof HttpError ? error.message : `The request could not be completed. Please try again. Reference: ${requestId}`;
  if (status >= 500) console.error(JSON.stringify({ event: "api_failure", requestId, status }));
  return NextResponse.json({ error: message }, { status, headers: { "Cache-Control": "no-store", "X-Request-ID": requestId } });
}

function parseOrigin(raw: string | undefined): URL | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw.trim());
    if (!/^https?:$/.test(parsed.protocol) || parsed.username || parsed.password || parsed.pathname !== "/" || parsed.search || parsed.hash) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

/** Cookie-authenticated writes accept configured origins (and localhost/127.0.0.1/Host in development). */
export function assertSameOrigin(request: Request) {
  const isDev = process.env.NODE_ENV === "development";
  const expected = parseOrigin(process.env.APP_URL);
  if (!isDev && !expected) {
    throw new HttpError(503, "The application URL is not configured correctly.");
  }

  const origin = request.headers.get("origin");
  if (!origin) throw new HttpError(403, "This request is missing the required Origin header. Reload CampusFix and try again.");
  if (request.headers.get("sec-fetch-site") === "cross-site") throw new HttpError(403, "Cross-site requests are not allowed.");

  const received = parseOrigin(origin);
  if (!received) {
    throw new HttpError(403, "The request Origin header is invalid.");
  }

  const allowedOrigins = new Set<string>();
  if (expected) allowedOrigins.add(expected.origin);
  const publicAppUrl = parseOrigin(process.env.NEXT_PUBLIC_APP_URL);
  if (publicAppUrl) allowedOrigins.add(publicAppUrl.origin);

  if (isDev) {
    allowedOrigins.add("http://localhost:3000");
    allowedOrigins.add("http://127.0.0.1:3000");
    const hostHeader = (request.headers.get("x-forwarded-host") || request.headers.get("host") || "").split(",")[0].trim();
    if (hostHeader && /^[a-z0-9.-]+(?::\d{1,5})?$/i.test(hostHeader)) {
      const proto = (request.headers.get("x-forwarded-proto") || received.protocol.replace(":", "")).split(",")[0].trim().toLowerCase();
      if (proto === "http" || proto === "https") {
        allowedOrigins.add(`${proto}://${hostHeader.toLowerCase()}`);
      }
    }
  }

  if (!allowedOrigins.has(received.origin)) {
    const fallbackOrigin = expected?.origin ?? "http://localhost:3000";
    throw new HttpError(403, `Origin mismatch. Open CampusFix at ${fallbackOrigin} and try again.`);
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

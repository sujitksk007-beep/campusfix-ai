import { HttpError } from "@/lib/http";

const isLoopback = (hostname: string) =>
  hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1" || hostname === "[::1]";

/**
 * Return the public origin used in email links. A local APP_URL is useful for
 * development, but must never leak into production emails where recipients
 * cannot reach the sender's computer.
 */
export function appOrigin(request?: Request): string {
  const configured = process.env.APP_URL?.trim();
  if (configured) {
    try {
      const url = new URL(configured);
      const originOnly = url.pathname === "/" && !url.search && !url.hash && !url.username && !url.password;
      const productionSafe = process.env.NODE_ENV !== "production" || (url.protocol === "https:" && !isLoopback(url.hostname));
      if (/^https?:$/.test(url.protocol) && originOnly && productionSafe) return url.origin;
    } catch {
      // Fall through to the hosting provider's public URL below.
    }
  }

  const vercelUrl = process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL;
  if (vercelUrl && /^[a-z0-9.-]+(?::\d{1,5})?$/i.test(vercelUrl)) return `https://${vercelUrl}`;

  if (process.env.NODE_ENV !== "production" && request) return new URL(request.url).origin;
  throw new HttpError(503, "Invitation and password reset links need a public HTTPS APP_URL. Set it to your deployed Vercel URL and try again.");
}
